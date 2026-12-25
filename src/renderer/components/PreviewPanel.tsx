import {type ReactNode, useEffect, useMemo, useRef, useState} from 'react';
import {type ReaderFile, SLIDES_FAILED} from '../../shared/protocol.ts';
import {fileSize, relativeTime} from '../format.ts';
import {languageOf} from '../highlight.ts';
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
import {CodeScrollPane} from './ContentPane.tsx';
import type {MenuEntry} from './ContextMenu.tsx';
import {parseTable} from '../preview.ts';
import {downloadEntries} from './Diagram.tsx';
import {Markdown} from './Markdown.tsx';
import {FrameMention, SelectionMention} from './SelectionMention.tsx';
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

/** Files shown in a frame of their own, whose selected text the main process reads. */
const FRAMED: ReadonlySet<ReaderFile['kind']> = new Set([
  'html',
  'pdf',
  'slides',
]);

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
      className="preview-body relative"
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
              : t('Preparing a more exact view…')}
          </span>
        </div>
      )}
      <FileView path={path} file={file} source={source} />
      {!source && FRAMED.has(file.kind) && (
        <FrameMention key={file.url} session={path} id={file.id} />
      )}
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
    const isDiagram = file.kind === 'diagram';
    return (
      <CodeScrollPane
        key={file.path}
        text={file.text}
        language={isDiagram ? undefined : languageOf(file.name)}
        mention={isDiagram ? undefined : {session: path, rel: file.rel}}
      />
    );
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
        <TextScroll
          key={file.path}
          session={path}
          rel={file.rel}
          text={file.text ?? ''}
        >
          <article className="doc answer" data-wrap>
            <Markdown text={file.text ?? ''} diagrams />
          </article>
        </TextScroll>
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
        <TextScroll
          key={file.path}
          session={path}
          rel={file.rel}
          text={file.text ?? ''}
        >
          <TableView text={file.text ?? ''} tabs={/\.tsv$/i.test(file.name)} />
        </TextScroll>
      );
    case 'text':
      return (
        <CodeScrollPane
          key={file.path}
          text={file.text ?? ''}
          language={languageOf(file.name)}
          mention={{session: path, rel: file.rel}}
        />
      );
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

/** A file drawn from its text. Lines selected in it can be mentioned, as they can in its source. */
function TextScroll({
  session,
  rel,
  text,
  children,
}: {
  session: string;
  rel: string;
  text: string;
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  return (
    <>
      <div
        ref={body}
        className="preview-scroll selection:bg-accent/20 selection:text-ink"
        data-select-area
      >
        {children}
      </div>
      <SelectionMention body={body} session={session} rel={rel} source={text} />
    </>
  );
}

function SlidesView({file}: {file: ReaderFile}) {
  const slides = file.slides;
  const frame = useRef<HTMLIFrameElement>(null);
  // The address the viewer couldn't draw. The file gets another once it changes, and is tried again.
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (
        event.source === frame.current?.contentWindow &&
        event.data === SLIDES_FAILED
      ) {
        setFailed(file.url);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [file.url]);
  const url = file.url === failed ? undefined : file.url;
  if (!url && slides?.updating) {
    return (
      <div className="preview-empty">
        <span className="panel-empty-icon">
          <FileIcon size={18} />
        </span>
        <h3>{t('Rendering slide preview…')}</h3>
        <p>{t('You can keep editing the file meanwhile.')}</p>
      </div>
    );
  }
  if (!url) {
    return (
      <div className="preview-empty">
        <span className="panel-empty-icon">
          <FileIcon size={18} />
        </span>
        <h3>{t("Can't preview this presentation")}</h3>
        <p>
          {slides?.problem ??
            t('It may be damaged, or too large to show here.')}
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
  // A PDF opens in Chromium's viewer, which a sandboxed frame would block. Trivium's slide viewer runs scripts, but
  // on an opaque origin it cannot reach Trivium.
  return (
    <iframe
      key={url}
      ref={frame}
      className="preview-frame"
      src={url}
      title={file.name}
      sandbox={slides?.renderer === 'pdf' ? undefined : 'allow-scripts'}
    />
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

/** A short cell stays whole, so a number or date reads as one. A longer one wraps, though not to a sliver. */
function cellClass(text: string): string {
  return text.length > 10
    ? 'min-w-24 align-top wrap-anywhere'
    : 'align-top whitespace-nowrap';
}

function TableView({text, tabs}: {text: string; tabs: boolean}) {
  const {rows, lines, more} = useMemo(
    () => parseTable(text, tabs ? '\t' : ','),
    [text, tabs],
  );
  const [head = [], ...body] = rows;
  const columns = Math.max(0, ...rows.map(row => row.length));
  return (
    <>
      <table className="preview-table">
        <thead>
          <tr data-line={lines[0]?.[0]} data-line-end={lines[0]?.[1]}>
            {Array.from({length: columns}, (_, index) => (
              <th key={index} className={cellClass(head[index] ?? '')}>
                {head[index] ?? ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, r) => (
            <tr
              key={lines[r + 1]?.[0]}
              data-line={lines[r + 1]?.[0]}
              data-line-end={lines[r + 1]?.[1]}
            >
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
    </>
  );
}
