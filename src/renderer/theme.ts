/**
 * @fileoverview The app's colour themes. Values come from the W3C DTCG tokens
 * in design/tokens through the generated design-tokens table; this module
 * keeps the shape the renderer has always used.
 */

import {
  ACCENT_RING_ALPHA,
  MEMORY_ACCENTS,
  SECTION_ACCENTS,
  THEME_TOKENS,
} from '../shared/design-tokens.generated.ts';
import type {
  AccentTokens,
  ThemeTokens,
} from '../shared/design-tokens.generated.ts';
import type {AppId} from '../shared/protocol.ts';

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
  research: toAppTheme(THEME_TOKENS.research),
  write: toAppTheme(THEME_TOKENS.write),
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

export function sectionTheme(section: string): AppTheme {
  return {...NEUTRAL, ...SECTION_COLORS[section]};
}

export function themeVars(app: AppId | AppTheme): Record<string, string> {
  const theme = typeof app === 'string' ? THEMES[app] : app;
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
