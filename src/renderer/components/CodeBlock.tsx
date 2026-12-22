import {useMemo} from 'react';
import {highlightLines, languageNamed} from '../highlight.ts';
import {useCopy} from '../hooks.ts';
import {t} from '../i18n.tsx';
import {CheckIcon, CopyIcon} from '../icons.tsx';
import {Runs} from './ContentPane.tsx';

/**
 * A fenced code block, highlighted in the language its fence names, with a button to copy it. One still being written
 * can't be copied yet. Long lines scroll sideways, or wrap in an element marked `data-wrap`, as a previewed file is.
 */
export function CodeBlock({
  code,
  info,
  closed,
}: {
  code: string;
  /** What follows the opening fence, such as "ts". */
  info: string;
  closed: boolean;
}) {
  const {copied, copy} = useCopy();
  const name = info.trim().split(/\s+/)[0];
  // One list of runs, line breaks among them, so selecting the code by hand copies it exactly too.
  const runs = useMemo(
    () =>
      highlightLines(code, languageNamed(name))?.flatMap((line, index) =>
        index > 0 ? [{text: '\n'}, ...line] : line,
      ) ?? [{text: code}],
    [code, name],
  );
  return (
    <div className="rounded-lg bg-tray not-last:mb-2.5">
      <div className="flex min-h-8 items-center justify-between pr-1.5 pl-3.5 text-sm text-ink-3 select-none">
        <span className="truncate">{name}</span>
        {closed && (
          <button
            type="button"
            className="flex min-h-6.5 flex-none items-center gap-1.5 rounded-md border-0 bg-transparent px-2 hover:bg-line hover:text-ink"
            aria-label={copied ? t('Copied') : t('Copy code')}
            onClick={() => copy(code)}
          >
            {copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
            {copied ? t('Copied') : t('Copy')}
          </button>
        )}
      </div>
      <pre className="m-0 max-h-none overflow-x-auto rounded-none border-0 bg-transparent px-3.5 pt-0 pb-3 whitespace-pre text-ink-2 in-data-wrap:whitespace-pre-wrap">
        <code className="bg-transparent p-0 font-mono text-sm/5">
          <Runs runs={runs} at={0} />
        </code>
      </pre>
    </div>
  );
}
