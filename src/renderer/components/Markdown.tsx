import {Fragment, type ReactNode} from 'react';
import {filePath, linkedFile, usePreviewOpener} from '../preview.ts';
import {t} from '../i18n.tsx';
import {type Fence, parseFence} from '../fences.ts';
import {type MarkdownList, parseList} from '../lists.ts';
import {CodeBlock} from './CodeBlock.tsx';
import {Diagram, diagramLanguage} from './Diagram.tsx';

// A small Markdown subset rendered straight to React elements, so model output
// never reaches the DOM as HTML. Covers what agents write most: paragraphs,
// headings, lists, quotes, fenced code, inline code, emphasis and links. With
// `diagrams`, fenced Mermaid and PlantUML blocks are drawn. Each line of text is marked
// with its number in the source, so lines selected in a previewed file can be mentioned.

const INLINE =
  /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*|_[^_\n]+_)|\[([^\]\n]+)\]\((?:(https?:\/\/[^)\s]+)|(<[^<>\n]+>|[^)\s]+))\)/g;

/** Opens a file path in the Preview panel, where the conversation has one. */
type Opener = ((file: string) => void) | undefined;

/** Inline Markdown: code, bold, emphasis and links. */
export function inline(
  text: string,
  keyPrefix: string,
  open?: Opener,
): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    const key = `${keyPrefix}-${index++}`;
    if (match[1]) out.push(code(match[1].slice(1, -1), key, open));
    else if (match[2])
      out.push(
        <strong key={key}>{inline(match[2].slice(2, -2), key, open)}</strong>,
      );
    else if (match[3]) out.push(<em key={key}>{match[3].slice(1, -1)}</em>);
    else if (match[4] && match[5])
      out.push(
        <a key={key} href={match[5]} target="_blank" rel="noreferrer">
          {match[4]}
        </a>,
      );
    else if (match[4] && match[6]) {
      out.push(...fileLink(match[4], match[6], key, open));
    }
    last = start + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** A link to a file, which opens in Preview where the conversation has one; otherwise the link as it was written. */
function fileLink(
  text: string,
  target: string,
  key: string,
  open: Opener,
): ReactNode[] {
  const label = inline(text, key);
  const file = open && linkedFile(target);
  if (!file) {
    return ['[', ...label, `](${target})`];
  }
  return [
    <button
      key={key}
      type="button"
      className="path-link text-left text-accent-text underline"
      title={t('Preview {file}', {file})}
      onClick={() => open(file)}
    >
      {label}
    </button>,
  ];
}

/** Inline code, as a link to the file when it names one and the conversation can preview it. */
function code(text: string, key: string, open: Opener): ReactNode {
  const file = open && filePath(text);
  if (!file) return <code key={key}>{text}</code>;
  return (
    <button
      key={key}
      type="button"
      className="path-link"
      title={t('Preview {file}', {file})}
      onClick={() => open(file)}
    >
      <code>{text}</code>
    </button>
  );
}

/** Lines of text, broken where the source breaks them. `line` is the number of the first. */
function withBreaks(
  lines: string[],
  key: string,
  line: number,
  open?: Opener,
): ReactNode[] {
  return lines.flatMap((text, index) => {
    const number = line + index;
    const part = (
      <span key={`${key}-${number}`} data-line={number}>
        {inline(text, `${key}-${number}`, open)}
      </span>
    );
    return index === 0 ? [part] : [<br key={`${key}-br-${number}`} />, part];
  });
}

/** A fenced block that opens on `line`, drawn when it is a diagram and the text shows those. */
function fenced(
  {code, info, closed}: Fence,
  key: string,
  line: number,
  diagrams: boolean,
): ReactNode {
  // A reply still being written has an open fence; its diagram draws once the fence closes.
  const language = diagrams && closed ? diagramLanguage(info) : undefined;
  return language ? (
    <Diagram key={key} language={language} code={code} />
  ) : (
    <CodeBlock
      key={key}
      code={code}
      info={info}
      closed={closed}
      line={line + 1}
    />
  );
}

/** A list, with the lists nested in its items under them. */
function listOf(
  list: MarkdownList,
  key: string,
  open: Opener,
  diagrams: boolean,
  nested = false,
): ReactNode {
  const items: ReactNode[] = [];
  for (const item of list.items) {
    const at = `${key}-${items.length}`;
    const parts: ReactNode[] = [];
    for (const part of item) {
      const partKey = `${at}-${parts.length}`;
      if (part.kind === 'list') {
        parts.push(listOf(part.list, partKey, open, diagrams, true));
      } else if (part.kind === 'code') {
        parts.push(
          <div key={partKey} className="mt-1.5 mb-2.5">
            {fenced(part.fence, partKey, part.line, diagrams)}
          </div>,
        );
      } else {
        const text = withBreaks(part.lines, partKey, part.line, open);
        parts.push(
          parts.length > 0 ? (
            <p key={partKey} className="mt-1.5 mb-0">
              {text}
            </p>
          ) : (
            <Fragment key={partKey}>{text}</Fragment>
          ),
        );
      }
    }
    items.push(<li key={at}>{parts}</li>);
  }
  // The gap below a list is for what follows it, not for the item it is nested in.
  const className = nested ? 'my-0' : undefined;
  return list.ordered ? (
    <ol key={key} start={list.start} className={className}>
      {items}
    </ol>
  ) : (
    <ul key={key} className={className}>
      {items}
    </ul>
  );
}

export function Markdown({
  text,
  diagrams = false,
}: {
  text: string;
  diagrams?: boolean;
}) {
  const open = usePreviewOpener();
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const key = `b${i}`;
    const number = i + 1;
    const code = parseFence(lines, i);
    if (code) {
      i = code.end;
      blocks.push(fenced(code.fence, key, number, diagrams));
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    // A pipe table: a header row, then a separator row like |---|:--:|.
    if (/^\s*\|/.test(line) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? '')) {
      const cells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map(cell => cell.trim());
      const head = cells(line);
      i += 2;
      const body: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i]!))
        body.push(cells(lines[i++]!));
      // The rows follow the header and the separator under it.
      const rows = body.map((row, r) => ({row, at: number + 2 + r}));
      blocks.push(
        <div key={key} className="md-table">
          <table>
            <thead>
              <tr data-line={number}>
                {head.map((cell, index) => (
                  <th key={index}>{inline(cell, `${key}-h${index}`, open)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({row, at}, r) => (
                <tr key={at} data-line={at}>
                  {row.map((cell, c) => (
                    <td key={c}>{inline(cell, `${key}-${r}-${c}`, open)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const Tag = `h${heading[1]!.length}` as 'h1' | 'h2' | 'h3' | 'h4';
      blocks.push(
        <Tag key={key} data-line={number}>
          {inline(heading[2] ?? '', key, open)}
        </Tag>,
      );
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i]!))
        body.push(lines[i++]!.replace(/^\s*>\s?/, ''));
      blocks.push(
        <blockquote key={key}>
          {withBreaks(body, key, number, open)}
        </blockquote>,
      );
      continue;
    }
    const found = parseList(lines, i);
    if (found) {
      i = found.end;
      blocks.push(listOf(found.list, key, open, diagrams));
      continue;
    }
    const body: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !/^\s*(```|~~~|#{1,4}\s|>|[-*+]\s|\d+[.)]\s|\|)/.test(lines[i]!)
    ) {
      body.push(lines[i++]!);
    }
    if (!body.length) body.push(lines[i++]!);
    blocks.push(<p key={key}>{withBreaks(body, key, number, open)}</p>);
  }
  return <Fragment>{blocks}</Fragment>;
}
