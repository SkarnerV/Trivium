/** A dialog that takes over the page. */
export const MODAL = '[aria-modal="true"], dialog[open]';

/** What Tab stops at. */
const CONTROLS =
  'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';

/**
 * Where Tab, or Shift+Tab when `back`, goes from `active` among a dialog's `controls` when it would otherwise leave the
 * dialog: round from the last to the first, or into the dialog from the page behind it. Undefined when the browser's own
 * next stop is inside.
 */
export function wrappedFocus<T>(
  controls: T[],
  active: T | undefined,
  back: boolean,
): T | undefined {
  const first = controls.at(0);
  const last = controls.at(-1);
  if (active === undefined || !controls.includes(active)) {
    return back ? last : first;
  }
  if (back) {
    return active === first ? last : undefined;
  }
  return active === last ? first : undefined;
}

/** Keeps Tab in the dialog on top of the page. Returns what undoes it. */
export function installModalFocus(): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Tab' || event.defaultPrevented) {
      return;
    }
    // A <dialog> opened as modal keeps focus itself.
    const dialog = document.querySelector('dialog[open]')
      ? undefined
      : [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].at(
          -1,
        );
    if (!dialog) {
      return;
    }
    const controls = [...dialog.querySelectorAll<HTMLElement>(CONTROLS)].filter(
      control =>
        control.tabIndex >= 0 &&
        !control.matches(':disabled') &&
        control.checkVisibility(),
    );
    const active = controls.find(control => control === document.activeElement);
    // From something in the dialog that Tab doesn't stop at, such as an open list, the browser knows the way on.
    if (!active && dialog.contains(document.activeElement)) {
      return;
    }
    const next = wrappedFocus(controls, active, event.shiftKey);
    if (next || !controls.length) {
      event.preventDefault();
      next?.focus();
    }
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
