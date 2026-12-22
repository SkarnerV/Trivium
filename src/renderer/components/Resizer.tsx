import type {KeyboardEvent, PointerEvent} from 'react';
import {setState, useStore} from '../store.ts';
import {SPLIT_PANE_MIN} from '../split.ts';
import {t} from '../i18n.tsx';
import {applyStyleVars} from '../ui/style-vars.ts';

const SIDEBAR_MIN = 200;
const SIDEBAR_MAX = 480;
const PANEL_MIN = 340;
/** The session pane keeps at least this much of the card when the panel grows. */
const PANE_MIN = 420;
/** A file beside its list in the panel is at least this wide, and leaves the list at least `LIST_MIN`. */
const FILE_MIN = 240;
const LIST_MIN = 160;
const STEP = 16;

type Target = 'sidebar' | 'panel' | 'split' | 'file';

const VARIABLES: Record<Target, string> = {
  sidebar: '--sidebar-width',
  panel: '--panel-width',
  split: '--split-width',
  file: '--file-width',
};
const variable = (target: Target) => VARIABLES[target];

/** Each handle's look and place; a file's sits on its left edge as the panel's does. */
const CLASSES: Record<Target, string> = {
  sidebar: 'resizer resizer-sidebar after:rounded-r-none',
  panel: 'resizer resizer-panel',
  split: 'resizer resizer-split',
  file: 'resizer resizer-panel',
};

/**
 * The sidebar and the left half of a split grow with the pointer moving right; the panel and a file beside its list,
 * each with the handle on its left edge, shrink.
 */
const growsRight = (target: Target) => target !== 'panel' && target !== 'file';

function limits(target: Target, box: HTMLElement): [number, number] {
  if (target === 'sidebar') {
    return [SIDEBAR_MIN, SIDEBAR_MAX];
  }
  if (target === 'file') {
    const room =
      box.parentElement?.getBoundingClientRect().width ?? window.innerWidth;
    return [FILE_MIN, Math.max(FILE_MIN, room - LIST_MIN)];
  }
  if (target === 'split') {
    const room =
      box.parentElement?.getBoundingClientRect().width ?? window.innerWidth;
    return [SPLIT_PANE_MIN, Math.max(SPLIT_PANE_MIN, room - SPLIT_PANE_MIN)];
  }
  const card =
    box.parentElement?.getBoundingClientRect().width ?? window.innerWidth;
  return [PANEL_MIN, Math.max(PANEL_MIN, card - PANE_MIN)];
}

function save(target: Target, width: number | undefined): void {
  setState(
    target === 'sidebar'
      ? {sidebarWidth: width}
      : target === 'panel'
        ? {panelWidth: width}
        : target === 'file'
          ? {fileWidth: width}
          : {splitWidth: width},
  );
}

/**
 * The drag handle on the sidebar's right edge, the right panel's left edge, between the halves of a split or between a
 * list in the panel and the file picked from it. While dragging it sets a CSS variable, so the layout follows the
 * pointer without re-rendering; the width is saved on release. Double-click restores the default width; arrow keys
 * nudge it.
 */
export function Resizer({target}: {target: Target}) {
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    const handle = event.currentTarget;
    const box = handle.parentElement!;
    const shell = handle.closest<HTMLElement>('.shell')!;
    const [min, max] = limits(target, box);
    const startX = event.clientX;
    const startWidth = box.getBoundingClientRect().width;
    let width = startWidth;
    handle.setPointerCapture(event.pointerId);
    document.body.classList.add('resizing');
    const move = (moved: globalThis.PointerEvent) => {
      const delta = moved.clientX - startX;
      width = Math.min(
        max,
        Math.max(
          min,
          growsRight(target) ? startWidth + delta : startWidth - delta,
        ),
      );
      // A file's width goes on its own pane, which sets it itself; the rest go on the shell.
      if (target === 'file') {
        applyStyleVars(box, {'--file-width': `${width}px`});
        return;
      }
      shell.style.setProperty(variable(target), `${width}px`);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      document.body.classList.remove('resizing');
      if (width !== startWidth) {
        save(target, Math.round(width));
      }
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  const reset = (event: {currentTarget: HTMLDivElement}) => {
    // The file's pane sets its own default width again from the store.
    if (target !== 'file') {
      event.currentTarget
        .closest<HTMLElement>('.shell')
        ?.style.removeProperty(variable(target));
    }
    save(target, undefined);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    event.preventDefault();
    const box = event.currentTarget.parentElement!;
    const [min, max] = limits(target, box);
    const grow =
      (event.key === 'ArrowRight') === growsRight(target) ? STEP : -STEP;
    save(
      target,
      Math.min(
        max,
        Math.max(min, Math.round(box.getBoundingClientRect().width + grow)),
      ),
    );
  };

  const width = useStore(s =>
    target === 'sidebar'
      ? s.sidebarWidth
      : target === 'panel'
        ? s.panelWidth
        : target === 'file'
          ? s.fileWidth
          : s.splitWidth,
  );
  return (
    <div
      className={CLASSES[target]}
      role="separator"
      aria-orientation="vertical"
      aria-label={t(
        target === 'sidebar'
          ? 'Resize sidebar'
          : target === 'panel'
            ? 'Resize panel'
            : target === 'file'
              ? 'Resize file view'
              : 'Resize split view',
      )}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onDoubleClick={reset}
      onKeyDown={onKeyDown}
    />
  );
}
