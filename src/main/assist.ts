/**
 * Short model calls made beside a conversation, never into it: a session's title, a rewrite of the message being
 * written, and the message the user might send next. Each is a system prompt and one user message; what comes back
 * is cleaned of the wrapping models add, such as quotes, fences or a "Title:" label.
 */

/** What a model is asked, as pi's Context takes it. */
export interface AssistRequest {
  system: string;
  user: string;
}

const TITLE_MAX = 60;
const SUGGESTION_MAX = 200;
/** The model reads at most this much of a prompt, and of a reply, the end of which says where the work got to. */
const PROMPT_CHARS = 4000;
const ANSWER_CHARS = 6000;
/** What the next-step model writes when the work has no obvious next step. */
const NO_SUGGESTION = 'NONE';

function head(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function tail(text: string, max: number): string {
  return text.length > max ? `…${text.slice(-max)}` : text;
}

export function titleRequest(prompt: string): AssistRequest {
  return {
    system: [
      'You name conversations between a user and a coding agent.',
      `Reply with a title of at most ${TITLE_MAX} characters that says what the user wants done, in the language of their message.`,
      'Use sentence case. No quotes, no trailing period, no Markdown, nothing else.',
    ].join(' '),
    user: head(prompt, PROMPT_CHARS),
  };
}

/** `previous`: the last exchange of the conversation, which a short follow-up such as "fix it" refers to. */
export function rewriteRequest(
  draft: string,
  previous?: {prompt: string; answer: string},
): AssistRequest {
  return {
    system: [
      'You improve messages a user is about to send to a coding agent.',
      'Rewrite the message so the agent can act on it: state the goal, the scope and what done looks like, and keep every file, name, constraint and detail the user gave.',
      'Do not invent requirements, do not answer the message, and keep it about as short as the task allows.',
      "Write in the language of the user's message.",
      'Reply with the rewritten message only, with no preamble and no quotes around it.',
    ].join(' '),
    user: previous
      ? [
          'The conversation so far ended with this exchange, for context only:',
          `<user>\n${head(previous.prompt, PROMPT_CHARS)}\n</user>`,
          `<agent>\n${tail(previous.answer, ANSWER_CHARS)}\n</agent>`,
          '',
          'Rewrite this message:',
          `<message>\n${draft}\n</message>`,
        ].join('\n')
      : draft,
  };
}

export function nextStepRequest(prompt: string, answer: string): AssistRequest {
  return {
    system: [
      'A coding agent just finished a turn. Suggest the message the user is most likely to send next, written as the user would write it to the agent.',
      `One short sentence, at most ${SUGGESTION_MAX} characters, in the language of the user's message.`,
      'Prefer the natural next step the agent offered or left open, such as running the tests, committing or applying a fix it found.',
      'When the work or answer is complete, suggest a useful follow-up instead, such as checking the result, an example, or the next related task.',
      `Reply ${NO_SUGGESTION} only when the agent asked the user a question that only the user can answer, such as a choice or a missing detail.`,
      'Reply with the message only, with no quotes.',
    ].join(' '),
    user: [
      `<user>\n${head(prompt, PROMPT_CHARS)}\n</user>`,
      `<agent>\n${tail(answer, ANSWER_CHARS)}\n</agent>`,
    ].join('\n'),
  };
}

/** The reply without a fence or quotes around all of it, or a label such as "Title:" in front. */
export function cleanReply(text: string): string {
  let out = text.trim();
  const fenced = /^```[\w-]*\n([\s\S]*?)\n?```$/.exec(out)?.[1];
  if (fenced !== undefined) {
    out = fenced.trim();
  }
  out = out.replace(
    /^(title|rewritten message|message|suggestion|next step)\s*:\s*/i,
    '',
  );
  const [, open = '', inner = ''] =
    /^(["'“‘「])([\s\S]*)["'”’」]$/.exec(out) ?? [];
  if (open && !inner.includes(open)) {
    out = inner.trim();
  }
  return out;
}

/** One line, short enough for the sidebar; undefined when the model gave nothing usable. */
export function cleanTitle(text: string): string | undefined {
  const line = cleanReply(text)
    .split('\n')
    .map(part => part.trim())
    .find(Boolean)
    ?.replace(/^#+\s*/, '')
    .replace(/[.。]$/, '')
    .trim();
  if (!line) {
    return undefined;
  }
  return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1)}…` : line;
}

/** A suggestion fit for the message box; undefined when the model saw no next step. */
export function cleanSuggestion(text: string): string | undefined {
  const line = cleanReply(text).replace(/\s+/g, ' ').trim();
  if (!line || new RegExp(`^\\W*${NO_SUGGESTION}\\W*$`, 'i').test(line)) {
    return undefined;
  }
  return line.length > SUGGESTION_MAX ? undefined : line;
}
