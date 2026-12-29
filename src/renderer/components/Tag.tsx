import type {ReactNode} from 'react';

export type Tone = 'ok' | 'bad' | 'warn' | 'accent' | 'neutral';
/** What a tag's color says: it went well, it failed, it needs a look, it is live or a tool, or it is a plain fact. */
export const TONES: Record<Tone, string> = {
  ok: 'bg-add-bg text-add',
  bad: 'bg-del-bg text-del',
  warn: 'bg-warn-bg text-warn',
  accent: 'bg-soft text-accent-text',
  neutral: 'bg-tab text-ink-2',
};

/** A small colored label for what something is or came to. */
export function Tag({
  tone,
  mono = false,
  children,
}: {
  tone: Tone;
  mono?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex flex-none items-center gap-1 rounded-md px-1.75 text-xs/4.5 font-medium whitespace-nowrap ${mono ? 'font-mono' : 'font-sans'} ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
