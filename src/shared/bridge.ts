/**
 * @fileoverview Types at the boundary between the preload bridge and the
 * renderer that would otherwise need the DOM library.
 *
 * `src/shared` compiles without DOM and Node types, so the bridge describes
 * the part of a DOM `File` it relies on structurally. A DOM `File` satisfies
 * it, so renderer callers pass dropped files unchanged.
 */

/** The part of a dropped DOM `File` the bridge relies on. */
export interface DroppedFile {
  readonly name: string;
  readonly size: number;
  readonly type: string;
  readonly lastModified: number;
}
