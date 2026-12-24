import {
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {CanvasLayout, ReaderFile} from '../../shared/protocol.ts';
import {FitIcon, MinusIcon, PlusIcon} from '../icons.tsx';
import {t} from '../i18n.tsx';
import {canvasBounds, type CanvasView as View, fitCanvas} from '../preview.ts';
import {openPreview, useStore} from '../store.ts';
import {styleVars} from '../ui/style-vars.ts';
import {answer} from './AskCard.tsx';

const MIN_SCALE = 0.02;
const MAX_SCALE = 4;
/** One press of a zoom button. */
const STEP = 1.25;
/** Room around the fitted canvas, in the frame's pixels, which also leaves the top boards' titles in view. */
const MARGIN = 40;
/** A press that moves less than this before it lets go is a click, not a drag. */
const CLICK_SLOP = 4;

const TOOL =
  'grid size-7 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-ink-2 hover:bg-tab hover:text-ink disabled:cursor-default disabled:opacity-45';

/**
 * A canvas.json in the Preview panel: its boards are pages in sandboxed frames, laid out as the file says, with
 * their titles and the canvas's notes over them at a size that stays readable. Dragging or scrolling moves it,
 * Ctrl or ⌘ with the wheel (or a pinch) zooms at the pointer, and a board's title opens that page on its own. While
 * the agent waits to hear which board to build, each has a button that picks it.
 */
export function CanvasView({path, file}: {path: string; file: ReaderFile}) {
  const question = useStore(s =>
    s.dialogs.find(
      dialog =>
        dialog.kind === 'design' &&
        dialog.sessionPath === path &&
        dialog.canvas === file.path,
    ),
  );
  if (!file.canvas) {
    return (
      <Message
        title={t("This canvas can't be drawn")}
        text={t('{problem} Show its source to fix it.', {
          problem: file.problem ?? '',
        })}
      />
    );
  }
  if (!file.canvas.boards.length && !file.canvas.notes.length) {
    return (
      <Message
        title={t('Nothing on this canvas yet')}
        text={t(
          'Its boards go under "boards" in the file, each an HTML page beside it.',
        )}
      />
    );
  }
  return (
    <Canvas
      path={path}
      canvas={file.canvas}
      scripts={file.scripts}
      onPick={question && (board => answer(question.id, {board}))}
    />
  );
}

function Message({title, text}: {title: string; text: string}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1 p-6 text-center">
      <h3 className="m-0 text-md font-medium text-ink">{title}</h3>
      <p className="m-0 max-w-sm text-sm text-ink-3">{text}</p>
    </div>
  );
}

function Canvas({
  path,
  canvas,
  scripts,
  onPick,
}: {
  path: string;
  canvas: CanvasLayout;
  scripts: boolean;
  /** Answers the agent's question with a board, by its file. */
  onPick?: (board: string) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>();
  // The view follows the fit, as the panel or the canvas changes size, until the user moves it.
  const fitted = useRef(true);
  const drag = useRef<
    {id: number; x: number; y: number; from: View; moved: boolean} | undefined
  >(undefined);
  const bounds = useMemo(() => canvasBounds(canvas), [canvas]);

  const showFit = useCallback(() => {
    const node = frame.current;
    if (!node?.clientWidth || !node.clientHeight) {
      return;
    }
    fitted.current = true;
    setView(
      fitCanvas(bounds, node.clientWidth, node.clientHeight, MARGIN, MIN_SCALE),
    );
  }, [bounds]);

  /** Zooms by `factor`, keeping the point under the pointer (or the frame's middle) where it is. */
  const zoomBy = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      const at = frame.current?.getBoundingClientRect();
      if (!at) {
        return;
      }
      const px = clientX === undefined ? at.width / 2 : clientX - at.left;
      const py = clientY === undefined ? at.height / 2 : clientY - at.top;
      fitted.current = false;
      setView(current => {
        if (!current) {
          return current;
        }
        const scale = Math.min(
          MAX_SCALE,
          Math.max(MIN_SCALE, current.scale * factor),
        );
        const k = scale / current.scale;
        return {
          scale,
          x: px - (px - current.x) * k,
          y: py - (py - current.y) * k,
        };
      });
    },
    [],
  );

  const moveBy = useCallback((dx: number, dy: number) => {
    fitted.current = false;
    setView(
      current => current && {...current, x: current.x + dx, y: current.y + dy},
    );
  }, []);

  useLayoutEffect(() => {
    const node = frame.current;
    if (!node) {
      return undefined;
    }
    if (fitted.current) {
      showFit();
    }
    const observer = new ResizeObserver(() => {
      if (fitted.current) {
        showFit();
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [showFit]);

  // React's wheel listener is passive, so it could not keep the panel from scrolling.
  useEffect(() => {
    const node = frame.current;
    if (!node) {
      return undefined;
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      // A touchpad pinch arrives as a wheel with Ctrl held.
      if (event.ctrlKey || event.metaKey) {
        const delta = Math.max(-25, Math.min(25, event.deltaY * unit));
        zoomBy(Math.exp(-delta * 0.01), event.clientX, event.clientY);
        return;
      }
      const sideways = event.shiftKey && !event.deltaX;
      moveBy(
        -(sideways ? event.deltaY : event.deltaX) * unit,
        -(sideways ? 0 : event.deltaY) * unit,
      );
    };
    node.addEventListener('wheel', onWheel, {passive: false});
    return () => node.removeEventListener('wheel', onWheel);
  }, [zoomBy, moveBy]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (
      event.button !== 0 ||
      !view ||
      (event.target instanceof Element && event.target.closest('button'))
    ) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      from: view,
      moved: false,
    };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) {
      return;
    }
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.moved && Math.hypot(dx, dy) < CLICK_SLOP) {
      return;
    }
    current.moved = true;
    fitted.current = false;
    setView({...current.from, x: current.from.x + dx, y: current.from.y + dy});
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === event.pointerId) {
      drag.current = undefined;
    }
  };

  return (
    <div
      ref={frame}
      role="region"
      aria-label={canvas.title ?? t('Design canvas')}
      className="relative min-h-0 flex-1 cursor-grab touch-none overflow-hidden bg-tray select-none active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {view && (
        <>
          <div
            className="absolute top-0 left-0 origin-top-left translate-x-(--x) translate-y-(--y) scale-(--zoom)"
            style={styleVars({
              '--x': `${view.x}px`,
              '--y': `${view.y}px`,
              '--zoom': view.scale,
            })}
          >
            {canvas.boards.map(board => (
              <div
                key={board.file}
                className="absolute top-(--y) left-(--x) h-(--h) w-(--w) overflow-hidden border border-line bg-surface"
                style={styleVars({
                  '--x': `${board.x}px`,
                  '--y': `${board.y}px`,
                  '--w': `${board.w}px`,
                  '--h': `${board.h}px`,
                })}
              >
                {!board.missing && (
                  // No allow-same-origin: the page gets an opaque origin and cannot reach Trivium. It takes no
                  // pointer, so dragging over it moves the canvas; its title opens it to use.
                  <iframe
                    key={board.url}
                    src={board.url}
                    title={board.title}
                    tabIndex={-1}
                    sandbox={scripts ? 'allow-scripts' : ''}
                    className="pointer-events-none block size-full border-0"
                  />
                )}
              </div>
            ))}
          </div>
          {canvas.notes.map(note => (
            <p
              key={`${note.x},${note.y},${note.text}`}
              className={
                note.heading
                  ? 'absolute top-(--y) left-(--x) m-0 max-w-(--w) -translate-y-full text-lg font-semibold text-ink'
                  : 'absolute top-(--y) left-(--x) m-0 max-w-(--w) text-sm whitespace-pre-line text-ink-2'
              }
              style={styleVars({
                '--x': `${view.x + note.x * view.scale}px`,
                '--y': `${view.y + note.y * view.scale}px`,
                '--w': `${Math.max(160, (note.maxW ?? 480) * view.scale)}px`,
              })}
            >
              {note.text}
            </p>
          ))}
          {canvas.boards.map(board => (
            <div
              key={board.file}
              className="absolute top-(--y) left-(--x) flex w-(--w) -translate-y-full items-end justify-between gap-2 pb-1 text-xs"
              style={styleVars({
                '--x': `${view.x + board.x * view.scale}px`,
                '--y': `${view.y + board.y * view.scale}px`,
                '--w': `${Math.max(48, board.w * view.scale)}px`,
              })}
            >
              <button
                type="button"
                title={t('Open {name} on its own', {name: board.file})}
                className="min-w-0 cursor-pointer truncate border-0 bg-transparent p-0 text-left text-ink-3 hover:text-ink"
                onClick={() => void openPreview(path, board.path)}
              >
                {board.missing
                  ? t('{title} (no file {file})', {
                      title: board.title,
                      file: board.file,
                    })
                  : board.title}
              </button>
              {onPick && !board.missing && (
                <button
                  type="button"
                  aria-label={t('Use {title}', {title: board.title})}
                  className="flex-none cursor-pointer rounded-md border-0 bg-accent px-2 py-0.5 font-medium whitespace-nowrap text-(--on-accent)"
                  onClick={() => onPick(board.file)}
                >
                  {t('Use this')}
                </button>
              )}
            </div>
          ))}
          <div
            role="toolbar"
            aria-label={t('Zoom')}
            className="absolute right-3 bottom-3 flex items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5"
          >
            <button
              type="button"
              className={TOOL}
              aria-label={t('Zoom out')}
              title={t('Zoom out')}
              disabled={view.scale <= MIN_SCALE}
              onClick={() => zoomBy(1 / STEP)}
            >
              <MinusIcon size={14} />
            </button>
            <button
              type="button"
              className="h-7 min-w-12 cursor-pointer rounded-md border-0 bg-transparent px-1 font-mono text-xs text-ink-2 hover:bg-tab hover:text-ink"
              title={t('Actual size')}
              onClick={() => zoomBy(1 / view.scale)}
            >
              {Math.round(view.scale * 100)}%
            </button>
            <button
              type="button"
              className={TOOL}
              aria-label={t('Zoom in')}
              title={t('Zoom in')}
              disabled={view.scale >= MAX_SCALE}
              onClick={() => zoomBy(STEP)}
            >
              <PlusIcon size={14} />
            </button>
            <button
              type="button"
              className={TOOL}
              aria-label={t('Fit to view')}
              title={t('Fit to view')}
              onClick={showFit}
            >
              <FitIcon size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
