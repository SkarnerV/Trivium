import hljs from 'highlight.js/lib/common';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import powershell from 'highlight.js/lib/languages/powershell';

hljs.registerLanguage('dockerfile', dockerfile);
hljs.registerLanguage('powershell', powershell);

/** How a run of code is colored: each tone is a syntax color token. */
export type Tone =
  'keyword' | 'string' | 'constant' | 'comment' | 'title' | 'tag';

/** A run of code and its tone; without one it shows in the text's own color. */
export interface CodeRun {
  text: string;
  tone?: Tone;
}

/** Past this much text, a file shows plain: highlighting it would hold up the panel. */
const MAX_CHARS = 200_000;

/** Names highlight.js has no alias for. */
const EXTRA: Record<string, string> = {
  vue: 'xml',
  svelte: 'xml',
  jsonc: 'json',
  json5: 'json',
  mdx: 'markdown',
};

/** Files whose language is in their whole name rather than an extension. */
const NAMES: Record<string, string> = {
  dockerfile: 'dockerfile',
  makefile: 'makefile',
  gnumakefile: 'makefile',
};

/** The language a name or file extension stands for, such as "ts" or "Python", or undefined when highlight.js has none. */
export function languageNamed(name: string): string | undefined {
  const key = name.toLowerCase();
  const language = Object.hasOwn(EXTRA, key) ? EXTRA[key] : key;
  return hljs.getLanguage(language) ? language : undefined;
}

/** The language to highlight a file in, from its name, or undefined when it has none highlight.js knows. */
export function languageOf(path: string): string | undefined {
  const name = path.slice(path.search(/[^\\/]*$/)).toLowerCase();
  if (NAMES[name]) {
    return NAMES[name];
  }
  const dot = name.lastIndexOf('.');
  return dot < 0 ? undefined : languageNamed(name.slice(dot + 1));
}

/**
 * highlight.js's classes by tone, with "_" as "-". A scope not listed keeps the tone of the one around it; one listed as null shows
 * plain inside its tone, as `${...}` does inside a template string.
 */
const TONES: Record<string, Tone | null> = {
  keyword: 'keyword',
  'variable.language': 'keyword',
  doctag: 'keyword',
  bullet: 'keyword',
  meta: 'keyword',
  'selector-tag': 'tag',
  name: 'tag',
  string: 'string',
  regexp: 'string',
  symbol: 'string',
  link: 'string',
  char: 'string',
  number: 'constant',
  literal: 'constant',
  'built-in': 'constant',
  type: 'constant',
  attr: 'constant',
  attribute: 'constant',
  property: 'constant',
  'selector-class': 'constant',
  'selector-id': 'constant',
  'template-variable': 'constant',
  comment: 'comment',
  quote: 'comment',
  title: 'title',
  section: 'title',
  'selector-pseudo': 'title',
  subst: null,
  params: null,
};

/** The tone a span's classes give, such as "hljs-title function_" → title, or undefined to keep the outer one. */
function toneOf(classes: string): Tone | null | undefined {
  const scope = classes
    .split(' ')
    .filter(each => each)
    .map(each =>
      each
        .replace(/^hljs-/, '')
        .replace(/_+$/, '')
        .replaceAll('_', '-'),
    )
    .join('.');
  if (scope in TONES) {
    return TONES[scope];
  }
  const first = scope.split('.')[0];
  return first in TONES ? TONES[first] : undefined;
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
  '&#39;': "'",
};

function decode(html: string): string {
  return html.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, each => ENTITIES[each]);
}

/** highlight.js's HTML as lines of runs: its spans by tone, split where the text breaks lines. */
export function runsOf(html: string): CodeRun[][] {
  let line: CodeRun[] = [];
  const lines: CodeRun[][] = [line];
  const stack: Array<Tone | undefined> = [];
  const push = (text: string) => {
    const tone = stack.at(-1);
    text.split('\n').forEach((part, index) => {
      if (index > 0) {
        line = [];
        lines.push(line);
      }
      if (part) {
        line.push(tone ? {text: part, tone} : {text: part});
      }
    });
  };
  for (const match of html.matchAll(/<span class="([^"]*)">|<\/span>|[^<]+/g)) {
    if (match[1] !== undefined) {
      const tone = toneOf(match[1]);
      stack.push(tone === undefined ? stack.at(-1) : (tone ?? undefined));
    } else if (match[0] === '</span>') {
      stack.pop();
    } else {
      push(decode(match[0]));
    }
  }
  return lines;
}

/**
 * A diff's lines as colored runs, by their place in `lines`; a hunk's header has none. Each side is highlighted as one
 * text, the file as it is now from unchanged and added lines and as it was from unchanged and removed ones, so a
 * comment or string that spans lines keeps its color. Undefined when the file has no language to highlight in.
 */
export function highlightDiff(
  lines: ReadonlyArray<{kind: 'add' | 'del' | 'ctx' | 'hunk'; text: string}>,
  language: string | undefined,
): Array<CodeRun[] | undefined> | undefined {
  const side = (kinds: string[]) =>
    lines
      .filter(line => kinds.includes(line.kind))
      .map(line => line.text)
      .join('\n');
  const now = highlightLines(side(['ctx', 'add']), language);
  const before = highlightLines(side(['ctx', 'del']), language);
  if (!now || !before) {
    return undefined;
  }
  let atNow = 0;
  let atBefore = 0;
  return lines.map(line => {
    if (line.kind === 'hunk') {
      return undefined;
    }
    if (line.kind === 'del') {
      return before[atBefore++];
    }
    atBefore += line.kind === 'ctx' ? 1 : 0;
    return now[atNow++];
  });
}

/**
 * Code as lines of colored runs, one per line of the text, or undefined when there is no language for it or it is too
 * long to highlight in time.
 */
export function highlightLines(
  text: string,
  language: string | undefined,
): CodeRun[][] | undefined {
  if (!language || text.length > MAX_CHARS || !hljs.getLanguage(language)) {
    return undefined;
  }
  try {
    return runsOf(hljs.highlight(text, {language, ignoreIllegals: true}).value);
  } catch {
    return undefined;
  }
}

/** A piece of a line: a match of the search, or the text between matches, as colored runs. */
export interface LinePiece {
  match: boolean;
  /** Where the piece starts in the line. */
  at: number;
  runs: CodeRun[];
}

/** A line's runs cut where `find` matches the line's text, so each match can be marked whole across colors. */
export function markRuns(
  runs: CodeRun[],
  find: RegExp | undefined,
): LinePiece[] {
  const text = runs.map(run => run.text).join('');
  const bounds: Array<{from: number; to: number}> = [];
  if (find) {
    for (const found of text.matchAll(new RegExp(find.source, 'gi'))) {
      if (found[0]) {
        bounds.push({from: found.index, to: found.index + found[0].length});
      }
    }
  }
  // Every place a piece starts or ends.
  const cuts = [
    0,
    ...bounds.flatMap(each => [each.from, each.to]),
    text.length,
  ];
  const pieces: LinePiece[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const from = cuts[i];
    const to = cuts[i + 1];
    if (from === to) {
      continue;
    }
    const piece: LinePiece = {match: i % 2 === 1, at: from, runs: []};
    let start = 0;
    for (const run of runs) {
      const end = start + run.text.length;
      const part =
        end > from && start < to
          ? run.text.slice(
              Math.max(from, start) - start,
              Math.min(to, end) - start,
            )
          : '';
      if (part) {
        piece.runs.push(run.tone ? {text: part, tone: run.tone} : {text: part});
      }
      start = end;
    }
    pieces.push(piece);
  }
  return pieces;
}
