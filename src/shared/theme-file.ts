/**
 * @fileoverview The theme file, ~/.trivium/theme.json, and the presets beside
 * it. People and agents edit them as well as Trivium, so reading one says what
 * is wrong and on which line, and a JSON Schema says what each color is for.
 */

import {
  BASIC_COLORS,
  BUILT_IN_PRESETS,
  COLOR_CHECKS,
  COLOR_INFO,
  losesText,
  THEME_COLORS,
  type Theme,
  type ThemeColor,
  type ThemeColors,
  type ThemeMode,
} from './theme-colors.ts';

/** Why a theme file can't be used, on the line to fix where that is known. */
export type ThemeProblem = {readonly line?: number} & (
  | {readonly kind: 'json' | 'unreadable'}
  /** `name` is "light" or "black", or the basic color `mode` lacks. */
  | {readonly kind: 'missing'; readonly name: string; readonly mode?: ThemeMode}
  | {readonly kind: 'color'; readonly name: string; readonly value: string}
  | {readonly kind: 'unknown'; readonly name: string}
  | {readonly kind: 'lost'; readonly mode: ThemeMode}
);

/** A preset saved in the themes folder, by the name of its file. */
export interface SavedPreset {
  readonly name: string;
  readonly theme: Theme;
}

/** The theme in use and the presets saved, as the main process reads them. */
export interface ThemeState {
  /** The theme file's path. */
  readonly file: string;
  readonly theme: Theme;
  /** What is wrong with the theme file. `theme` is then the last one that worked. */
  readonly problem?: ThemeProblem;
  readonly saved: readonly SavedPreset[];
  /** Files in the themes folder that hold no theme Trivium can use. */
  readonly skipped: readonly string[];
}

export type ThemeReading =
  {readonly theme: Theme} | {readonly problem: ThemeProblem};

const HEX = /^#?([\da-f]{6})$/i;

/** The color as #RRGGBB, or undefined when it isn't six hex digits. */
export function parseHex(text: string): string | undefined {
  const digits = HEX.exec(text.trim())?.[1];
  return digits && `#${digits.toUpperCase()}`;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isColor = (name: string): name is ThemeColor =>
  Object.hasOwn(COLOR_INFO, name);

function checkMode(
  value: Record<string, unknown>,
  mode: ThemeMode,
): {colors: ThemeColors} | {problem: ThemeProblem} {
  const colors: Partial<Record<ThemeColor, string>> = {};
  for (const [name, given] of Object.entries(value)) {
    if (!isColor(name)) {
      return {problem: {kind: 'unknown', name}};
    }
    const color =
      typeof given === 'string' && given.startsWith('#')
        ? parseHex(given)
        : undefined;
    if (!color) {
      const shown = typeof given === 'string' ? given : JSON.stringify(given);
      return {
        problem: {kind: 'color', name, value: String(shown).slice(0, 40)},
      };
    }
    colors[name] = color;
  }
  const {main, text, background, frame} = colors;
  if (!main || !text || !background || !frame) {
    const name = BASIC_COLORS.find(key => !colors[key]) ?? 'main';
    return {problem: {kind: 'missing', name, mode}};
  }
  const complete = {...colors, main, text, background, frame};
  return losesText(complete)
    ? {problem: {kind: 'lost', mode}}
    : {colors: complete};
}

/** Checks a parsed theme. `lineOf` finds the line of a name, inside a mode when one is given. */
export function checkTheme(
  value: unknown,
  lineOf: (name: string, mode?: ThemeMode) => number | undefined = () =>
    undefined,
): ThemeReading {
  if (!isRecord(value)) {
    return {problem: {kind: 'json'}};
  }
  const read = (mode: ThemeMode) => {
    const given = value[mode];
    if (!isRecord(given)) {
      const problem: ThemeProblem = {kind: 'missing', name: mode};
      return {problem};
    }
    const result = checkMode(given, mode);
    if (!('problem' in result)) {
      return result;
    }
    const {problem} = result;
    const line =
      problem.kind === 'color' || problem.kind === 'unknown'
        ? lineOf(problem.name, mode)
        : lineOf(problem.kind === 'lost' ? 'text' : mode, mode);
    return {problem: {...problem, line}};
  };
  const light = read('light');
  if ('problem' in light) {
    return light;
  }
  const black = read('black');
  if ('problem' in black) {
    return black;
  }
  return {theme: {light: light.colors, black: black.colors}};
}

const lineAt = (text: string, index: number) =>
  text.slice(0, index).split('\n').length;

/** Where JSON.parse gave up: not every message says, so the first thing that is no JSON token counts too. */
function brokenLine(text: string, error: unknown): number {
  const tokens =
    /\s+|[{}[\],:]|"(?:[^"\\\n]|\\.)*"|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|true|false|null/iy;
  while (tokens.lastIndex < text.length) {
    const at = tokens.lastIndex;
    if (!tokens.test(text)) {
      return lineAt(text, at);
    }
  }
  const position = /position (\d+)/.exec(String(error))?.[1];
  return lineAt(text, position ? Number(position) : text.trimEnd().length);
}

/** Reads a theme file's text. A mistake anywhere refuses all of it, so a theme is never half applied. */
export function parseTheme(source: string): ThemeReading {
  // Some Windows editors and shells start a UTF-8 file with a byte order mark.
  const text = source.replace(/^\uFEFF/, '');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return {problem: {kind: 'json', line: brokenLine(text, error)}};
  }
  return checkTheme(value, (name, mode) => {
    const from = mode ? text.search(new RegExp(`"${mode}"\\s*:\\s*\\{`)) : 0;
    const at = text.indexOf(JSON.stringify(name), Math.max(0, from));
    return at < 0 ? undefined : lineAt(text, at);
  });
}

const ABOUT =
  'Colors for the Trivium app, for light and black. Edits show when you save. Set main, text, background and frame; Trivium works out any other color you leave out. theme.schema.json lists them all.';

/** The file's text, with the colors in a fixed order. `schema` is the way to the schema from the file. */
export function themeText(theme: Theme, schema: string): string {
  const colors = (mode: ThemeMode) =>
    Object.fromEntries(
      THEME_COLORS.flatMap(key => {
        const color = theme[mode][key];
        return color ? [[key, color.toLowerCase()]] : [];
      }),
    );
  return `${JSON.stringify(
    {
      $schema: schema,
      about: ABOUT,
      light: colors('light'),
      black: colors('black'),
    },
    null,
    2,
  )}\n`;
}

/** The JSON Schema beside the theme file: every color, what it paints and the contrast it needs. In English, for agents. */
export function themeSchemaText(): string {
  const properties = Object.fromEntries(
    THEME_COLORS.map(key => {
      const needs = (COLOR_CHECKS[key] ?? []).map(
        ({on, min}) => `${min}:1 with ${on}`,
      );
      return [
        key,
        {
          $ref: '#/$defs/color',
          description: `${COLOR_INFO[key].paints}.${needs.length ? ` Contrast to reach: ${needs.join(', ')}.` : ''}`,
        },
      ];
    }),
  );
  return `${JSON.stringify(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'Trivium theme',
      description:
        'The colors of the Trivium app. theme.json is the theme in use. A file of the same format in the themes folder beside it is a preset, named after the file. Trivium refuses a file with a mistake in it and keeps the colors it had.',
      type: 'object',
      required: ['light', 'black'],
      properties: {
        light: {$ref: '#/$defs/colors'},
        black: {$ref: '#/$defs/colors'},
      },
      $defs: {
        color: {type: 'string', pattern: '^#[0-9a-fA-F]{6}$'},
        colors: {
          type: 'object',
          additionalProperties: false,
          required: BASIC_COLORS,
          properties,
        },
      },
    },
    null,
    2,
  )}\n`;
}

const MAX_NAME = 40;
/** Names Windows keeps for devices, whatever the extension. */
const DEVICE = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;

export const samePresetName = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

/** Why a preset can't be saved under a name, which is also its file's name. */
export function presetNameProblem(
  name: string,
): 'empty' | 'built-in' | 'characters' | undefined {
  if (!name.trim()) {
    return 'empty';
  }
  if (BUILT_IN_PRESETS.some(preset => samePresetName(preset.name, name))) {
    return 'built-in';
  }
  const unsafe =
    name !== name.trim() ||
    name.length > MAX_NAME ||
    // Control characters are no part of a file name either.
    /[\\/:*?"<>|\p{Cc}]/u.test(name) ||
    /^\.|\.$/.test(name) ||
    DEVICE.test(name);
  return unsafe ? 'characters' : undefined;
}
