import {useMemo} from 'react';
import type {DiffLine} from '../../shared/protocol.ts';
import {highlightDiff} from '../highlight.ts';
import {t} from '../i18n.tsx';
import {CodeText} from './ContentPane.tsx';

const ROW = {
  add: 'diff-line is-add flex whitespace-pre-wrap',
  del: 'diff-line is-del flex whitespace-pre-wrap',
  ctx: 'diff-line is-ctx flex whitespace-pre-wrap',
} as const;

/**
 * Diff lines with line numbers; `empty` is what to say when there are none. A long line wraps beside its number. With
 * `language`, the code is highlighted, in the text's own color rather than the green or red of its line, which its
 * background still shows.
 */
export function DiffView({
  lines,
  tooLarge,
  empty,
  language,
}: {
  lines: DiffLine[];
  tooLarge: boolean;
  empty: string;
  language?: string;
}) {
  const code = useMemo(
    () => (tooLarge ? undefined : highlightDiff(lines, language)),
    [lines, tooLarge, language],
  );
  if (tooLarge) {
    return (
      <p className="diff-note">{t('This file is too large to show a diff.')}</p>
    );
  }
  if (!lines.length) {
    return <p className="diff-note">{empty}</p>;
  }
  return (
    <div>
      {lines.map((line, index) =>
        line.kind === 'hunk' ? (
          // A hunk's header names where it starts, so no two are the same.
          <div
            key={`hunk:${line.text}`}
            className="diff-hunk wrap-anywhere whitespace-pre-wrap"
          >
            {line.text}
          </div>
        ) : (
          <div
            key={`${line.kind}:${line.oldNo ?? ''}:${line.newNo ?? ''}`}
            className={ROW[line.kind]}
            // Lines of the file as it is now carry their number there; removed lines have none.
            data-line={line.kind === 'del' ? undefined : line.newNo}
          >
            <span className="no w-11 flex-none">
              {line.kind === 'del' ? line.oldNo : line.newNo}
            </span>
            <span
              className={
                code?.[index]?.length
                  ? 'text min-w-0 flex-1 wrap-anywhere text-ink-2'
                  : 'text min-w-0 flex-1 wrap-anywhere'
              }
            >
              <CodeText runs={code?.[index]} text={line.text} />
            </span>
          </div>
        ),
      )}
    </div>
  );
}
