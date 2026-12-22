import {useState} from 'react';
import type {DiffLine, Step} from '../../shared/protocol.ts';
import {languageOf} from '../highlight.ts';
import {t} from '../i18n.tsx';
import {DiffView} from './DiffView.tsx';

/** One of the ways to read an edit; the one showing is bold. */
function ViewButton({
  label,
  shown,
  onShow,
}: {
  label: string;
  shown: boolean;
  onShow: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={shown}
      className={`min-h-6.5 border-0 bg-transparent p-0 text-sm ${shown ? 'font-semibold text-ink' : 'text-ink-3 hover:text-ink'}`}
      onClick={onShow}
    >
      {label}
    </button>
  );
}

/** What the tool was given, or what it answered, as it was. */
function RawText({label, text}: {label: string; text: string}) {
  return (
    <>
      <div className="font-sans text-xs font-semibold text-ink-3">{label}</div>
      <pre className="mt-1 mb-3 font-mono text-sm/5 wrap-anywhere whitespace-pre-wrap text-ink-2 last:mb-0">
        {text}
      </pre>
    </>
  );
}

/**
 * A finished edit opened in the conversation: the lines it changed, as Source Control shows them, or the raw input and
 * output of the tool.
 */
export function EditDetail({step, diff}: {step: Step; diff: DiffLine[]}) {
  const [raw, setRaw] = useState(false);
  // A finished edit's diff never changes, but each update of a run sends it again: keeping the first saves highlighting
  // it every time. The first line only says where the first change starts, which the line numbers show.
  const [lines] = useState(() => diff.slice(1));
  return (
    <div className="flex gap-2.5">
      {/* The line down the steps' left edge goes on past the diff. */}
      <span className="flex w-3 flex-none justify-center" aria-hidden="true">
        <span className="w-px bg-border" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5 pb-3.5">
        <div className="flex gap-3.5 pb-1">
          <ViewButton
            label={t('Changes')}
            shown={!raw}
            onShow={() => setRaw(false)}
          />
          <ViewButton
            label={t('Raw')}
            shown={raw}
            onShow={() => setRaw(true)}
          />
        </div>
        <div className="max-h-90 overflow-auto font-mono text-sm/5">
          {raw ? (
            <>
              <RawText label={t('Input')} text={step.input ?? step.target} />
              <RawText
                label={t('Output')}
                text={step.output ?? t('No text output.')}
              />
            </>
          ) : (
            <DiffView
              lines={lines}
              tooLarge={false}
              empty=""
              language={languageOf(step.target)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
