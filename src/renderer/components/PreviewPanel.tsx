import {type ReactNode, useDeferredValue, useMemo, useState} from 'react';
import type {ReaderFile} from '../../shared/protocol.ts';
import {fileSize, relativeTime} from '../format.ts';
import {
  CodeIcon,
  CopyIcon,
  ExpandIcon,
  ExternalIcon,
  EyeIcon,
  FileIcon,
  FolderIcon,
  ShieldIcon,
  UndoIcon,
} from '../icons.tsx';
import {IS_WINDOWS} from '../platform.ts';
import {
  attempt,
  pickPreview,
  reloadPreview,
  setPreviewScripts,
  setState,
  trivium,
} from '../store.ts';
import {CanvasView} from './CanvasView.tsx';
import type {MenuEntry} from './ContextMenu.tsx';
import {parseTable} from '../preview.ts';
import {downloadEntries} from './Diagram.tsx';
import {Markdown} from './Markdown.tsx';
import {ZoomView} from './ZoomView.tsx';
import {t} from '../i18n.tsx';

/** Pages, Markdown, drawn diagrams and canvases have a rendered view and their source to switch between. */
export function hasSource(file: ReaderFile): boolean {
  return (
    (file.kind === 'html' ||
      file.kind === 'markdown' ||
      file.kind === 'diagram' ||
      file.kind === 'canvas') &&
    file.text !== undefined
  );
}

/** What the "More" button offers for the file showing. */
export function previewMenu(
  path: string,
  file: ReaderFile | undefined,
): MenuEntry[] {
  const entries: MenuEntry[] = [];
  if (file?.kind === 'diagram') {
    const diagram = {
      src: file.url ?? '',
      name: file.name,
      code: file.text ?? '',
    };
    entries.push(
      ...downloadEntries(diagram),
      {
        label: t('Open large'),
        icon: <ExpandIcon size={14} />,
        onSelect: () => setState({diagram}),
      },
      {
        label: t('Copy source'),
        icon: <CopyIcon size={14} />,
        onSelect: () => void attempt(() => trivium.copyText(diagram.code)),
      },
      'separator',
    );
  } else if (file?.kind === 'web') {
    entries.push(
      {
        label: t('Open in browser'),
        icon: <ExternalIcon size={14} />,
        onSelect: () => void attempt(() => trivium.openExternal(file.path)),
      },
      {
        label: t('Copy address'),
        icon: <CopyIcon size={14} />,
        onSelect: () => void attempt(() => trivium.copyText(file.path)),
      },
      {
        label: t('Reload'),
        icon: <UndoIcon size={14} />,
        onSelect: () => void reloadPreview(file.id),
      },
      'separator',
    );
  } else if (file) {
    entries.push(
      {
        label: t('Open in VS Code'),
        icon: <CodeIcon size={14} />,
        onSelect: () => void attempt(() => trivium.openInEditor(file.path)),
      },
      {
        label: t('Open with default app'),
        icon: <ExternalIcon size={14} />,
        onSelect: () => void attempt(() => trivium.openFile(file.path)),
      },
      {
        label: t(IS_WINDOWS ? 'Show in File Explorer' : 'Show in Finder'),
        icon: <FolderIcon size={14} />,
        onSelect: () => void attempt(() => trivium.revealFile(file.path)),
      },
      {
        label: t('Copy path'),
        icon: <CopyIcon size={14} />,
        onSelect: () => void attempt(() => trivium.copyText(file.path)),
      },
      {
        label: t('Reload'),
        icon: <UndoIcon size={14} />,
        onSelect: () => void reloadPreview(file.id),
      },
    );
    if ((file.kind === 'html' || file.kind === 'canvas') && file.scripts) {
      entries.push({
        label: t('Turn scripts off'),
        icon: <ShieldIcon size={14} />,
        onSelect: () => void setPreviewScripts(file.id, false),
      });
    }
    entries.push('separator');
  }
  entries.push({
    label: t('Choose a file to preview'),
    icon: <FileIcon size={14} />,
    onSelect: () => void pickPreview(path),
  });
  return entries;
}

/** The Preview view's body: the file showing, edge to edge, or how to open one. */
export function PreviewBody({
  path,
  file,
  source,
}: {
  path: string;
  file: ReaderFile | undefined;
  source: boolean;
}) {
  if (!file) {
    return (
      <div className="preview-empty">
        <span className="panel-empty-icon">
          <EyeIcon size={18} />
        </span>
        <h3>{t('Preview a file')}</h3>
        <p>
          {t(
            'Click a file path in the conversation, or the eye on a changed file. HTML, Markdown, images, PDFs and text open here.',
          )}
        </p>
        <button
          type="button"
          className="btn"
          onClick={() => void pickPreview(path)}
        >
          {t('Choose a file')}
        </button>
      </div>
    );
  }
  return (
    <div
      className="preview-body"
      role="tabpanel"
      aria-label={file.rel}
      data-select-area
    >
      {(file.kind === 'html' || file.kind === 'canvas') &&
        !file.scripts &&
        !source && (
          <div className="preview-strip" role="status">
            <ShieldIcon size={14} />
            <span>{t('Scripts are off for this page.')}</span>
            <button
              type="button"
              className="btn"
              onClick={() => void setPreviewScripts(file.id, true)}
            >
              {t('Run scripts')}
            </button>
          </div>
        )}
      {file.kind === 'slides' && file.slides?.updating && file.url && (
        <div className="preview-strip" role="status">
          <FileIcon size={14} />
          <span>
            {file.slides.renderer === 'pdf'
              ? t('Updating slide preview…')
              : t('Rendering high-fidelity slide preview…')}
          </span>
        </div>
      )}
      <FileView path={path} file={file} source={source} />
      {file.truncated && (
        <p className="preview-note">
          {t(
            'Showing the start of this {size} file. Open it to read the rest.',
            {size: fileSize(file.size)},
          )}
        </p>
      )}
    </div>
  );
}

function FileView({
  path,
  file,
  source,
}: {
  path: string;
  file: ReaderFile;
  source: boolean;
}) {
  if (source && file.text !== undefined) {
    return <TextView text={file.text} />;
  }
  switch (file.kind) {
    case 'web':
      // A local service's page, on its own origin, so it can keep its storage and reach its own server.
      return (
        <iframe
          key={`${file.url}#${file.mtime}`}
          className="preview-frame"
          src={file.url}
          title={file.name}
          sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads"
        />
      );
    case 'html':
      // No allow-same-origin: the page gets an opaque origin and cannot reach Trivium. Links that open a
      // new window go to the browser.
      return (
        <iframe
          key={file.url}
          className="preview-frame"
          src={file.url}
          title={file.name}
          sandbox={`${file.scripts ? 'allow-scripts ' : ''}allow-popups allow-popups-to-escape-sandbox`}
        />
      );
    case 'pdf':
      // Chromium's PDF viewer is a plugin, which a sandboxed frame would block. It runs no page script.
      return (
        <iframe
          key={file.url}
          className="preview-frame"
          src={file.url}
          title={file.name}
        />
      );
    case 'slides':
      return <SlidesView file={file} />;
    case 'markdown':
      return (
        <div className="preview-scroll">
          <article className="doc answer" data-wrap>
            <Markdown text={file.text ?? ''} diagrams />
          </article>
        </div>
      );
    case 'image':
      return <ImageView file={file} />;
    case 'diagram':
      return (
        <ZoomView
          src={file.url ?? ''}
          alt={file.name}
          className="diagram is-panel"
          maxFit={1.5}
          pad={16}
          margin={20}
        />
      );
    case 'canvas':
      return <CanvasView path={path} file={file} />;
    case 'table':
      return (
        <TableView text={file.text ?? ''} tabs={/\.tsv$/i.test(file.name)} />
      );
    case 'text':
      return <TextView text={file.text ?? ''} />;
    default:
      return (
        <div className="preview-empty">
          <span className="panel-empty-icon">
            <FileIcon size={18} />
          </span>
          <h3>{t("Can't preview this file")}</h3>
          <p>
            {t('{size}, changed {when}.', {
              size: fileSize(file.size),
              when:
                Date.now() - file.mtime < 60_000
                  ? t('just now')
                  : t('{time} ago', {time: relativeTime(file.mtime)}),
            })}
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => void attempt(() => trivium.openFile(file.path))}
          >
            {t('Open with default app')}
          </button>
        </div>
      );
  }
}

function SlidesView({file}: {file: ReaderFile}) {
  const slides = file.slides;
  if (!file.url && slides?.updating) {
    return (
      <div className="preview-empty">
        <span className="panel-empty-icon">
          <FileIcon size={18} />
        </span>
        <h3>{t('Rendering slide preview…')}</h3>
        <p>
          {t(
            'Converting a temporary copy so the file stays unlocked for editing.',
          )}
        </p>
      </div>
    );
  }
  if (!file.url) {
    return (
      <div className="preview-empty">
        <span className="panel-empty-icon">
          <FileIcon size={18} />
        </span>
        <h3>{t("Can't preview this presentation")}</h3>
        <p>
          {slides?.problem ?? t('Open it with your default app to view it.')}
        </p>
        <button
          type="button"
          className="btn"
          onClick={() => void attempt(() => trivium.openFile(file.path))}
        >
          {t('Open with default app')}
        </button>
      </div>
    );
  }
  if (slides?.renderer === 'pdf') {
    const engineLabel =
      slides.engine === 'libreoffice'
        ? 'LibreOffice'
        : slides.engine === 'powerpoint'
          ? 'PowerPoint'
          : undefined;
    return (
      <>
        <iframe
          key={file.url}
          className="preview-frame"
          src={file.url}
          title={file.name}
        />
        <p className="preview-note">
          {engineLabel
            ? t(
                'High-fidelity preview ({engine}) · Original file stays unlocked for editing.',
                {engine: engineLabel},
              )
            : t(
                'High-fidelity preview · Original file stays unlocked for editing.',
              )}
        </p>
      </>
    );
  }
  const count = slides?.count ?? 0;
  const slideCount =
    count === 1 ? t('{n} slide', {n: count}) : t('{n} slides', {n: count});
  return (
    <>
      <iframe
        key={file.url}
        className="preview-frame"
        src={file.url}
        title={file.name}
        sandbox=""
      />
      <p className="preview-note">
        {slides?.updating
          ? t('{slides} · Quick preview while high-fidelity PDF renders', {
              slides: slideCount,
            })
          : t(
              '{slides} · Built-in preview (install LibreOffice for high-fidelity PDF)',
              {slides: slideCount},
            )}
      </p>
    </>
  );
}

function ImageView({file}: {file: ReaderFile}) {
  const [size, setSize] = useState<{url?: string; text: string}>();
  return (
    <>
      <div className="preview-image">
        <img
          key={file.url}
          src={file.url}
          alt={file.name}
          onLoad={event =>
            setSize({
              url: file.url,
              text: `${event.currentTarget.naturalWidth} × ${event.currentTarget.naturalHeight}`,
            })
          }
        />
      </div>
      <p className="preview-note">
        {size && size.url === file.url ? `${size.text} · ` : ''}
        {fileSize(file.size)}
      </p>
    </>
  );
}

/** How many lines of a text are added together. The first show at once, and the rest follow in the background. */
const LINES_TOGETHER = 500;

/** Text with line numbers. A long line wraps beside its number. */
function TextView({text}: {text: string}) {
  const lines = useMemo(() => {
    const all = text.split(/\r?\n/);
    return all.length > 1 && all.at(-1) === '' ? all.slice(0, -1) : all;
  }, [text]);
  const count = useDeferredValue(lines.length, LINES_TOGETHER);
  // Kept while the lines are the same, as a long log is many rows.
  const blocks = useMemo(() => {
    // Every number is as wide as the last, so the text starts at one edge.
    const digits = String(lines.length).length;
    const out: ReactNode[] = [];
    for (
      let from = 0;
      from < Math.min(count, lines.length);
      from += LINES_TOGETHER
    ) {
      out.push(
        <div key={from}>
          {lines.slice(from, from + LINES_TOGETHER).map((line, index) => {
            const no = from + index + 1;
            return (
              <pre
                key={no}
                className="preview-code flex wrap-anywhere whitespace-pre-wrap"
              >
                <span className="preview-gutter" aria-hidden="true">
                  {String(no).padStart(digits)}
                </span>
                {/* The line's own break keeps an empty line's height, and copies as one. */}
                <span className="min-w-0 flex-1">{`${line}\n`}</span>
              </pre>
            );
          })}
        </div>,
      );
    }
    return out;
  }, [lines, count]);
  return (
    <div className="preview-scroll">
      <div className="preview-text">{blocks}</div>
    </div>
  );
}

/** A short cell stays whole, so a number or date reads as one. A longer one wraps, though not to a sliver. */
function cellClass(text: string): string {
  return text.length > 10
    ? 'min-w-24 align-top wrap-anywhere'
    : 'align-top whitespace-nowrap';
}

function TableView({text, tabs}: {text: string; tabs: boolean}) {
  const {rows, more} = useMemo(
    () => parseTable(text, tabs ? '\t' : ','),
    [text, tabs],
  );
  const [head = [], ...body] = rows;
  const columns = Math.max(0, ...rows.map(row => row.length));
  return (
    <div className="preview-scroll">
      <table className="preview-table">
        <thead>
          <tr>
            {Array.from({length: columns}, (_, index) => (
              <th key={index} className={cellClass(head[index] ?? '')}>
                {head[index] ?? ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, r) => (
            <tr key={r}>
              {Array.from({length: columns}, (_, c) => (
                <td key={c} className={cellClass(row[c] ?? '')}>
                  {row[c] ?? ''}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="preview-note">
        {more
          ? t('Showing the first {n} rows', {n: body.length.toLocaleString()})
          : t(body.length === 1 ? '{n} row' : '{n} rows', {
              n: body.length.toLocaleString(),
            })}{' '}
        · {t(columns === 1 ? '{n} column' : '{n} columns', {n: columns})}
      </p>
    </div>
  );
}
