/**
 * @fileoverview The one sanctioned way to put a runtime value into styles:
 * set a registered CSS custom property and read it from a Tailwind class such
 * as `w-(--progress)`. The registry is style-vars.json; ESLint rejects
 * `style=` props and `(--name)` classes that bypass it.
 */

import type {CSSProperties} from 'react';
import registry from './style-vars.json' with {type: 'json'};

/** A registered runtime CSS variable. */
export type StyleVar = Extract<keyof typeof registry.vars, `--${string}`>;

/** Values for some registered variables. */
export type StyleVarValues = Readonly<
  Partial<Record<StyleVar, string | number>>
>;

/** Every registered variable, in registry order. */
export const STYLE_VARS: readonly StyleVar[] = Object.keys(
  registry.vars,
).filter((name): name is StyleVar => name.startsWith('--'));

const REGISTERED: ReadonlySet<string> = new Set(STYLE_VARS);

function entries(values: StyleVarValues): Array<[StyleVar, string]> {
  const out: Array<[StyleVar, string]> = [];
  for (const name of STYLE_VARS) {
    const value = values[name];
    if (value !== undefined) {
      out.push([name, String(value)]);
    }
  }
  for (const name of Object.keys(values)) {
    if (!REGISTERED.has(name)) {
      throw new Error(`${name} is not registered in style-vars.json`);
    }
  }
  return out;
}

/** A React `style` value that sets registered variables only. */
export function styleVars(values: StyleVarValues): CSSProperties {
  const style: Record<`--${string}`, string> = {};
  for (const [name, value] of entries(values)) {
    style[name] = value;
  }
  return style;
}

/** Sets registered variables on an element outside React. */
export function applyStyleVars(
  element: HTMLElement,
  values: StyleVarValues,
): void {
  for (const [name, value] of entries(values)) {
    element.style.setProperty(name, value);
  }
}
