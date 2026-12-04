/**
 * @fileoverview The single mount point for portals (menus, dialogs, toasts),
 * so overlays share one stacking context and one theme scope. ESLint requires
 * `createPortal(node, portalRoot())`.
 */

/** The id of the element portals mount into. */
export const PORTAL_ROOT_ID = 'portal-root';

/** The portal container, created at the end of <body> on first use. */
export function portalRoot(): HTMLElement {
  const existing = document.getElementById(PORTAL_ROOT_ID);
  if (existing) {
    return existing;
  }
  const root = document.createElement('div');
  root.id = PORTAL_ROOT_ID;
  document.body.append(root);
  return root;
}
