import {BUILT_IN_AGENT} from '../../shared/acp-agents.ts';
import type {Handover} from '../../shared/protocol.ts';
import {tokens} from '../format.ts';
import {t} from '../i18n.tsx';
import {effortLabel} from './ModelSelect.tsx';

/** Who takes over, on what: "Codex · GPT-6 Luna, Medium". */
function taker({to, model, level}: Handover): string {
  // The others name their own levels.
  const thinking =
    level && to === BUILT_IN_AGENT ? effortLabel(level, undefined) : level;
  const on = [model, thinking].filter(Boolean).join(', ');
  return on ? `${to} · ${on}` : to;
}

/** What the agent is given of the conversation, and what it isn't. */
function given({to, how, kept, total, cut, limit}: Handover): string[] {
  if (how === 'whole') {
    return [t('It reads the whole conversation, except thinking.')];
  }
  const isPart = kept < total;
  const count = {to, kept, total, limit: tokens(limit)};
  return [
    how === 'since'
      ? isPart
        ? t(
            '{to} remembers its own part. Only about {limit} tokens can be handed over, so it gets {kept} of the {total} messages and steps since.',
            count,
          )
        : t(
            '{to} remembers its own part and gets the {total} messages and steps since. They fit the limit of about {limit} tokens.',
            count,
          )
      : isPart
        ? t(
            'Only about {limit} tokens can be handed over, so {to} gets {kept} of {total} messages and steps: your first request, the latest messages and the last changes.',
            count,
          )
        : t(
            'All {total} messages and steps fit the limit of about {limit} tokens. Thinking and images are left out.',
            count,
          ),
    ...(cut ? [t('Long ones are shortened: {n}.', {n: cut})] : []),
    ...(isPart || cut ? [t('It can look up the rest in a file.')] : []),
  ];
}

/**
 * Where another agent took over the conversation above: who it was, on which model, and how much of the conversation it
 * was given. `next` says the same of the user's next message, before it goes out.
 */
export function HandoverNotice({
  handover,
  next = false,
}: {
  handover: Handover;
  next?: boolean;
}) {
  const {from, to} = handover;
  const names = {from, to: taker(handover)};
  const title =
    from === to
      ? next
        ? t(
            '{to} has no memory of the conversation above, and gets it with your next message',
            names,
          )
        : t(
            '{to} had no memory of the conversation above, and was given it',
            names,
          )
      : next
        ? t(
            'Your next message hands this conversation over from {from} to {to}',
            names,
          )
        : t('Conversation above handed over from {from} to {to}', names);
  const rules =
    next && from !== to && to !== BUILT_IN_AGENT
      ? [
          t(
            "{to} asks for permission by its own rules. Trivium's don't apply to it, and .env files aren't blocked.",
            {to},
          ),
        ]
      : [];
  return (
    <div role="note" className="flex flex-col gap-1.5 text-sm">
      <div className="flex items-center gap-3">
        <span className="h-px min-w-4 flex-1 bg-line" aria-hidden="true" />
        <span className="text-center font-medium text-ink-2">{title}</span>
        <span className="h-px min-w-4 flex-1 bg-line" aria-hidden="true" />
      </div>
      <p className="m-0 px-7 text-center text-ink-3">
        {[...given(handover), ...rules].join(' ')}
      </p>
    </div>
  );
}
