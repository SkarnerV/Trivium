/**
 * @fileoverview The colors a theme sets, and how Trivium works out the ones it
 * leaves out. A theme has a set of colors for Light and one for Black. Each
 * must give the four basic colors; every other color follows them until it is
 * set too. Colors are #RRGGBB, uppercase as the design tokens are.
 */

import {
  DARK_GLOBAL_TOKENS,
  DARK_THEME_TOKENS,
  GLOBAL_TOKENS,
  THEME_TOKENS,
} from './design-tokens.generated.ts';

/** A theme's two sets of colors, by the names the Theme setting has for them. */
export type ThemeMode = 'light' | 'black';

export const BASIC_COLORS = ['main', 'text', 'background', 'frame'] as const;

export type BasicColor = (typeof BASIC_COLORS)[number];

/** The colors that follow the basic four, as the Theme page groups them. */
export const COLOR_GROUPS = [
  {
    label: 'Text',
    colors: [
      'link',
      'buttonText',
      'textSecondary',
      'textMuted',
      'textFaint',
      'frameText',
      'frameTextMuted',
    ],
  },
  {
    label: 'Surfaces and lines',
    colors: [
      'selection',
      'panel',
      'hover',
      'border',
      'outline',
      'divider',
      'track',
      'marker',
      'overlay',
    ],
  },
  {
    label: 'Changes and warnings',
    colors: [
      'added',
      'addedBackground',
      'removed',
      'removedBackground',
      'warning',
      'warningBackground',
    ],
  },
  {
    label: 'Code',
    colors: [
      'codeKeyword',
      'codeString',
      'codeConstant',
      'codeComment',
      'codeTitle',
      'codeTag',
    ],
  },
] as const;

export type ThemeColor =
  BasicColor | (typeof COLOR_GROUPS)[number]['colors'][number];

/** Every color a theme can set, basic ones first. */
export const THEME_COLORS: readonly ThemeColor[] = [
  ...BASIC_COLORS,
  ...COLOR_GROUPS.flatMap(group => [...group.colors]),
];

/** What one mode of a theme sets. */
export type ThemeColors = Readonly<
  Record<BasicColor, string> & Partial<Record<ThemeColor, string>>
>;

/** Every color of one mode, those the theme leaves out included. */
export type ResolvedColors = Readonly<Record<ThemeColor, string>>;

export type Theme = Readonly<Record<ThemeMode, ThemeColors>>;

/** Each color's name and what it paints, translated where they show. */
export const COLOR_INFO: Readonly<
  Record<ThemeColor, {label: string; paints: string}>
> = {
  main: {label: 'Main color', paints: 'Buttons, links and switches'},
  text: {label: 'Text', paints: 'Everything you read'},
  background: {
    label: 'Page background',
    paints: 'Behind the conversation and settings',
  },
  frame: {label: 'Window frame', paints: 'The title bar and sidebar'},
  link: {label: 'Links', paints: 'Links and selected rows'},
  buttonText: {label: 'Button labels', paints: 'Text on the main color'},
  textSecondary: {label: 'Secondary text', paints: 'File names and details'},
  textMuted: {label: 'Muted text', paints: 'Hints and descriptions'},
  textFaint: {label: 'Faint text', paints: 'Placeholders'},
  frameText: {label: 'Sidebar text', paints: 'Session names in the sidebar'},
  frameTextMuted: {
    label: 'Sidebar labels',
    paints: 'Group names and icons in the sidebar',
  },
  selection: {
    label: 'Selection',
    paints: 'Your messages, selected rows and inline code',
  },
  panel: {label: 'Side panel', paints: 'Panels and trays'},
  hover: {label: 'Hover', paints: 'Rows and tabs under the pointer'},
  border: {label: 'Borders', paints: 'Boxes and inputs'},
  outline: {label: 'Card outline', paints: 'The line around the conversation'},
  divider: {label: 'Dividers', paints: 'Lines between rows'},
  track: {
    label: 'Progress track',
    paints: 'The unfilled part of progress rings',
  },
  marker: {label: 'Marker', paints: 'Status dots'},
  overlay: {label: 'Behind dialogs', paints: 'The shade under an open dialog'},
  added: {label: 'Added lines', paints: 'Added lines and success'},
  addedBackground: {label: 'Added background', paints: 'Behind added lines'},
  removed: {label: 'Removed lines', paints: 'Removed lines and errors'},
  removedBackground: {
    label: 'Removed background',
    paints: 'Behind removed lines',
  },
  warning: {label: 'Warning', paints: 'Warnings'},
  warningBackground: {label: 'Warning background', paints: 'Behind warnings'},
  codeKeyword: {label: 'Keywords', paints: 'const, return and import in code'},
  codeString: {label: 'Strings', paints: 'Text in quotes in code'},
  codeConstant: {
    label: 'Constants',
    paints: 'Numbers, true and false in code',
  },
  codeComment: {label: 'Comments', paints: 'Comments in code'},
  codeTitle: {label: 'Names', paints: 'Functions and classes in code'},
  codeTag: {label: 'Tags', paints: 'HTML and XML tags in code'},
};

/** WCAG 2.2 AA: ordinary text, and what only has to be seen. */
const TEXT = 4.5;
const SEEN = 3;

interface Check {
  /** The color this one shows with. */
  readonly on: ThemeColor;
  readonly min: number;
}

const onAll = (min: number, ...colors: ThemeColor[]): Check[] =>
  colors.map(on => ({on, min}));

/** What each color has to stand out from. Lines, tracks and markers have nothing to pass. */
export const COLOR_CHECKS: Readonly<
  Partial<Record<ThemeColor, readonly Check[]>>
> = {
  main: onAll(SEEN, 'background'),
  text: onAll(TEXT, 'background', 'frame', 'selection'),
  background: onAll(TEXT, 'text'),
  frame: onAll(TEXT, 'text'),
  link: onAll(TEXT, 'background', 'selection'),
  buttonText: onAll(TEXT, 'main'),
  textSecondary: onAll(TEXT, 'background'),
  textMuted: onAll(TEXT, 'background'),
  textFaint: onAll(TEXT, 'background'),
  frameText: onAll(TEXT, 'frame', 'hover'),
  frameTextMuted: onAll(TEXT, 'frame'),
  selection: onAll(TEXT, 'text'),
  panel: onAll(TEXT, 'text'),
  hover: onAll(TEXT, 'frameText'),
  added: onAll(TEXT, 'background', 'addedBackground'),
  addedBackground: onAll(TEXT, 'added'),
  removed: onAll(TEXT, 'background', 'removedBackground'),
  removedBackground: onAll(TEXT, 'removed'),
  warning: onAll(TEXT, 'background', 'warningBackground'),
  warningBackground: onAll(TEXT, 'warning'),
  codeKeyword: onAll(TEXT, 'background'),
  codeString: onAll(TEXT, 'background'),
  codeConstant: onAll(TEXT, 'background'),
  codeComment: onAll(TEXT, 'background'),
  codeTitle: onAll(TEXT, 'background'),
  codeTag: onAll(TEXT, 'background'),
};

const WHITE = '#FFFFFF';
const BLACK = '#000000';

/* Color math, in OKLCH: lightness 0..1, chroma, and hue in degrees. */

export interface Lch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
}

const linear = (value: number) =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const gamma = (value: number) =>
  value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;

function linearRgb(hex: string): [number, number, number] {
  const channel = (at: number) =>
    linear(parseInt(hex.slice(at, at + 2), 16) / 255);
  return [channel(1), channel(3), channel(5)];
}

function luminance(hex: string): number {
  const [r, g, b] = linearRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast, 1 to 21. */
export function contrast(a: string, b: string): number {
  const one = luminance(a);
  const two = luminance(b);
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}

export function toLch(hex: string): Lch {
  const [r, g, b] = linearRgb(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(x, y),
    h: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
  };
}

/** The color, with as much of its chroma as a screen can show. */
export function fromLch({l: light, c, h}: Lch): string {
  const angle = (h * Math.PI) / 180;
  for (let chroma = c; ; chroma = Math.max(0, chroma - 0.004)) {
    const x = chroma * Math.cos(angle);
    const y = chroma * Math.sin(angle);
    const l = (light + 0.3963377774 * x + 0.2158037573 * y) ** 3;
    const m = (light - 0.1055613458 * x - 0.0638541728 * y) ** 3;
    const s = (light - 0.0894841775 * x - 1.291485548 * y) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (chroma === 0 || rgb.every(v => v >= -0.0005 && v <= 1.0005)) {
      return `#${rgb
        .map(v =>
          Math.round(gamma(Math.min(1, Math.max(0, v))) * 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
        .toUpperCase()}`;
    }
  }
}

/** `from`, moved `amount` (0..1) of the way to `to`. */
function mix(from: string, to: string, amount: number): string {
  const lab = (hex: string) => {
    const {l, c, h} = toLch(hex);
    const angle = (h * Math.PI) / 180;
    return {l, x: c * Math.cos(angle), y: c * Math.sin(angle)};
  };
  const a = lab(from);
  const b = lab(to);
  const x = a.x + (b.x - a.x) * amount;
  const y = a.y + (b.y - a.y) * amount;
  return fromLch({
    l: a.l + (b.l - a.l) * amount,
    c: Math.hypot(x, y),
    h: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
  });
}

/** Like mix(), but at least as light as `floor` when it goes lighter: a small step from near black can't be seen. */
function lift(from: string, to: string, amount: number, floor: number): string {
  const start = toLch(from).l;
  const end = toLch(to).l;
  const reached = start + (end - start) * amount;
  return end > start && reached < floor
    ? mix(from, to, Math.min(1, (floor - start) / (end - start)))
    : mix(from, to, amount);
}

/** The color, made lighter or darker only as far as it takes to stand out from every one of `on`. */
export function readable(
  color: string,
  on: readonly string[],
  min: number,
): string {
  const passes = (hex: string) =>
    on.every(other => contrast(hex, other) >= min);
  if (passes(color)) {
    return color;
  }
  const {l, c, h} = toLch(color);
  const around = on.reduce((sum, hex) => sum + luminance(hex), 0) / on.length;
  // Where black and white stand out equally.
  const lighter = around < 0.18;
  for (let step = 1; step <= 100; step++) {
    const next = l + (lighter ? step : -step) / 100;
    if (next < 0 || next > 1) {
      break;
    }
    const hex = fromLch({l: next, c, h});
    if (passes(hex)) {
      return hex;
    }
  }
  return lighter ? WHITE : BLACK;
}

/* Themes */

function shipped(
  code: (typeof THEME_TOKENS)['code'],
  global: Readonly<Record<keyof typeof GLOBAL_TOKENS, string>>,
): ResolvedColors {
  return {
    main: code.accent,
    text: global.ink,
    background: global.surface,
    frame: code.chrome,
    link: code.accentText,
    buttonText: global.surface,
    textSecondary: global.ink2,
    textMuted: global.ink3,
    textFaint: global.ink4,
    frameText: code.secondary,
    frameTextMuted: code.muted,
    selection: code.soft,
    panel: code.tray,
    hover: code.tab,
    border: code.border,
    outline: code.edge,
    divider: code.line,
    track: code.ringTrack,
    marker: code.dot,
    overlay: global.scrim,
    added: global.add,
    addedBackground: global.addBg,
    removed: global.del,
    removedBackground: global.delBg,
    warning: global.warn,
    warningBackground: global.warnBg,
    codeKeyword: global.syntaxKeyword,
    codeString: global.syntaxString,
    codeConstant: global.syntaxConstant,
    codeComment: global.syntaxComment,
    codeTitle: global.syntaxTitle,
    codeTag: global.syntaxTag,
  };
}

/** Trivium's own colors, from the design tokens. */
const SHIPPED: Readonly<Record<ThemeMode, ResolvedColors>> = {
  light: shipped(THEME_TOKENS.code, GLOBAL_TOKENS),
  black: shipped(DARK_THEME_TOKENS.code, DARK_GLOBAL_TOKENS),
};

/**
 * Every color of one mode. What the theme leaves out keeps Trivium's own color while the basic colors it follows are
 * Trivium's too, and is worked out from them once they change.
 */
export function resolveColors(
  mode: ThemeMode,
  set: ThemeColors,
): ResolvedColors {
  const own = SHIPPED[mode];
  const dark = mode === 'black';
  const {main, text, background, frame} = set;
  const kept = (...basics: BasicColor[]) =>
    basics.every(key => set[key] === own[key]);
  const follow = (key: ThemeColor, keep: boolean, work: () => string) =>
    set[key] ?? (keep ? own[key] : work());

  const selection = follow('selection', kept('main', 'background'), () =>
    lift(background, main, dark ? 0.17 : 0.09, 0.26),
  );
  const panel = follow('panel', kept('frame', 'background'), () =>
    mix(background, frame, 0.45),
  );
  const hover = follow('hover', kept('frame', 'text'), () =>
    lift(frame, text, dark ? 0.09 : 0.055, 0.22),
  );
  const [addedBackground, removedBackground, warningBackground] = (
    ['added', 'removed', 'warning'] as const
  ).map(key =>
    follow(`${key}Background`, kept('background'), () =>
      mix(background, own[key], dark ? 0.16 : 0.09),
    ),
  );
  const status = (key: 'added' | 'removed' | 'warning', behind: string) =>
    follow(key, kept('background') && behind === own[`${key}Background`], () =>
      readable(own[key], [background, behind], 4.6),
    );
  const code = (key: ThemeColor) =>
    follow(key, kept('background'), () =>
      readable(own[key], [background, addedBackground, removedBackground], 4.6),
    );
  return {
    main,
    text,
    background,
    frame,
    selection,
    panel,
    hover,
    link: follow(
      'link',
      kept('main', 'background') && selection === own.selection,
      () => readable(main, [background, selection], 5),
    ),
    buttonText: follow('buttonText', kept('main', 'background'), () =>
      contrast(background, main) >= TEXT
        ? background
        : contrast(WHITE, main) > contrast(BLACK, main)
          ? WHITE
          : BLACK,
    ),
    textSecondary: follow(
      'textSecondary',
      kept('text', 'background', 'frame'),
      () => readable(mix(text, background, 0.18), [background, hover], 6),
    ),
    textMuted: follow(
      'textMuted',
      kept('main', 'text', 'background', 'frame'),
      () =>
        readable(
          mix(text, background, 0.32),
          [background, selection, panel],
          4.8,
        ),
    ),
    textFaint: follow('textFaint', kept('text', 'background'), () =>
      readable(mix(text, background, 0.4), [background], 4.6),
    ),
    frameText: follow('frameText', kept('frame', 'text', 'background'), () =>
      readable(mix(text, frame, 0.12), [frame, hover, background], 6),
    ),
    frameTextMuted: follow(
      'frameTextMuted',
      kept('frame', 'text', 'background'),
      () =>
        readable(
          mix(text, frame, 0.33),
          [frame, hover, background, panel],
          4.7,
        ),
    ),
    border: follow('border', kept('frame', 'text'), () =>
      lift(frame, text, dark ? 0.42 : 0.1, 0.4),
    ),
    outline: follow('outline', kept('frame', 'text'), () =>
      lift(frame, text, dark ? 0.13 : 0.07, 0.27),
    ),
    divider: follow('divider', kept('text', 'background'), () =>
      lift(background, text, dark ? 0.07 : 0.08, 0.24),
    ),
    track: follow('track', kept('frame', 'text'), () =>
      lift(frame, text, dark ? 0.16 : 0.05, 0.3),
    ),
    marker: follow('marker', kept('main', 'background'), () =>
      mix(main, background, 0.2),
    ),
    overlay: set.overlay ?? own.overlay,
    added: status('added', addedBackground),
    addedBackground,
    removed: status('removed', removedBackground),
    removedBackground,
    warning: status('warning', warningBackground),
    warningBackground,
    codeKeyword: code('codeKeyword'),
    codeString: code('codeString'),
    codeConstant: code('codeConstant'),
    codeComment: code('codeComment'),
    codeTitle: code('codeTitle'),
    codeTag: code('codeTag'),
  };
}

export interface CheckResult {
  readonly on: ThemeColor;
  readonly min: number;
  readonly ratio: number;
}

/** The check a color comes closest to failing, or fails by the most. */
export function weakestCheck(
  key: ThemeColor,
  colors: ResolvedColors,
): CheckResult | undefined {
  let weakest: CheckResult | undefined;
  for (const {on, min} of COLOR_CHECKS[key] ?? []) {
    const ratio = contrast(colors[key], colors[on]);
    if (!weakest || ratio / min < weakest.ratio / weakest.min) {
      weakest = {on, min, ratio};
    }
  }
  return weakest;
}

/** Below this, text can't be told from what is behind it, and neither can the page that would put it right. */
const LOST = 2;

/** Whether the text would disappear into the background or the window frame. */
export function losesText(colors: ThemeColors): boolean {
  return (
    contrast(colors.text, colors.background) < LOST ||
    contrast(colors.text, colors.frame) < LOST
  );
}

const basics = (
  main: string,
  text: string,
  background: string,
  frame: string,
): ThemeColors => ({main, text, background, frame});

const own = ({main, text, background, frame}: ResolvedColors): ThemeColors =>
  basics(main, text, background, frame);

export const DEFAULT_THEME: Theme = {
  light: own(SHIPPED.light),
  black: own(SHIPPED.black),
};

export interface ThemePreset {
  readonly name: string;
  readonly theme: Theme;
}

/** The presets Trivium ships. Their names are not translated: saved presets sit beside them. */
export const BUILT_IN_PRESETS: readonly ThemePreset[] = [
  {name: 'Trivium', theme: DEFAULT_THEME},
  {
    name: 'Paper',
    theme: {
      light: basics('#A3491F', '#3B2A1D', '#FFFAF0', '#F1E7D6'),
      black: basics('#E8A06B', '#F0E4D3', '#1F1A15', '#15110D'),
    },
  },
  {
    name: 'Forest',
    theme: {
      light: basics('#15803D', '#14231A', '#FBFEFB', '#E3EEE5'),
      black: basics('#5FD08A', '#E3EFE6', '#101A14', '#0A110D'),
    },
  },
  {
    name: 'Rose',
    theme: {
      light: basics('#BE185D', '#2A1520', '#FFFDFE', '#FAE9F0'),
      black: basics('#FF8FB8', '#F5E4EC', '#1D1318', '#130C10'),
    },
  },
  {
    name: 'Graphite',
    theme: {
      light: basics('#334155', '#1F2937', '#FFFFFF', '#ECECEE'),
      black: basics('#CBD5E1', '#E5E7EB', '#1A1A1C', '#101011'),
    },
  },
  {
    name: 'Contrast',
    theme: {
      light: basics('#0033CC', '#000000', '#FFFFFF', '#E4E4E4'),
      black: basics('#FFD60A', '#FFFFFF', '#000000', '#1F1F1F'),
    },
  },
];

/** Whether two themes set the same colors to the same values. */
export function sameTheme(a: Theme, b: Theme): boolean {
  return (['light', 'black'] as const).every(mode =>
    THEME_COLORS.every(key => a[mode][key] === b[mode][key]),
  );
}
