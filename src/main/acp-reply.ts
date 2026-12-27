import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import type {
  ContentBlock,
  ToolCall,
  ToolCallUpdate,
} from '@agentclientprotocol/sdk';
import type {
  AssistantMessage,
  AssistantMessageEvent,
  ToolCall as Step,
  ToolResultMessage,
} from '@earendil-works/pi-ai';
import type {AgentSessionEvent} from '@earendil-works/pi-coding-agent';
import {
  type AgentCall,
  blockText,
  editedPaths,
  mergeCall,
  type ToolPart,
  toolParts,
  toolResult,
} from './acp-events.ts';

/** One of the agent's tool calls, which the thread shows as a step, or as one for each file it edits. */
interface Call {
  call: AgentCall;
  steps: Array<{step: Step; details: ToolPart['details']}>;
  startedAt: number;
  ended: boolean;
}

/**
 * An agent's reply to one message as it comes in over ACP, turned into the messages and events of a pi session, which
 * the thread draws and the session file keeps.
 */
export class AcpReply {
  private readonly options: {
    cwd: string;
    provider: string;
    model: string;
    emit: (event: AgentSessionEvent) => void;
    save: (message: AssistantMessage | ToolResultMessage) => void;
    /** What a file holds now, which tells the lines an edit changed. */
    read: (path: string) => string | undefined;
  };
  /** The message being written. The agent doesn't say when one ends, so it lasts until something can't be part of it. */
  private message?: AssistantMessage;
  /** Which of the agent's own messages the last text came from. */
  private from?: string | null;
  private readonly calls = new Map<string, Call>();
  private readonly results = new Map<string, ToolResultMessage>();
  /** Messages that wait for the results of their tools, which follow them in the file. */
  private readonly unsaved: AssistantMessage[] = [];
  /** When the agent had what its next message answers, and when it last added to one. */
  private since = Date.now();
  private addedAt = this.since;

  constructor(options: AcpReply['options']) {
    this.options = options;
  }

  /** Adds to what the agent says or thinks. */
  say(
    type: 'text' | 'thinking',
    block: ContentBlock,
    from?: string | null,
  ): void {
    const delta = blockText(block);
    if (!delta) {
      return;
    }
    if (this.message?.content.some(part => part.type === 'toolCall')) {
      this.close('toolUse');
    }
    const message = this.message ?? this.begin();
    if (message.content.at(-1)?.type !== type || this.from !== from) {
      this.from = from;
      this.add(
        message,
        type === 'text' ? {type, text: ''} : {type, thinking: ''},
      );
    }
    const contentIndex = message.content.length - 1;
    const part = message.content[contentIndex];
    if (part?.type === 'text') {
      part.text += delta;
      this.changed(message, {
        type: 'text_delta',
        contentIndex,
        delta,
        partial: message,
      });
    } else if (part?.type === 'thinking') {
      part.thinking += delta;
      this.changed(message, {
        type: 'thinking_delta',
        contentIndex,
        delta,
        partial: message,
      });
    }
  }

  /** Takes in a tool call, or what changed about one, and gives it back whole. */
  tool(update: ToolCall | ToolCallUpdate): AgentCall {
    const known = this.calls.get(update.toolCallId);
    const call = mergeCall(known?.call, update);
    if (known?.ended) {
      return call;
    }
    const {cwd, read, emit} = this.options;
    const begins =
      call.status === 'in_progress' && known?.call.status !== 'in_progress';
    const entry = known ?? {call, steps: [], startedAt: 0, ended: false};
    entry.call = call;
    if (!known || begins) {
      // It may have waited for permission until now.
      entry.startedAt = Date.now();
    }
    this.calls.set(call.toolCallId, entry);
    const before = entry.steps.length;
    toolParts(call, cwd, read).forEach((part, index) => {
      const shown = entry.steps[index];
      if (shown) {
        shown.step.name = part.name;
        shown.step.arguments = part.args;
        shown.details = part.details;
      } else {
        entry.steps.push({step: this.addStep(part), details: part.details});
      }
    });
    const content = toolResult(call);
    entry.steps.forEach(({step, details}, index) => {
      const about = {
        toolCallId: step.id,
        toolName: step.name,
        args: step.arguments,
      };
      if (begins && index < before) {
        emit({type: 'tool_execution_start', ...about});
      }
      emit({
        type: 'tool_execution_update',
        ...about,
        partialResult: {content: index ? [] : content, details},
      });
    });
    if (call.status === 'completed' || call.status === 'failed') {
      this.finish(entry, call.status === 'failed' || Boolean(call.exitCode));
    }
    return call;
  }

  /** The files its tools say they changed. */
  edited(): string[] {
    return [
      ...new Set(
        [...this.calls.values()].flatMap(({call}) =>
          editedPaths(call).map(path => resolve(this.options.cwd, path)),
        ),
      ),
    ];
  }

  /** Nothing more comes. `error` says why when the reply broke off. */
  end(how: 'stop' | 'aborted' | 'error', error?: string): void {
    for (const entry of this.calls.values()) {
      if (!entry.ended) {
        this.finish(entry, how !== 'stop');
      }
    }
    if (error !== undefined && !this.message) {
      this.begin();
    }
    this.close(how, error);
  }

  private begin(): AssistantMessage {
    const {provider, model, emit} = this.options;
    const message: AssistantMessage = {
      role: 'assistant',
      content: [],
      api: 'acp',
      provider,
      model,
      // ACP says how full the context is, not what a reply took.
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0},
      },
      stopReason: 'pending',
      timestamp: this.since,
    };
    this.message = message;
    this.addedAt = Date.now();
    emit({type: 'message_start', message});
    return message;
  }

  private changed(
    message: AssistantMessage,
    assistantMessageEvent: AssistantMessageEvent,
  ): void {
    this.addedAt = Date.now();
    this.options.emit({type: 'message_update', message, assistantMessageEvent});
  }

  private add(
    message: AssistantMessage,
    part: AssistantMessage['content'][number],
  ): void {
    const last = message.content.at(-1);
    if (last?.type === 'thinking') {
      this.changed(message, {
        type: 'thinking_end',
        contentIndex: message.content.length - 1,
        content: last.thinking,
        partial: message,
      });
    }
    message.content.push(part);
  }

  /** Adds a tool's step to the message that asked for it: the open one, unless a tool of that one has ended already. */
  private addStep({name, args}: ToolPart): Step {
    if (
      this.message?.content.some(
        part => part.type === 'toolCall' && this.results.has(part.id),
      )
    ) {
      this.close('toolUse');
    }
    const message = this.message ?? this.begin();
    // An id of its own, as an agent may count its calls from one again after a restart.
    const step: Step = {
      type: 'toolCall',
      id: randomUUID(),
      name,
      arguments: args,
    };
    this.add(message, step);
    this.changed(message, {
      type: 'toolcall_end',
      contentIndex: message.content.length - 1,
      toolCall: step,
      partial: message,
    });
    this.options.emit({
      type: 'tool_execution_start',
      toolCallId: step.id,
      toolName: name,
      args,
    });
    return step;
  }

  private finish(entry: Call, isError: boolean): void {
    entry.ended = true;
    this.since = Date.now();
    const durationMs = this.since - entry.startedAt;
    const content = toolResult(entry.call);
    entry.steps.forEach(({step, details}, index) => {
      const about = {toolCallId: step.id, toolName: step.name, isError};
      const result = {
        content: index ? [] : content,
        // An edit that failed changed nothing.
        ...(details && !isError ? {details} : {}),
      };
      this.options.emit({
        type: 'tool_execution_end',
        ...about,
        result,
        durationMs,
      });
      this.results.set(step.id, {
        role: 'toolResult',
        ...about,
        ...result,
        timestamp: this.since,
        durationMs,
      });
    });
    this.save();
  }

  private close(
    stopReason: AssistantMessage['stopReason'],
    errorMessage?: string,
  ): void {
    const {message} = this;
    if (!message) {
      return;
    }
    this.message = undefined;
    message.stopReason = stopReason;
    message.durationMs = this.addedAt - message.timestamp;
    if (errorMessage !== undefined) {
      message.errorMessage = errorMessage;
    }
    // What it writes next answers its tools, or goes on from here.
    this.since = Math.max(this.since, this.addedAt);
    this.options.emit({type: 'message_end', message});
    this.unsaved.push(message);
    this.save();
  }

  /** Saves the messages whose tools have all ended, each followed by their results, as pi's own files have them. */
  private save(): void {
    for (;;) {
      const [message] = this.unsaved;
      const results = message?.content.flatMap(part =>
        part.type === 'toolCall' ? [this.results.get(part.id)] : [],
      );
      if (!message || !results?.every(result => result !== undefined)) {
        return;
      }
      this.unsaved.shift();
      this.options.save(message);
      results.forEach(this.options.save);
    }
  }
}
