import {type ReactNode, useRef} from 'react';
import type {DiffLine, ProjectFile} from '../../shared/protocol.ts';
import {t} from '../i18n.tsx';
import {CloseIcon} from '../icons.tsx';
import {SelectionMention} from './SelectionMention.tsx';

/** A tab's list, with the whole height of the tab. */
export function ListView({list}: {list: ReactNode}) {
  return (
    <div className="split-view">
      <div className="split-list">{list}</div>
    </div>
  );
}

export type PaneMode = 'changes' | 'file';

/**
 * A file picked from a list, in a tab of its own: its name and folder, a switch between its changes and the whole file when
 * it has both, its actions, and its lines. Escape closes it. With `mention`, lines selected in it can be mentioned in
 * that session's message box, by the file's path from its project.
 */
export function ContentPane({
  name,
  dir,
  title,
  meta,
  modes,
  mode,
  onMode,
  actions,
  onClose,
  mention,
  children,
}: {
  name: string;
  dir?: string;
  title?: string;
  meta?: ReactNode;
  modes?: PaneMode[];
  mode?: PaneMode;
  onMode?: (mode: PaneMode) => void;
  actions?: ReactNode;
  onClose: () => void;
  mention?: {session: string; rel: string};
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  return (
    <section
      className="content-pane"
      aria-label={title ?? name}
      onKeyDown={event => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          onClose();
        }
      }}
    >
      <div className="cp-head" title={title}>
        <span className="cp-name mono ellipsis">{name}</span>
        <span className="cp-dir ellipsis">
          {dir}
          {meta && <span className="cp-meta">{meta}</span>}
        </span>
        {modes && modes.length > 1 && onMode && (
          <span className="cp-switch" role="group" aria-label={t('Show')}>
            {modes.map(each => (
              <button
                key={each}
                type="button"
                aria-pressed={each === mode}
                onClick={() => onMode(each)}
              >
                {each === 'changes' ? t('Changes') : t('File')}
              </button>
            ))}
          </span>
        )}
        {actions}
        <button
          type="button"
          className="icon-btn"
          aria-label={t('Close {name}', {name})}
          title={t('Close')}
          onClick={onClose}
        >
          <CloseIcon size={12} />
        </button>
      </div>
      {/* Selected lines show in a soft tint of the accent that keeps the text's own color, rather than the system's. */}
      <div
        className="cp-body selection:bg-accent/20 selection:text-ink"
        ref={body}
        data-select-area
      >
        {children}
      </div>
      {mention && (
        <SelectionMention
          body={body}
          session={mention.session}
          rel={mention.rel}
        />
      )}
    </section>
  );
}

/** Lines git sees as added or changed, by their number in the file, from that file's diff. */
export function changeMarks(
  lines: DiffLine[] | undefined,
): Map<number, 'add' | 'change'> {
  const marks = new Map<number, 'add' | 'change'>();
  let removed = 0;
  for (const line of lines ?? []) {
    if (line.kind === 'del') {
      removed++;
    } else if (line.kind === 'add') {
      marks.set(line.newNo!, removed > 0 ? 'change' : 'add');
      if (removed > 0) {
        removed--;
      }
    } else {
      removed = 0;
    }
  }
  return marks;
}

/** A file's text with line numbers, and git's added and changed lines marked in the margin. */
export function FileText({
  file,
  marks,
}: {
  file: ProjectFile;
  marks?: Map<number, 'add' | 'change'>;
}) {
  if (file.tooLarge) {
    return <p className="diff-note">{t('This file is too large to show.')}</p>;
  }
  if (file.binary || file.text === null) {
    return <p className="diff-note">{t('Binary file.')}</p>;
  }
  if (!file.text) {
    return <p className="diff-note">{t('Empty file.')}</p>;
  }
  const rows = file.text.split(/\r?\n/);
  if (rows.at(-1) === '') {
    rows.pop();
  }
  return (
    <div className="file-lines">
      {rows.map((row, index) => (
        <div
          key={index}
          className={`file-line${marks?.has(index + 1) ? ` is-${marks.get(index + 1)}` : ''}`}
          data-line={index + 1}
        >
          <span className="no">{index + 1}</span>
          <span className="text">{row || ' '}</span>
        </div>
      ))}
    </div>
  );
}
