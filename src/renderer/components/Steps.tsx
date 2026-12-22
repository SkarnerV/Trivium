import {Fragment, useEffect, useState} from 'react';
import type {Run, Step} from '../../shared/protocol.ts';
import {duration, oneLine} from '../format.ts';
import {useNow} from '../hooks.ts';
import {Chevron, EyeIcon} from '../icons.tsx';
import {usePreviewOpener} from '../preview.ts';
import {EditDetail} from './EditDetail.tsx';
import {ImageTile} from './ImageTile.tsx';
import {Markdown} from './Markdown.tsx';
import {SubagentGroup} from './Subagents.tsx';
import {t} from '../i18n.tsx';
import {blocksOf} from '../timeline.ts';
import {currentStep} from '../agents.ts';
import {liveVerb} from '../verbs.ts';

/**
 * The step under way, or the last one while the agent decides what to do next. It stays until the next
 * step starts, so quick reads and edits do not flash by. Commands also show their latest line of output.
 */
function LiveStep({step, now}: {step: Step; now: number}) {
  // A subagent call's rows already show what each agent is doing.
  if (step.subagent) {
    return null;
  }
  const running = step.status === 'running';
  const prose = step.tool === 'think';
  const time = running && step.startedAt ? duration(now - step.startedAt) : '';
  const verb = liveVerb(step);
  // One line however long or many-lined the arguments are; the step itself keeps them whole.
  const target = oneLine(step.target);
  // A flat row under the run's header, its dot in the step rows' mark column. One line each, never
  // wider than the thread: whatever the arguments, nothing here scrolls sideways.
  return (
    <div className="flex max-w-full min-w-0 flex-col gap-0.5 overflow-hidden text-sm">
      <div className="flex min-h-6.5 min-w-0 items-center gap-2.5">
        <span className="flex w-3 flex-none justify-center">
          {/* Between steps the dot rests, so the line reads as the last thing done. */}
          <span
            className={`size-1.5 rounded-full ${running ? 'bg-accent' : 'bg-border'}`}
          />
        </span>
        <span className="max-w-1/2 truncate text-ink-3" title={verb}>
          {verb}
        </span>
        {prose ? (
          <span className="min-w-0 flex-1 truncate text-ink-2">{target}</span>
        ) : (
          <code
            className="min-w-0 flex-1 truncate font-mono text-xs text-ink-2"
            title={oneLine(step.target, 2000)}
          >
            {target}
          </code>
        )}
        <span className="flex-none font-mono text-xs text-ink-4 tabular-nums">
          {time}
        </span>
      </div>
      {/* Only the latest line: enough to see it is moving. The full output is in the step. Until the
			    command prints something, the line says so rather than sitting empty. */}
      {SHELL_TOOLS.has(step.tool) && running && (
        <div className="truncate pl-5.5 font-mono text-xs text-ink-4">
          {lastLine(step.tail) || t('Waiting for output…')}
        </div>
      )}
    </div>
  );
}

function lastLine(text: string | undefined): string {
  // A progress bar redraws its line with carriage returns: the latest draw is what shows.
  const line = text?.split('\n').findLast(part => part.trim()) ?? '';
  return oneLine(line.split('\r').findLast(part => part.trim()) ?? '');
}

/** Steps that run a shell command: bash, or PowerShell on Windows. */
const SHELL_TOOLS = new Set(['bash', 'powershell']);

/** Steps whose target is a file the agent read or wrote. */
const FILE_TOOLS = new Set(['read', 'edit', 'write']);

/** The widest the steps' tool column grows; a longer name ends in an ellipsis. */
const TOOL_WIDTH_MAX = 140;

const failedIn = (steps: Step[]) =>
  steps.filter(step => step.status === 'error' || step.tone === 'error').length;

function StepRow({
  step,
  now,
  preview,
}: {
  step: Step;
  now: number;
  preview: ReturnType<typeof usePreviewOpener>;
}) {
  const [open, setOpen] = useState(false);
  const time =
    step.durationMs !== undefined
      ? duration(step.durationMs)
      : step.status === 'running' && step.startedAt
        ? duration(now - step.startedAt)
        : '';
  const tone =
    step.status === 'error'
      ? 'error'
      : step.status === 'running'
        ? 'running'
        : step.tone;
  return (
    <li className={`step ${tone}`}>
      <details onToggle={event => setOpen(event.currentTarget.open)}>
        <summary className="step-summary" title={oneLine(step.target, 2000)}>
          <span className="mark" aria-hidden="true" />
          <span className="tool ellipsis">{step.tool}</span>
          <span
            className={`target ellipsis${step.tool === 'think' ? ' prose' : ''}`}
          >
            {oneLine(step.target)}
          </span>
          <span className="meta">
            {preview &&
              FILE_TOOLS.has(step.tool) &&
              step.target &&
              step.status !== 'error' && (
                <button
                  type="button"
                  className="step-preview"
                  aria-label={t('Preview {file}', {file: step.target})}
                  title={t('Preview')}
                  onClick={event => {
                    // Inside the step's summary: open the file, not the step.
                    event.preventDefault();
                    preview(step.target);
                  }}
                >
                  <EyeIcon size={13} />
                </button>
              )}
            {step.meta}
          </span>
          <span className="time">{time}</span>
          <span className="step-chevron">
            <Chevron open={false} />
          </span>
        </summary>
        {/* Drawn once opened: a run can hold many edits, each highlighted line by line. */}
        {step.diff ? (
          open && <EditDetail step={step} diff={step.diff} />
        ) : (
          <div className="step-detail">
            {step.tool === 'think' ? (
              <Markdown text={step.content ?? step.target} />
            ) : (
              <>
                <div className="step-detail-label">{t('Input')}</div>
                <pre>{step.input ?? step.target}</pre>
                <div className="step-detail-label">{t('Output')}</div>
                {step.images?.length ? (
                  <div className="step-images">
                    {step.images.map(image => (
                      <ImageTile key={image.id} image={image} size="large" />
                    ))}
                  </div>
                ) : null}
                {/* Beside an image, a one-line result like "Read image file [image/png]" says nothing new. */}
                {!(step.images?.length && !step.output?.includes('\n')) && (
                  <pre>
                    {step.output ||
                      step.tail ||
                      t(
                        step.status === 'running'
                          ? 'Waiting for output…'
                          : 'No text output.',
                      )}
                  </pre>
                )}
              </>
            )}
          </div>
        )}
      </details>
    </li>
  );
}

/** Steps by tool, in the order each tool was first used: "read 2 · edit 4 · bash 1". */
export function tallyOf(steps: Step[]): string {
  const counts = new Map<string, number>();
  for (const step of steps) {
    counts.set(step.tool, (counts.get(step.tool) ?? 0) + 1);
  }
  return [...counts].map(([tool, n]) => `${tool} ${n}`).join(' · ');
}

/**
 * A run as it happened, with tool calls grouped between progress notes. Once the answer is finished,
 * the whole history folds into the line that times it.
 */
export function Steps({
  run,
  live,
  tally = false,
}: {
  run: Run;
  live: boolean;
  tally?: boolean;
}) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(false), [live]);
  const preview = usePreviewOpener();
  const now = useNow(live ? 1000 : 0);
  const blocks = blocksOf(run.steps);
  if (!blocks.length && !live) {
    return null;
  }
  const groups = blocks.filter(block => block.kind === 'steps');
  const steps = blocks.flatMap(block =>
    block.kind === 'steps'
      ? block.steps
      : block.kind === 'subagents'
        ? [block.step]
        : [],
  );
  const end = live ? now : run.endedAt;
  const total = run.startedAt && end ? duration(end - run.startedAt) : '';
  const count = steps.length;
  const agents = steps.reduce(
    (sum, step) => sum + (step.subagent?.children.length ?? 0),
    0,
  );
  // A failed command or tool would otherwise only show once the steps are open.
  const failed = failedIn(steps);
  // Size the tool column to the longest tool name so targets line up, in every group alike.
  // Capped, so a long MCP tool name can't take the row's width from its target, time and chevron.
  const toolWidth = Math.min(
    TOOL_WIDTH_MAX,
    Math.max(36, ...steps.map(step => step.tool.length * 7.3 + 2)),
  );
  // Once the answer is coming in, it shows what is happening on its own.
  const current = live ? currentStep(run) : undefined;
  // Among several groups, one step is shown as it is: "1 step" would hide it and take the same room.
  const folds = (group: {steps: Step[]}) =>
    groups.length === 1 || group.steps.length > 1;
  const foldable = groups.filter(folds);
  const allOpen =
    foldable.length > 0 && foldable.every(group => opened.has(group.id));
  const finished = !live && Boolean(run.answer);
  // A usage limit that ended the run is told against the fan-out it cut short, its last one.
  const limitedFanout = run.limit
    ? steps.findLast(step => (step.subagent?.children.length ?? 0) > 1)?.id
    : undefined;
  const toggle = (id: string) =>
    setOpened(before => {
      const next = new Set(before);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  return (
    <>
      {/* After the answer, this line also folds the progress notes away. */}
      <button
        type="button"
        className="steps-toggle"
        aria-expanded={finished ? expanded : allOpen}
        onClick={() => {
          if (finished) {
            setExpanded(!expanded);
          }
          setOpened(
            !finished && allOpen
              ? new Set()
              : new Set(foldable.map(group => group.id)),
          );
        }}
      >
        {tally ? (
          // A subagent's session: how many steps of each tool, and how long it took at the end.
          <>
            {(finished || foldable.length > 0) && (
              <Chevron open={finished ? expanded : allOpen} />
            )}
            <span className={live ? 'shimmer' : undefined}>
              {t(count === 1 ? '{n} step' : '{n} steps', {n: count})}
            </span>
            {count > 0 && (
              <span className="steps-tally">· {tallyOf(steps)}</span>
            )}
            {failed > 0 && (
              <span className="steps-failed">
                · {t('{n} failed', {n: failed})}
              </span>
            )}
            {total && <span className="steps-time">{total}</span>}
          </>
        ) : (
          <>
            <span>
              <strong className={live ? 'shimmer' : undefined}>
                {t(
                  live
                    ? 'Working'
                    : run.status === 'aborted'
                      ? 'Stopped'
                      : 'Worked',
                )}
              </strong>
              {total && ` ${t('for {time}', {time: total})}`}
            </span>
            {count > 0 && (
              <span>
                · {t(count === 1 ? '{n} step' : '{n} steps', {n: count})}
              </span>
            )}
            {agents > 0 && (
              <span>
                · {t(agents === 1 ? '{n} agent' : '{n} agents', {n: agents})}
              </span>
            )}
            {failed > 0 && (
              <span className="steps-failed">
                · {t('{n} failed', {n: failed})}
              </span>
            )}
            {(finished || foldable.length > 0) && (
              <Chevron open={finished ? expanded : allOpen} />
            )}
          </>
        )}
      </button>
      {blocks.map(block => {
        // Once the answer is in, the agents it started stay in view, so they can still be opened.
        if (block.kind === 'subagents') {
          return (
            <SubagentGroup
              key={block.id}
              step={block.step}
              now={now}
              limit={block.id === limitedFanout ? run.limit : undefined}
            />
          );
        }
        if (finished && !expanded) {
          return null;
        }
        if (block.kind === 'note') {
          return (
            <div key={block.id} className="answer">
              <Markdown text={block.text} diagrams />
            </div>
          );
        }
        const open = !folds(block) || opened.has(block.id);
        const groupFailed = failedIn(block.steps);
        return (
          <Fragment key={block.id}>
            {groups.length > 1 && folds(block) && (
              <button
                type="button"
                className="steps-toggle steps-group"
                aria-expanded={open}
                onClick={() => toggle(block.id)}
              >
                <span>
                  {t(block.steps.length === 1 ? '{n} step' : '{n} steps', {
                    n: block.steps.length,
                  })}
                </span>
                {groupFailed > 0 && (
                  <span className="steps-failed">
                    · {t('{n} failed', {n: groupFailed})}
                  </span>
                )}
                <Chevron open={open} />
              </button>
            )}
            {open && (
              <ol
                className="steps"
                style={{['--tool-w' as string]: `${toolWidth}px`}}
              >
                {block.steps.map(step => (
                  <StepRow
                    key={step.id}
                    step={step}
                    now={now}
                    preview={preview}
                  />
                ))}
              </ol>
            )}
          </Fragment>
        );
      })}
      {current && <LiveStep step={current} now={now} />}
    </>
  );
}
