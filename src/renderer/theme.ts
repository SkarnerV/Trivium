/**
 * @fileoverview The app's colour themes. Values come from the W3C DTCG tokens
 * in design/tokens through the generated design-tokens table; this module
 * keeps the shape the renderer has always used.
 */

import {
  ACCENT_RING_ALPHA,
  DARK_GLOBAL_TOKENS,
  DARK_MEMORY_ACCENTS,
  DARK_SECTION_ACCENTS,
  DARK_THEME_TOKENS,
  GLOBAL_TOKENS,
  MEMORY_ACCENTS,
  SECTION_ACCENTS,
  THEME_TOKENS,
} from '../shared/design-tokens.generated.ts';
import type {
  AccentTokens,
  ThemeTokens,
} from '../shared/design-tokens.generated.ts';
import type {AppId, ThemeSetting} from '../shared/protocol.ts';
import {
  DEFAULT_THEME,
  readable,
  resolveColors,
  sameTheme,
  type Theme,
} from '../shared/theme-colors.ts';

/** The colors in use: light, or the Black theme's dark ones. */
export type ColorScheme = 'light' | 'dark';

export interface AppTheme {
  name: string;
  /** Window chrome around the white card. */
  chrome: string;
  /** Switcher track, rail button and progress track. */
  tab: string;
  border: string;
  muted: string;
  secondary: string;
  accent: string;
  /** Text on light accent backgrounds. */
  accentText: string;
  /** Light accent fill: user bubbles, selected rows, inline code. */
  soft: string;
  /** Hairline around the card and the composer. */
  edge: string;
  /** Separators inside the card. */
  line: string;
  /** Tray and side panel background. */
  tray: string;
  ringTrack: string;
  dot: string;
}

/** An accent that replaces the neutral theme's own. */
export interface AccentColors {
  accent: string;
  accentText: string;
}

function toAppTheme(tokens: ThemeTokens): AppTheme {
  return {
    name: tokens.label,
    chrome: tokens.chrome,
    tab: tokens.tab,
    border: tokens.border,
    muted: tokens.muted,
    secondary: tokens.secondary,
    accent: tokens.accent,
    accentText: tokens.accentText,
    soft: tokens.soft,
    edge: tokens.edge,
    line: tokens.line,
    tray: tokens.tray,
    ringTrack: tokens.ringTrack,
    dot: tokens.dot,
  };
}

function toAccent(tokens: AccentTokens): AccentColors {
  return {accent: tokens.accent, accentText: tokens.accentText};
}

export const THEMES: Record<AppId, AppTheme> = {
  code: toAppTheme(THEME_TOKENS.code),
};

/** For pages that are not about one mode. */
export const NEUTRAL: AppTheme = toAppTheme(THEME_TOKENS.neutral);

/**
 * Each Settings page that isn't about one mode has its own color, on the
 * neutral theme.
 */
export const SECTION_COLORS: Record<string, AccentColors> = {
  general: toAccent(SECTION_ACCENTS.general),
  models: toAccent(SECTION_ACCENTS.models),
  connectors: toAccent(SECTION_ACCENTS.connectors),
  proxy: toAccent(SECTION_ACCENTS.proxy),
  usage: toAccent(SECTION_ACCENTS.usage),
  shortcuts: toAccent(SECTION_ACCENTS.shortcuts),
  about: toAccent(SECTION_ACCENTS.about),
};

/** Each Memory page has its own color too. */
export const MEMORY_COLORS: Record<
  'global' | 'project' | 'daily' | 'deleted',
  AccentColors
> = {
  global: toAccent(MEMORY_ACCENTS.global),
  project: toAccent(MEMORY_ACCENTS.project),
  daily: toAccent(MEMORY_ACCENTS.daily),
  deleted: toAccent(MEMORY_ACCENTS.deleted),
};

/** Every palette above, for one color scheme. */
export interface Palette {
  themes: Record<AppId, AppTheme>;
  neutral: AppTheme;
  sections: Record<string, AccentColors>;
  memory: Record<keyof typeof MEMORY_COLORS, AccentColors>;
  /** Colors every theme shares: the card, ink, diff and syntax colors. */
  global: Record<keyof typeof GLOBAL_TOKENS, string>;
  /** Text on a theme's accent. */
  onAccent: string;
}

const LIGHT: Palette = {
  themes: THEMES,
  neutral: NEUTRAL,
  sections: SECTION_COLORS,
  memory: MEMORY_COLORS,
  global: GLOBAL_TOKENS,
  onAccent: GLOBAL_TOKENS.surface,
};

const DARK: Palette = {
  themes: {code: toAppTheme(DARK_THEME_TOKENS.code)},
  neutral: toAppTheme(DARK_THEME_TOKENS.neutral),
  sections: Object.fromEntries(
    Object.entries(DARK_SECTION_ACCENTS).map(([name, tokens]) => [
      name,
      toAccent(tokens),
    ]),
  ),
  memory: {
    global: toAccent(DARK_MEMORY_ACCENTS.global),
    project: toAccent(DARK_MEMORY_ACCENTS.project),
    daily: toAccent(DARK_MEMORY_ACCENTS.daily),
    deleted: toAccent(DARK_MEMORY_ACCENTS.deleted),
  },
  global: DARK_GLOBAL_TOKENS,
  onAccent: DARK_GLOBAL_TOKENS.surface,
};

export function palette(scheme: ColorScheme): Palette {
  return scheme === 'dark' ? DARK : LIGHT;
}

/**
 * The palette with a user's theme on it. Settings and Memory pages keep their own accents while the theme keeps
 * Trivium's main color, on the theme's other colors; with another main color they all take that.
 */
export function themedPalette(scheme: ColorScheme, theme: Theme): Palette {
  const base = palette(scheme);
  if (sameTheme(theme, DEFAULT_THEME)) {
    return base;
  }
  const mode = scheme === 'dark' ? 'black' : 'light';
  const colors = resolveColors(mode, theme[mode]);
  const code: AppTheme = {
    name: base.themes.code.name,
    chrome: colors.frame,
    tab: colors.hover,
    border: colors.border,
    muted: colors.frameTextMuted,
    secondary: colors.frameText,
    accent: colors.main,
    accentText: colors.link,
    soft: colors.selection,
    edge: colors.outline,
    line: colors.divider,
    tray: colors.panel,
    ringTrack: colors.track,
    dot: colors.marker,
  };
  const keepsMain = colors.main === DEFAULT_THEME[mode].main;
  const accent = (own: AccentColors): AccentColors =>
    keepsMain
      ? {
          accent: own.accent,
          accentText: readable(
            own.accentText,
            [colors.background, colors.selection],
            4.5,
          ),
        }
      : {accent: colors.main, accentText: colors.link};
  return {
    themes: {code},
    neutral: {
      ...code,
      name: base.neutral.name,
      ...accent({accent: colors.text, accentText: colors.text}),
    },
    sections: Object.fromEntries(
      Object.entries(base.sections).map(([name, own]) => [name, accent(own)]),
    ),
    memory: {
      global: accent(base.memory.global),
      project: accent(base.memory.project),
      daily: accent(base.memory.daily),
      deleted: accent(base.memory.deleted),
    },
    global: {
      surface: colors.background,
      ink: colors.text,
      ink2: colors.textSecondary,
      ink3: colors.textMuted,
      ink4: colors.textFaint,
      add: colors.added,
      addBg: colors.addedBackground,
      del: colors.removed,
      delBg: colors.removedBackground,
      warn: colors.warning,
      warnBg: colors.warningBackground,
      syntaxKeyword: colors.codeKeyword,
      syntaxString: colors.codeString,
      syntaxConstant: colors.codeConstant,
      syntaxComment: colors.codeComment,
      syntaxTitle: colors.codeTitle,
      syntaxTag: colors.codeTag,
      scrim: colors.overlay,
    },
    onAccent: colors.buttonText,
  };
}

/** The scheme a theme setting shows: Auto, or no setting, follows the system's. */
export function resolveScheme(
  setting: ThemeSetting | undefined,
  systemDark: boolean,
): ColorScheme {
  if (setting === 'light') {
    return 'light';
  }
  if (setting === 'black') {
    return 'dark';
  }
  return systemDark ? 'dark' : 'light';
}

export function sectionTheme(
  section: string,
  colors: Palette = LIGHT,
): AppTheme {
  return {...colors.neutral, ...colors.sections[section]};
}

export function themeVars(
  app: AppId | AppTheme,
  scheme: ColorScheme = 'light',
): Record<string, string> {
  const theme = typeof app === 'string' ? palette(scheme).themes[app] : app;
  return {
    '--chrome': theme.chrome,
    '--tab': theme.tab,
    '--border': theme.border,
    '--muted': theme.muted,
    '--secondary': theme.secondary,
    '--accent': theme.accent,
    '--accent-text': theme.accentText,
    '--accent-ring': `${theme.accent}${ACCENT_RING_ALPHA}`,
    '--soft': theme.soft,
    '--edge': theme.edge,
    '--line': theme.line,
    '--tray': theme.tray,
    '--ring-track': theme.ringTrack,
    '--dot': theme.dot,
  };
}

/** The colors every theme shares, as the variables the design tokens set for the whole page. */
export function globalVars({global, onAccent}: Palette) {
  return {
    '--surface': global.surface,
    '--ink': global.ink,
    '--ink-2': global.ink2,
    '--ink-3': global.ink3,
    '--ink-4': global.ink4,
    '--add': global.add,
    '--add-bg': global.addBg,
    '--del': global.del,
    '--del-bg': global.delBg,
    '--warn': global.warn,
    '--warn-bg': global.warnBg,
    '--syntax-keyword': global.syntaxKeyword,
    '--syntax-string': global.syntaxString,
    '--syntax-constant': global.syntaxConstant,
    '--syntax-comment': global.syntaxComment,
    '--syntax-title': global.syntaxTitle,
    '--syntax-tag': global.syntaxTag,
    '--scrim': global.scrim,
    '--on-accent': onAccent,
  };
}
