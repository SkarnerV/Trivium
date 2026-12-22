import {type KeyboardEvent, useEffect, useRef, useState} from 'react';
import {
  GOAL_CONTINUATIONS,
  type GoalUpdate,
  type SessionGoal,
} from '../../shared/goals.ts';
import type {SessionView} from '../../shared/protocol.ts';
import {PenIcon, TargetIcon, TrashIcon} from '../icons.tsx';
import {attempt, trivium} from '../store.ts';
import {t} from '../i18n.tsx';

const MINI_BUTTON =
  'grid size-6.5 flex-none cursor-pointer place-items-center rounded-md border-0 bg-transparent p-0 text-muted hover:bg-tab';

/** Where the goal stands in a word or two, and what to know about it on hover. */
function standing({
  goal,
  goalWaiting,
  running,
}: Pick<SessionView, 'goalWaiting' | 'running'> & {goal: SessionGoal}): {
  label: string;
  detail?: string;
} {
  const {status, reason, note, continuations} = goal;
  if (status === 'complete') {
    return {label: t('Done'), detail: note};
  }
  if (status === 'active') {
    if (goalWaiting === 'plan') {
      return {
        label: t('Waiting for Plan mode'),
        detail: t('It goes on once you accept a plan or leave Plan mode.'),
      };
    }
    if (goalWaiting === 'background') {
      return {
        label: t('Waiting for background work'),
        detail: t('It goes on when a subagent or command reports back.'),
      };
    }
    if (!running) {
      return {label: t('Starting')};
    }
    return continuations
      ? {
          label: t('Continuing {count} of {total}', {
            count: continuations,
            total: GOAL_CONTINUATIONS,
          }),
          detail: t(
            'The agent ended its turn before the goal was reached, so Trivium asked it to go on.',
          ),
        }
      : {label: t('Working')};
  }
  switch (reason) {
    case 'blocked':
      return {label: t('Needs you'), detail: note};
    case 'error':
      return {label: t('Paused after an error'), detail: note};
    case 'limit':
      return {
        label: t('Paused at the limit'),
        detail: t(
          'Trivium continued it {count} times in a row. Resume to go on.',
          {count: continuations},
        ),
      };
    case 'stopped':
      return {
        label: t('Paused'),
        detail: t('You stopped the run. Resume to go on.'),
      };
    case 'interrupted':
      return {
        label: t('Paused'),
        detail: t(
          'Its run ended before the goal was reached. Resume to go on.',
        ),
      };
    case 'forked':
      return {
        label: t('Paused'),
        detail: t(
          'It came with the fork. Resume to work toward it here as well.',
        ),
      };
    case 'user':
    case undefined:
      return {label: t('Paused')};
  }
}

/** The goal's text in a box: Enter or leaving it saves, Escape leaves it as it was. */
function GoalEditor({
  text: saved,
  onSave,
  onClose,
}: {
  text: string;
  /** Resolves false when it was refused. */
  onSave: (text: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [text, setText] = useState(saved);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const box = input.current;
    box?.focus();
    box?.setSelectionRange(box.value.length, box.value.length);
  }, []);
  const save = async () => {
    const next = text.trim();
    if (!next || next === saved || (await onSave(next))) {
      onClose();
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      // Leaving the box is what saves, so that one press saves once.
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };
  return (
    <textarea
      ref={input}
      rows={1}
      aria-label={t('Goal')}
      className="my-1.5 field-sizing-content max-h-28 min-w-0 flex-1 resize-none border-0 bg-transparent p-0 text-ink outline-none"
      value={text}
      onChange={event => setText(event.target.value)}
      onBlur={() => void save()}
      onKeyDown={onKeyDown}
    />
  );
}

/** The session's goal above its message box: where it stands, and pausing, resuming, editing or clearing it. */
export function GoalRow({view, goal}: {view: SessionView; goal: SessionGoal}) {
  const [editing, setEditing] = useState(false);
  const update = async (change: GoalUpdate) =>
    (await attempt(() =>
      trivium.updateGoal(view.path, change).then(() => true),
    )) ?? false;
  const {label, detail} = standing({...view, goal});
  return (
    <div className="flex min-h-8.5 items-center gap-1.5 border-b border-line pr-2 pl-3 last:border-b-0 @md:gap-2.5">
      <span className="grid flex-none">
        <TargetIcon size={14} />
      </span>
      <span className="flex-none font-medium text-ink @md:w-14">
        {t('Goal')}
      </span>
      {editing && goal.status !== 'complete' ? (
        <GoalEditor
          text={goal.text}
          onSave={text => update({action: 'set', text})}
          onClose={() => setEditing(false)}
        />
      ) : (
        <>
          <span className="min-w-16 flex-1 truncate" title={goal.text}>
            {goal.text}
          </span>
          <span
            className={`truncate ${goal.reason === 'blocked' ? 'text-warn' : 'text-muted'}`}
            role="status"
            title={detail}
          >
            {label}
          </span>
          {goal.status !== 'complete' && (
            <>
              <button
                type="button"
                className="h-6 flex-none cursor-pointer rounded-md border-0 bg-transparent px-2 text-ink-2 hover:bg-tab hover:text-ink"
                onClick={() =>
                  void update({
                    action: goal.status === 'active' ? 'pause' : 'resume',
                  })
                }
              >
                {t(goal.status === 'active' ? 'Pause' : 'Resume')}
              </button>
              <button
                type="button"
                className={MINI_BUTTON}
                aria-label={t('Edit goal')}
                title={t('Edit')}
                onClick={() => setEditing(true)}
              >
                <PenIcon size={13} />
              </button>
            </>
          )}
          <button
            type="button"
            className={MINI_BUTTON}
            aria-label={t('Clear goal')}
            title={t('Clear')}
            onClick={() => void update({action: 'clear'})}
          >
            <TrashIcon size={13} />
          </button>
        </>
      )}
    </div>
  );
}
