import {t, tx} from '../i18n.tsx';
import {globalVars, type Palette, themeVars} from '../theme.ts';
import {styleVars} from '../ui/style-vars.ts';

/** A few changed lines of code, piece by piece: code is the same in every language. */
const CODE: ReadonlyArray<{
  line: string;
  pieces: ReadonlyArray<{text: string; color?: string}>;
}> = [
  {
    line: 'text-syntax-comment',
    pieces: [{text: '// one record per line'}],
  },
  {line: 'bg-del-bg text-del', pieces: [{text: '- createInterface(input)'}]},
  {line: 'bg-add-bg text-add', pieces: [{text: '+ splitLines(input)'}]},
  {
    line: 'text-ink-2',
    pieces: [
      {text: '  return', color: 'text-syntax-keyword'},
      {text: ' parse', color: 'text-syntax-title'},
      {text: '(line, '},
      {text: "'utf8'", color: 'text-syntax-string'},
      {text: ', '},
      {text: '1', color: 'text-syntax-constant'},
      {text: ')'},
    ],
  },
];

const FILE = 'reader.ts';

/** A small conversation in a theme's colors, whichever the app itself is showing. */
export function ThemePreview({palette}: {palette: Palette}) {
  return (
    <div
      role="img"
      aria-label={t('Preview of a conversation in these colors')}
      className="flex rounded-xl border border-solid border-edge bg-chrome py-2.5 pr-2.5 text-ink"
      style={styleVars({
        ...themeVars(palette.themes.code),
        ...globalVars(palette),
      })}
    >
      <div className="flex w-37 flex-none flex-col gap-0.5 px-3 pt-1 text-sm">
        <span className="px-2 pb-1.5 text-muted">{t('Projects')}</span>
        <span className="rounded-md bg-surface px-2 py-1">
          {t('Fix pasted text')}
        </span>
        <span className="px-2 py-1 text-secondary">{t('Add a test')}</span>
        <span className="rounded-md bg-tab px-2 py-1 text-secondary">
          {t('Tidy the build')}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 rounded-lg border border-solid border-edge bg-surface px-4 py-3.5">
        <span className="self-end rounded-lg bg-soft px-3 py-1.5">
          {t('Why does pasted text break?')}
        </span>
        <span>
          {tx('The reader split it in two. Fixed in {file}.', {
            file: <span className="text-accent-text underline">{FILE}</span>,
          })}
        </span>
        <div className="overflow-hidden rounded-lg border border-solid border-line py-2 font-mono text-sm/relaxed whitespace-pre">
          {CODE.map(({line, pieces}) => (
            <div key={line} className={`px-3 ${line}`}>
              {pieces.map(({text, color}) => (
                <span key={text} className={color}>
                  {text}
                </span>
              ))}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-lg bg-accent px-3 py-1.5 font-medium text-(--on-accent)">
            {t('Commit all')}
          </span>
          <span className="text-warn">{t('1 file not saved')}</span>
        </div>
      </div>
    </div>
  );
}
