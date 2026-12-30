import {
  type ComponentProps,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import {optionFor, type SessionAgent} from '../../shared/acp-agents.ts';
import {
  isPermissionMode,
  PERMISSION_MODES,
  type PermissionModeId,
} from '../../shared/permissions.ts';
import {WORK_MODES} from '../../shared/work-modes.ts';
import {isGoalCommand} from '../../shared/goals.ts';
import type {
  ContextInfo,
  LineMention,
  PermissionSettings,
  SessionView,
} from '../../shared/protocol.ts';
import {tokens} from '../format.ts';
import {
  BotIcon,
  OrchestrateIcon,
  PaperclipIcon,
  PenIcon,
  QueueIcon,
  SendIcon,
  StopIcon,
  SteerIcon,
  TrashIcon,
} from '../icons.tsx';
import {
  attempt,
  changeModel,
  deleteQueued,
  holdQueue,
  joinText,
  keepUnsent,
  placeDraft,
  type QueuedMessage,
  queueMessage,
  sendMessage,
  sendQueuedNow,
  setState,
  showPermissionMode,
  trivium,
  unqueueMessage,
  useStore,
} from '../store.ts';
import {AttachmentChips, MentionChips, useAttachments} from './Attachments.tsx';
import {AddMenu} from './AddMenu.tsx';
import {withMentions} from '../select-area.ts';
import {MODAL} from '../modal-focus.ts';
import {CommandMenu, useCommandMenu} from './CommandMenu.tsx';
import {GoalRow} from './GoalRow.tsx';
import {
  type PromptRewrite,
  RewriteButtons,
  usePromptRewrite,
} from './PromptRewrite.tsx';
import {Dropdown, type DropdownOption} from './Dropdown.tsx';
import {ModelMenu, useSessionModels} from './ModelSelect.tsx';
import {commandKey, keyCombo, keyName} from '../platform.ts';
import {t} from '../i18n.tsx';

const CONTEXT_CARD =
  'ctx-card pointer-events-none @max-xl:inset-x-0 @max-xl:bottom-14 @max-xl:mx-auto';

function ContextRing({context}: {context: ContextInfo}) {
  const [open, setOpen] = useState(false);
  // Another agent says how full the context is, not what fills it.
  const {systemTokens = 0} = context;
  const splits = context.systemTokens !== undefined;
  const used = context.tokens ?? systemTokens;
  const percent = Math.min(100, (used / context.window) * 100);
  const circumference = 2 * Math.PI * 15;
  const system = Math.min(systemTokens, used);
  const conversation = Math.max(0, used - system);
  const share = (value: number) => `${(value / context.window) * 100}%`;
  const label = t('Context used: {used} of {total} tokens', {
    used: tokens(used),
    total: tokens(context.window),
  });
  const head = (
    <>
      <span className="ctx-title">{t('Context')}</span>
      <div className="ctx-head">
        <span className="ctx-percent">{Math.round(percent)}%</span>
        <span className="ctx-total">
          {t('{used} of {total} tokens', {
            used: tokens(used),
            total: tokens(context.window),
          })}
        </span>
      </div>
    </>
  );
  return (
    <div className="ctx @max-xl:static">
      <button
        type="button"
        aria-label={label}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        <svg width="15" height="15" viewBox="0 0 36 36" aria-hidden="true">
          <circle
            cx="18"
            cy="18"
            r="15"
            fill="none"
            stroke="var(--ring-track)"
            strokeWidth="5"
          />
          <circle
            cx="18"
            cy="18"
            r="15"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="5"
            strokeDasharray={`${Math.max(1, (percent / 100) * circumference)} ${circumference}`}
            transform="rotate(-90 18 18)"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {open && !splits && (
        <div className={CONTEXT_CARD} role="tooltip">
          {head}
        </div>
      )}
      {open && splits && (
        <div className={CONTEXT_CARD} role="tooltip">
          {head}
          <div className="ctx-bar">
            <div className="ctx-fill">
              <span
                style={{width: share(system), background: 'var(--ctx-system)'}}
              />
              <span
                style={{
                  width: share(conversation),
                  background: 'var(--ctx-conversation)',
                }}
              />
            </div>
            {context.compactAt !== null && (
              <i
                className="ctx-limit"
                style={{left: `${context.compactAt}%`}}
              />
            )}
          </div>
          <div className="ctx-legend">
            <span
              className="swatch"
              style={{background: 'var(--ctx-system)'}}
            />
            <span>{t('System prompt and tools')}</span>
            <span className="num">~{tokens(system)}</span>
            <span
              className="swatch"
              style={{background: 'var(--ctx-conversation)'}}
            />
            <span>{t('Conversation')}</span>
            <span className="num">
              {context.tokens === null ? '?' : tokens(conversation)}
            </span>
          </div>
          <span className="ctx-note">
            {context.tokens === null
              ? t('Exact count arrives with the next response')
              : context.compactAt === null
                ? t('Automatic compaction is off')
                : t('Compacts automatically near {percent}%', {
                    percent: context.compactAt,
                  })}
          </span>
        </div>
      )}
    </div>
  );
}

/** Code's permission mode. Every Code session shares it, running ones included, from their next tool call. */
function PermissionPicker({permissions}: {permissions: PermissionSettings}) {
  const options: DropdownOption[] = PERMISSION_MODES.map(entry => ({
    value: entry.id,
    label: t(entry.label),
  }));
  const change = async (level: PermissionModeId) => {
    if (await attempt(() => trivium.setSessionPermissions(level)))
      showPermissionMode(level);
  };
  return (
    <Dropdown
      label={t('Permission mode')}
      value={permissions.level}
      options={options}
      variant="ghost"
      onChange={value => isPermissionMode(value) && void change(value)}
    />
  );
}

/** Another agent's own modes, such as what it does without asking, in the place of Trivium's permission mode. */
function AgentModePicker({path, agent}: {path: string; agent: SessionAgent}) {
  const mode = optionFor(agent.options, 'mode');
  if (!mode || mode.choices.length < 2) {
    return null;
  }
  return (
    <Dropdown
      label={t(mode.name)}
      value={mode.value}
      options={mode.choices.map(({value, name}) => ({value, label: name}))}
      variant="ghost"
      onChange={value =>
        void attempt(() => trivium.setAgentOption(path, mode.id, value))
      }
    />
  );
}

function QueuedRow({
  view,
  message,
  held,
  onEdit,
}: {
  view: SessionView;
  message: QueuedMessage;
  held: boolean;
  onEdit: () => void;
}) {
  const files = message.attachments.map(item => item.name).join(', ');
  const {path, running} = view;
  const waits = held && !message.sending;
  return (
    <div className="tray-row">
      <QueueIcon />
      <span
        className={`kind ${waits ? 'held' : ''}`}
        title={
          waits
            ? t('Goes out after you send or queue another message')
            : undefined
        }
      >
        {t(message.sending ? 'Sending' : held ? 'Held' : 'Queued')}
      </span>
      <span
        className="text ellipsis"
        title={[message.text, files].filter(Boolean).join('\n')}
      >
        {message.text || files}
      </span>
      {message.text && message.attachments.length > 0 && (
        <span className="when" title={files}>
          <PaperclipIcon size={12} /> {message.attachments.length}
        </span>
      )}
      {!message.sending && (
        <>
          {/* Only pi takes a message into a running turn. */}
          {!(running && view.agent) && (
            <button
              type="button"
              className="tray-btn"
              title={t(
                running
                  ? 'Send into the running turn now'
                  : view.compacting
                    ? 'Send first, once compacting is done'
                    : 'Send now',
              )}
              onClick={() => void sendQueuedNow(path, message.id)}
            >
              <SteerIcon />
              {t(running ? 'Steer' : view.compacting ? 'Send first' : 'Send')}
            </button>
          )}
          <button
            type="button"
            className="mini-btn"
            aria-label={t('Edit')}
            title={t('Edit')}
            onClick={onEdit}
          >
            <PenIcon size={13} />
          </button>
          <button
            type="button"
            className="mini-btn"
            aria-label={t('Delete queued message')}
            title={t('Delete')}
            onClick={() => deleteQueued(path, message.id)}
          >
            <TrashIcon size={13} />
          </button>
        </>
      )}
    </div>
  );
}

function Tray({
  view,
  onEdit,
}: {
  view: SessionView;
  onEdit: (message: QueuedMessage) => void;
}) {
  const queued = useStore(s => s.queued[view.path]) ?? [];
  const held = useStore(s => s.held[view.path]) ?? false;
  // What pi holds itself: steers waiting for the current tool to finish, and follow-ups an extension queued. Ones a
  // stopped run left over go into the next.
  const {steering, followUp} = view.queue;
  if (
    !view.goal &&
    !view.compacting &&
    !steering.length &&
    !followUp.length &&
    !queued.length
  ) {
    return null;
  }
  const row = (kind: 'steer' | 'queue', text: string, index: number) => (
    <div key={`${kind}-${index}`} className="tray-row">
      {kind === 'steer' ? <SteerIcon /> : <QueueIcon />}
      <span className={`kind ${kind === 'steer' ? 'steer' : ''}`}>
        {t(kind === 'steer' ? 'Steering' : 'Queued')}
      </span>
      <span className="text ellipsis" title={text}>
        {text}
      </span>
      <span className="when">
        {t(
          !view.running
            ? 'with your next message'
            : kind === 'steer'
              ? 'after this tool'
              : 'after this run',
        )}
      </span>
    </div>
  );
  return (
    <div className="tray" role="region" aria-label={t('Pending work')}>
      {view.goal && <GoalRow view={view} goal={view.goal} />}
      {view.compacting && (
        <div className="tray-row" role="status">
          <span className="text shimmer">
            {t('Compacting the conversation…')}
          </span>
        </div>
      )}
      {steering.map((text, index) => row('steer', text, index))}
      {followUp.map((text, index) => row('queue', text, index))}
      {queued.map(message => (
        <QueuedRow
          key={message.id}
          view={view}
          message={message}
          held={held}
          onEdit={() => onEdit(message)}
        />
      ))}
    </div>
  );
}

interface ComposerBoxProps {
  input: Pick<
    ComponentPropsWithRef<'textarea'>,
    | 'ref'
    | 'aria-label'
    | 'title'
    | 'value'
    | 'placeholder'
    | 'onChange'
    | 'onKeyDown'
  >;
  model: ComponentProps<typeof ModelMenu>;
  add: ComponentProps<typeof AddMenu>;
  controls: ReactNode;
  context?: ContextInfo;
  action: {
    label: string;
    title?: string;
    onClick: () => void;
    disabled?: boolean;
    stop?: boolean;
  };
  toolbar?: ReactNode;
  above?: ReactNode;
  children?: ReactNode;
  /** Offers to rewrite the message with the helper model. */
  rewrite?: PromptRewrite;
  onFiles: (files: File[]) => void;
}

/** The same editor and controls for a first message and a reply. */
export function ComposerBox({
  input,
  model,
  add,
  controls,
  context,
  action,
  toolbar,
  above,
  children,
  rewrite,
  onFiles,
}: ComposerBoxProps) {
  const [dragging, setDragging] = useState(false);
  // A message waits for its rewrite: stopping a run never does.
  const waiting = Boolean(rewrite?.busy) && !action.stop;
  return (
    <div className="dock mx-auto w-full max-w-196 shrink-0 px-3 pb-3 @lg:px-6">
      <div className="dock-inner">
        {above}
        {toolbar && (
          <div className="relative mx-3 -mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-t-2xl bg-tray px-2.5 pt-1.5 pb-6.5 text-ink-2">
            {toolbar}
          </div>
        )}
        <div
          role="presentation"
          className={`composer gap-2 rounded-2xl pt-2.5 pr-2 pb-2 pl-3.5 ${dragging ? 'dropping' : ''}`}
          onDragOver={event => {
            if (event.dataTransfer.types.includes('Files')) {
              event.preventDefault();
              setDragging(true);
            }
          }}
          onDragLeave={event => {
            if (
              event.relatedTarget instanceof Node &&
              event.currentTarget.contains(event.relatedTarget)
            ) {
              return;
            }
            setDragging(false);
          }}
          onDrop={event => {
            // Session drags belong to the split view.
            if (event.dataTransfer.types.includes('Files')) {
              event.preventDefault();
              setDragging(false);
              onFiles([...event.dataTransfer.files]);
            }
          }}
        >
          {children}
          <textarea
            {...input}
            rows={2}
            readOnly={rewrite?.busy}
            aria-busy={rewrite?.busy}
            className={`field-sizing-content min-h-11 pt-1 leading-relaxed placeholder:text-ink-4 ${toolbar ? 'max-h-28' : ''} ${rewrite?.busy ? 'text-ink-3' : ''}`}
            onKeyDown={event => {
              // While the draft is being rewritten nothing goes out, and Esc stops the rewrite rather than a run.
              if (rewrite?.busy && !event.nativeEvent.isComposing) {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  rewrite.cancel();
                  return;
                }
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  return;
                }
              }
              if (
                commandKey(event) &&
                event.key === 'u' &&
                !event.altKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                add.pick();
                return;
              }
              input.onKeyDown?.(event);
            }}
            onPaste={event => {
              if (event.clipboardData.files.length) {
                event.preventDefault();
                onFiles([...event.clipboardData.files]);
              }
            }}
          />
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 items-center gap-1">
              <AddMenu {...add} />
              {controls}
            </div>
            <div className="ml-auto flex min-w-0 items-center gap-2">
              {rewrite && (
                <RewriteButtons
                  rewrite={rewrite}
                  empty={!String(input.value ?? '').trim()}
                />
              )}
              {context && <ContextRing context={context} />}
              <ModelMenu {...model} />
              <button
                type="button"
                className={`round-btn size-7 ${action.stop ? 'bg-ink text-surface' : 'text-(--on-accent)'}`}
                disabled={action.disabled || waiting}
                aria-label={action.label}
                title={
                  waiting
                    ? t('Wait for the rewrite, or press {key} to cancel it', {
                        key: keyName('esc'),
                      })
                    : (action.title ?? action.label)
                }
                onClick={action.onClick}
              >
                {action.stop ? <StopIcon /> : <SendIcon />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** `focus`: the box takes the keyboard when it shows; in a split, only the focused pane's does. */
export function Composer({
  view,
  focus = true,
}: {
  view: SessionView;
  focus?: boolean;
}) {
  // Takes a draft left for this session, such as an earlier message taken back to edit.
  const draft = useStore(s => s.drafts[view.path]);
  const [text, setText] = useState(() =>
    draft && !draft.place ? draft.text : '',
  );
  const [mentions, setMentions] = useState<LineMention[]>(() =>
    draft && !draft.place ? (draft.mentions ?? []) : [],
  );
  const ref = useRef<HTMLTextAreaElement>(null);
  const running = view.running;
  // Stopping a run also stops a compaction, including one started by /compact while nothing ran.
  const stoppable = running || view.compacting;
  // Work modes are pi's, for sessions with a project.
  const oneMode = view.chat || Boolean(view.agent);
  const menu = useCommandMenu(view.path, text, setText);
  const rewrite = usePromptRewrite(text, setText, {path: view.path});
  // What the helper model suggests sending next, shown in the empty box until the next run starts.
  const suggestion =
    !stoppable && !text && !mentions.length ? view.suggestion : undefined;
  const unsent = useRef(text);
  unsent.current = text;
  const unsentMentions = useRef(mentions);
  useEffect(() => {
    unsentMentions.current = mentions;
  }, [mentions]);
  // Keeps an unsent message for when the user comes back to this session.
  const files = useAttachments(attachments => {
    const kept = unsentMentions.current;
    if (!unsent.current.trim() && !attachments.length && !kept.length) {
      return;
    }
    keepUnsent(view.path, {
      text: unsent.current,
      attachments,
      ...(kept.length ? {mentions: kept} : {}),
    });
  });
  useEffect(() => {
    if (!draft) return;
    if (draft.place) {
      // A draft offered from elsewhere, or a message that did not go out, must not cost the user what they have typed.
      setText(
        current => placeDraft({text: current, attachments: []}, draft).text,
      );
      files.restore(
        items => placeDraft({text: '', attachments: items}, draft).attachments,
      );
      setMentions(
        current =>
          placeDraft({text: '', attachments: [], mentions: current}, draft)
            .mentions ?? [],
      );
    } else {
      setText(draft.text);
      files.replace(draft.attachments);
      setMentions(draft.mentions ?? []);
    }
    // One that came back on its own leaves the keyboard where the user has it.
    if (draft.place !== 'before') ref.current?.focus();
    setState(s => {
      const {[view.path]: _, ...rest} = s.drafts;
      return {drafts: rest};
    });
  }, [draft]);
  const models = useSessionModels(view.agent);
  const model = models.find(m => m.key === view.model);
  const imageWarning =
    model && !model.images && files.items.some(item => item.kind === 'image')
      ? view.agent
        ? t("{agent} can't read images.", {agent: view.agent.name})
        : t("{model} can't read images. Pick another model to send them.", {
            model: model.name,
          })
      : undefined;

  useEffect(() => {
    // A question over the page, such as whether to trust a project, keeps the keyboard.
    if (focus && !document.querySelector(MODAL)) {
      ref.current?.focus();
    }
  }, [view.path]);

  const send = async (mode: 'prompt' | 'steer') => {
    const message = withMentions(text.trim(), mentions);
    const attached = files.items;
    if (!message && !attached.length) return;
    setText('');
    setMentions([]);
    files.take();
    // A message written while the session is busy waits above the box for the run to end. A goal of pi's is set or cleared now.
    const isGoal = !view.agent && isGoalCommand(message);
    if (mode === 'prompt' && stoppable && !isGoal) {
      queueMessage(view.path, {text: message, attachments: attached});
      return;
    }
    await sendMessage(view.path, message, mode, attached);
  };

  const stop = () => {
    // What the user queued so far waits for them instead of going out once the run stops.
    holdQueue(view.path);
    void attempt(() => trivium.abort(view.path));
  };

  /** Puts a queued message back in the box, in front of whatever is being written there. */
  const edit = (message: QueuedMessage) => {
    if (!unqueueMessage(view.path, message.id)) return;
    setText(current => joinText(message.text, current, '\n\n'));
    files.restore(items => [...message.attachments, ...items]);
    ref.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (menu.onKeyDown(event)) return;
    if (
      event.key === 'Tab' &&
      suggestion &&
      !event.shiftKey &&
      !event.altKey &&
      !commandKey(event)
    ) {
      event.preventDefault();
      setText(suggestion);
      return;
    }
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void send(running && event.altKey && !view.agent ? 'steer' : 'prompt');
    } else if (event.key === 'Escape' && stoppable) {
      event.preventDefault();
      stop();
    } else if (
      event.key === 'Backspace' &&
      mentions.length &&
      event.currentTarget.selectionStart === 0 &&
      event.currentTarget.selectionEnd === 0
    ) {
      // Backspace at the start of the box takes out the last mention, whole, as it would a character.
      event.preventDefault();
      setMentions(mentions.slice(0, -1));
    }
  };

  return (
    <ComposerBox
      input={{
        ref,
        'aria-label': t('Message'),
        value: text,
        placeholder:
          suggestion ||
          (view.agent
            ? t('Work with {agent}', {agent: view.agent.name})
            : t('Work with Trivium')),
        title: running
          ? view.agent
            ? t('Queue a message for after this run')
            : t('Queue a message for after this run, or {keys} to steer it', {
                keys: keyCombo(['⌥', '↵']),
              })
          : view.workMode === 'orchestrator'
            ? t(
                "Describe the task. The agent splits it if it's large, or type / for commands",
              )
            : t('Ask for the next change, or type / for commands'),
        onChange: event => setText(event.target.value),
        onKeyDown,
      }}
      model={{
        value: view.model,
        level: view.thinkingLevel,
        agent: view.agent,
        busy: stoppable,
        onChange: (key, level) => void changeModel(view.path, key, level),
      }}
      add={{
        pick: files.pick,
        items: oneMode
          ? []
          : WORK_MODES.map(mode => ({
              group: t('Work mode'),
              icon: mode.id === 'default' ? <BotIcon /> : <OrchestrateIcon />,
              label: t(mode.label),
              hint:
                mode.id === 'default'
                  ? t('Use subagents when needed')
                  : t('Delegate tasks to subagents and review their work'),
              selected: (view.workMode ?? 'default') === mode.id,
              choose: () => {
                if ((view.workMode ?? 'default') !== mode.id) {
                  void attempt(() => trivium.setWorkMode(view.path, mode.id));
                }
              },
            })),
        commands: {
          path: view.path,
          dismiss: menu.dismiss,
          insert: name => {
            const prefix = `/${name} `;
            setText(current =>
              current === '/'
                ? prefix
                : current.startsWith(prefix)
                  ? current
                  : prefix + current,
            );
            ref.current?.focus();
          },
        },
      }}
      controls={
        <>
          {view.permissions && (
            <PermissionPicker permissions={view.permissions} />
          )}
          {view.agent && (
            <AgentModePicker path={view.path} agent={view.agent} />
          )}
          {!view.chat && view.workMode === 'orchestrator' && (
            <span
              className="flex min-w-0 items-center gap-1 text-sm text-muted"
              title={t('Orchestrator')}
            >
              <span className="mr-1 h-4 w-px shrink-0 bg-line" />
              <OrchestrateIcon size={14} />
              <span className="truncate @max-md:hidden">
                {t('Orchestrator')}
              </span>
            </span>
          )}
        </>
      }
      context={view.context}
      action={
        stoppable
          ? {
              stop: true,
              label: t('Stop'),
              title: t('Stop ({key})', {key: keyName('esc')}),
              onClick: stop,
            }
          : {
              label: t('Send'),
              disabled: !text.trim() && !files.items.length && !mentions.length,
              onClick: () => void send('prompt'),
            }
      }
      onFiles={files.addFiles}
      rewrite={rewrite}
      above={
        <>
          <Tray view={view} onEdit={edit} />
          {menu.open && (
            <CommandMenu
              items={menu.items}
              active={menu.active}
              argsMode={menu.argsMode}
              onHover={menu.setActive}
              onChoose={item => {
                menu.choose(item);
                ref.current?.focus();
              }}
            />
          )}
        </>
      }
    >
      <MentionChips
        items={mentions}
        onRemove={id => {
          setMentions(list => list.filter(each => each.id !== id));
          ref.current?.focus();
        }}
      />
      <AttachmentChips
        items={files.items}
        pending={files.pending}
        warning={imageWarning}
        onRemove={files.remove}
      />
    </ComposerBox>
  );
}
