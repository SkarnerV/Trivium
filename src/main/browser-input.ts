/**
 * What the browser tool sends a page as keys, and which addresses it opens. Kept free of Electron, so it can be
 * tested on its own.
 */

/** A key as the DevTools protocol's Input.dispatchKeyEvent takes it. */
export interface KeyStroke {
  key: string;
  code: string;
  keyCode: number;
  /** What the key types, for keys that type something and no Ctrl, Alt or Meta held. */
  text?: string;
  /** Alt 1, Ctrl 2, Meta 4, Shift 8, as the protocol counts them. */
  modifiers: number;
  /** Editing commands Chromium runs for the key, such as selectAll for Ctrl+A, which it doesn't do for a synthetic key. */
  commands?: string[];
}

const MODIFIERS: Record<
  string,
  {bit: number; key: string; code: string; keyCode: number}
> = {
  alt: {bit: 1, key: 'Alt', code: 'AltLeft', keyCode: 18},
  option: {bit: 1, key: 'Alt', code: 'AltLeft', keyCode: 18},
  control: {bit: 2, key: 'Control', code: 'ControlLeft', keyCode: 17},
  ctrl: {bit: 2, key: 'Control', code: 'ControlLeft', keyCode: 17},
  meta: {bit: 4, key: 'Meta', code: 'MetaLeft', keyCode: 91},
  cmd: {bit: 4, key: 'Meta', code: 'MetaLeft', keyCode: 91},
  command: {bit: 4, key: 'Meta', code: 'MetaLeft', keyCode: 91},
  shift: {bit: 8, key: 'Shift', code: 'ShiftLeft', keyCode: 16},
};

const NAMED: Record<
  string,
  {key: string; code: string; keyCode: number; text?: string}
> = {
  enter: {key: 'Enter', code: 'Enter', keyCode: 13, text: '\r'},
  return: {key: 'Enter', code: 'Enter', keyCode: 13, text: '\r'},
  tab: {key: 'Tab', code: 'Tab', keyCode: 9},
  escape: {key: 'Escape', code: 'Escape', keyCode: 27},
  esc: {key: 'Escape', code: 'Escape', keyCode: 27},
  backspace: {key: 'Backspace', code: 'Backspace', keyCode: 8},
  delete: {key: 'Delete', code: 'Delete', keyCode: 46},
  space: {key: ' ', code: 'Space', keyCode: 32, text: ' '},
  arrowup: {key: 'ArrowUp', code: 'ArrowUp', keyCode: 38},
  up: {key: 'ArrowUp', code: 'ArrowUp', keyCode: 38},
  arrowdown: {key: 'ArrowDown', code: 'ArrowDown', keyCode: 40},
  down: {key: 'ArrowDown', code: 'ArrowDown', keyCode: 40},
  arrowleft: {key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37},
  left: {key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37},
  arrowright: {key: 'ArrowRight', code: 'ArrowRight', keyCode: 39},
  right: {key: 'ArrowRight', code: 'ArrowRight', keyCode: 39},
  home: {key: 'Home', code: 'Home', keyCode: 36},
  end: {key: 'End', code: 'End', keyCode: 35},
  pageup: {key: 'PageUp', code: 'PageUp', keyCode: 33},
  pagedown: {key: 'PageDown', code: 'PageDown', keyCode: 34},
  insert: {key: 'Insert', code: 'Insert', keyCode: 45},
};

for (let n = 1; n <= 12; n++) {
  NAMED[`f${n}`] = {key: `F${n}`, code: `F${n}`, keyCode: 111 + n};
}

/** The code and key code of a key that types one character, on a US layout. */
function characterKey(
  char: string,
  shift: boolean,
): {key: string; code: string; keyCode: number} {
  if (/^[a-z]$/i.test(char)) {
    const upper = char.toUpperCase();
    return {
      key: shift ? upper : char.toLowerCase(),
      code: `Key${upper}`,
      keyCode: upper.charCodeAt(0),
    };
  }
  if (/^[0-9]$/.test(char)) {
    return {key: char, code: `Digit${char}`, keyCode: char.charCodeAt(0)};
  }
  const punctuation: Record<string, [string, number]> = {
    '-': ['Minus', 189],
    '=': ['Equal', 187],
    '[': ['BracketLeft', 219],
    ']': ['BracketRight', 221],
    '\\': ['Backslash', 220],
    ';': ['Semicolon', 186],
    "'": ['Quote', 222],
    ',': ['Comma', 188],
    '.': ['Period', 190],
    '/': ['Slash', 191],
    '`': ['Backquote', 192],
  };
  const [code, keyCode] = punctuation[char] ?? ['', 0];
  return {key: char, code, keyCode};
}

/**
 * A key or combination as people write it: "Enter", "Escape", "a", "Control+A", "Shift+Tab", "Meta+Enter". Names
 * ignore case. Throws for a key it doesn't know, saying which.
 */
export function parseKey(combo: string): KeyStroke {
  const parts = combo.trim().split(/\s*\+\s*(?=.)/);
  let modifiers = 0;
  const last = parts.pop() ?? '';
  for (const part of parts) {
    const modifier = MODIFIERS[part.toLowerCase()];
    if (!modifier) {
      throw new Error(
        `Unknown modifier "${part}" in "${combo}". Use Control, Alt, Shift or Meta.`,
      );
    }
    modifiers |= modifier.bit;
  }
  const shift = Boolean(modifiers & 8);
  // Ctrl, Alt and Meta make a key a shortcut, which types nothing.
  const typing = !(modifiers & 7);
  const named = NAMED[last.toLowerCase()];
  let stroke: KeyStroke;
  if (named) {
    stroke = {
      key: named.key,
      code: named.code,
      keyCode: named.keyCode,
      modifiers,
      ...(named.text && typing ? {text: named.text} : {}),
    };
  } else if ([...last].length === 1) {
    const key = characterKey(last, shift);
    stroke = {...key, modifiers, ...(typing ? {text: key.key} : {})};
  } else {
    throw new Error(
      `Unknown key "${last}". Use a single character or a name such as Enter, Tab, Escape, Backspace, ArrowDown or F5.`,
    );
  }
  if (modifiers & 6 && !(modifiers & 9) && stroke.code === 'KeyA') {
    stroke.commands = ['selectAll'];
  }
  return stroke;
}

/** The modifier keys a stroke holds, in the order they go down. */
export function heldModifiers(
  modifiers: number,
): {key: string; code: string; keyCode: number; bit: number}[] {
  const order = ['control', 'alt', 'meta', 'shift'];
  return order
    .map(name => MODIFIERS[name])
    .filter(modifier => modifiers & modifier.bit);
}

/** Whether an address is a page on this computer: localhost, a name under .localhost, 127.0.0.1 or [::1]. */
export function isLocalUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host === '127.0.0.1' ||
      host === '[::1]' ||
      host === '0.0.0.0'
    );
  } catch {
    return false;
  }
}

/**
 * The address to load for what was typed or asked for: http and https pages, and about:blank. A bare
 * `localhost:5173` or `127.0.0.1:8080/login` gets http://, and a bare name with a dot such as `example.com/docs` gets
 * https://. Anything else, file: and javascript: included, is refused with the reason.
 */
export function browserUrl(text: string): string {
  const typed = text.trim();
  if (!typed) {
    throw new Error('Give an address to open.');
  }
  if (/^about:blank$/i.test(typed)) {
    return 'about:blank';
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(typed)?.[1]?.toLowerCase();
  // "localhost:5173" parses as a scheme named localhost.
  const portOnly = scheme && /^[a-z0-9.-]+:\d+(\/|$)/i.test(typed);
  if (scheme && !portOnly) {
    if (scheme !== 'http' && scheme !== 'https') {
      throw new Error(
        `The browser opens http and https pages only, not ${scheme}: addresses.`,
      );
    }
    return new URL(typed).href;
  }
  if (/\s/.test(typed)) {
    throw new Error(`"${typed}" isn't an address.`);
  }
  const local =
    /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0|[\w-]+\.localhost)(:\d+)?(\/|$)/i.test(
      typed,
    );
  if (local) {
    return new URL(`http://${typed}`).href;
  }
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/|$)/.test(typed)) {
    return new URL(`https://${typed}`).href;
  }
  throw new Error(
    `"${typed}" isn't an address. Give one such as http://localhost:5173 or https://example.com.`,
  );
}

const BROWSERS = new Set([
  'chrome',
  'google-chrome',
  'google-chrome-stable',
  'chromium',
  'chromium-browser',
  'msedge',
  'firefox',
  'brave',
  'safari',
]);

/** A word as a program name: without quotes, its folder and .exe. */
function programName(word: string): string {
  return word
    .replace(/^["'&]+|["']+$/g, '')
    .split(/[\\/]/)
    .pop()!
    .replace(/\.exe$/i, '')
    .toLowerCase();
}

/**
 * Whether a shell command would open a browser window of its own rather than use Trivium's: a headed Playwright or
 * Cypress run, Playwright's own browser, a browser started by name, or an address handed to the system to open.
 * Headless test runs, such as `npx playwright test`, are not; nor is a command that only mentions a browser.
 */
export function opensBrowser(command: string): boolean {
  const text = command.replace(/[ \t]+/g, ' ');
  if (
    /\bplaywright(\.cmd)?\s+(open|codegen|cr|ff|wk|show-trace|show-report)\b/i.test(
      text,
    )
  ) {
    return true;
  }
  if (
    /\b(playwright|cypress|vitest|wdio)\b.*\s--(headed|ui|debug)\b/i.test(text)
  ) {
    return true;
  }
  if (/\bcypress\s+open\b/i.test(text)) {
    return true;
  }
  if (/--remote-debugging-port\b/i.test(text)) {
    return true;
  }
  if (
    /\bopen\s+-a\s+["']?(google chrome|safari|firefox|microsoft edge|brave browser)/i.test(
      text,
    )
  ) {
    return true;
  }
  for (const segment of text.split(/&&|\|\||[;|\n]/)) {
    // Words as the shell splits them, a quoted path with spaces as one; leading VAR=value settings are passed over.
    const words = (segment.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).filter(
      word => !/^\w+=/.test(word),
    );
    // The program a segment runs, past PowerShell's call operator, cmd's start (and its title) and Start-Process.
    let at = words[0] === '&' ? 1 : 0;
    const launcher = programName(words[at] ?? '');
    if (
      ['start', 'start-process', 'open', 'xdg-open', 'explorer'].includes(
        launcher,
      )
    ) {
      at++;
      if (words[at] === '""') {
        at++;
      }
      if (/^-FilePath$/i.test(words[at] ?? '')) {
        at++;
      }
      if (/^["']?https?:\/\//i.test(words[at] ?? '')) {
        return true;
      }
    }
    if (BROWSERS.has(programName(words[at] ?? ''))) {
      return true;
    }
  }
  return false;
}
