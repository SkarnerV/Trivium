import {useEffect, useRef, useState} from 'react';
import {
  COLOR_CHECKS,
  COLOR_INFO,
  fromLch,
  type Lch,
  readable,
  type ResolvedColors,
  type ThemeColor,
  toLch,
  weakestCheck,
} from '../../shared/theme-colors.ts';
import {parseHex} from '../../shared/theme-file.ts';
import {t} from '../i18n.tsx';
import {WarnIcon} from '../icons.tsx';
import {styleVars} from '../ui/style-vars.ts';
import {menuPlacement} from './Dropdown.tsx';

/** The most chroma the Vividness slider gives, a little under the most any screen color has. */
const MAX_CHROMA = 0.3;
const HUE_STOPS = Array.from({length: 13}, (_, at) => at * 30);
const STOPS = [0, 0.2, 0.4, 0.6, 0.8, 1];

const track = (colors: string[]) =>
  `linear-gradient(90deg, ${colors.join(', ')})`;

function Slider({
  label,
  value,
  max,
  colors,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  /** What the color becomes along the track. */
  colors: string[];
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-2 text-ink-2">
      {label}
      <span
        className="relative block h-4.5"
        style={styleVars({
          '--track': track(colors),
          '--slide': `${(value / max) * 100}%`,
        })}
      >
        <span className="absolute inset-x-0 inset-y-1 rounded-full bg-(image:--track)" />
        <input
          type="range"
          className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0"
          min={0}
          max={max}
          value={value}
          onChange={event => onChange(event.target.valueAsNumber)}
        />
        <span className="pointer-events-none absolute top-0 left-(--slide) size-4.5 -translate-x-1/2 rounded-full border-3 border-solid border-ink bg-surface outline-offset-2 outline-accent peer-focus-visible:outline-2" />
      </span>
    </label>
  );
}

interface Draft {
  /** The color in use when this was drafted. When that changes some other way, the draft starts over from it. */
  from: string;
  lch: Lch;
  hex: string;
  /** The color drafted last was not taken. */
  refused: boolean;
}

const draftOf = (color: string): Draft => ({
  from: color,
  lch: toLch(color),
  hex: color,
  refused: false,
});

function Picker({
  name,
  colors,
  resetLabel,
  onPick,
  onReset,
}: {
  name: ThemeColor;
  colors: ResolvedColors;
  resetLabel?: string;
  onPick: (color: string) => boolean;
  onReset: () => void;
}) {
  const color = colors[name];
  const [draft, setDraft] = useState(() => draftOf(color));
  if (draft.from !== color) {
    setDraft(draftOf(color));
  }
  const {lch} = draft;
  const pick = (hex: string, next: Lch, typed = hex) => {
    const taken = onPick(hex);
    setDraft({
      from: taken ? hex : color,
      lch: next,
      hex: typed,
      refused: !taken,
    });
  };
  const slide = (patch: Partial<Lch>) => {
    const next = {...lch, ...patch};
    pick(fromLch(next), next);
  };
  const type = (text: string) => {
    const hex = parseHex(text);
    if (hex) {
      pick(hex, toLch(hex), text);
    } else {
      setDraft({...draft, hex: text, refused: false});
    }
  };
  const checks = COLOR_CHECKS[name] ?? [];
  const fix = () => {
    const hex = readable(
      color,
      checks.map(check => colors[check.on]),
      Math.max(...checks.map(check => check.min)),
    );
    pick(hex, toLch(hex));
  };
  const wrong = !parseHex(draft.hex);
  const check = weakestCheck(name, colors);
  const failing = check && check.ratio < check.min;
  // Rounded down, so a color just short of the mark never reads as reaching it.
  const contrast =
    check &&
    t('Contrast with “{color}”: {ratio} to 1', {
      color: t(COLOR_INFO[check.on].label),
      ratio: (Math.floor(check.ratio * 10) / 10).toFixed(1),
    });
  return (
    <>
      <Slider
        label={t('Hue')}
        value={Math.round(lch.h)}
        max={360}
        colors={HUE_STOPS.map(h => fromLch({l: 0.66, c: 0.15, h}))}
        onChange={h => slide({h})}
      />
      <Slider
        label={t('Vividness')}
        value={Math.min(100, Math.round((lch.c / MAX_CHROMA) * 100))}
        max={100}
        colors={STOPS.map(at => fromLch({...lch, c: at * MAX_CHROMA}))}
        onChange={vivid => slide({c: (vivid / 100) * MAX_CHROMA})}
      />
      <Slider
        label={t('Lightness')}
        value={Math.round(lch.l * 100)}
        max={100}
        colors={STOPS.map(l => fromLch({...lch, l}))}
        onChange={light => slide({l: light / 100})}
      />
      <label className="flex items-center justify-between gap-3 text-ink-2">
        {t('Hex')}
        <input
          type="text"
          className="h-8 w-26 rounded-lg border-0 bg-soft px-2.5 font-mono text-ink"
          spellCheck={false}
          maxLength={7}
          value={draft.hex}
          aria-invalid={wrong}
          onChange={event => type(event.target.value)}
        />
      </label>
      {wrong && (
        <p className="m-0 text-del" role="alert">
          {t('Enter six digits, like {example}', {example: color})}
        </p>
      )}
      {draft.refused && (
        <p className="m-0 text-pretty text-del" role="alert">
          {t('Not used. Text would disappear into its background.')}
        </p>
      )}
      {!draft.refused && check && (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            {failing && (
              <p className="m-0 font-medium text-warn">
                {t(
                  check.min < 4
                    ? 'Hard to see. Aim for {min} to 1.'
                    : 'Hard to read. Aim for {min} to 1.',
                  {min: check.min},
                )}
              </p>
            )}
            <p className="m-0 text-ink-3">{contrast}</p>
          </div>
          {failing && (
            <button
              type="button"
              className="min-h-8 rounded-lg border-0 bg-accent px-3 font-medium text-(--on-accent)"
              onClick={fix}
            >
              {t('Fix')}
            </button>
          )}
        </div>
      )}
      {resetLabel && (
        <button
          type="button"
          className="min-h-7 self-start border-0 bg-transparent p-0 font-medium text-accent-text"
          onClick={onReset}
        >
          {resetLabel}
        </button>
      )}
    </>
  );
}

/** One of the theme's colors: a button that shows it and opens a picker for it. */
export function ColorButton({
  name,
  colors,
  own,
  wide = false,
  resetLabel,
  onPick,
  onReset,
}: {
  name: ThemeColor;
  colors: ResolvedColors;
  /** The theme sets it, rather than leaving it to follow the basic colors. */
  own: boolean;
  /** Fills its row and says the color's name. */
  wide?: boolean;
  /** What to call going back to the color it would have; left out when there is nothing to go back from. */
  resetLabel?: string;
  /** Uses a color, or returns false when it can't be used. */
  onPick: (color: string) => boolean;
  onReset: () => void;
}) {
  const [placement, setPlacement] = useState<'up' | 'down'>();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const open = placement !== undefined;

  useEffect(() => {
    if (!open) {
      return;
    }
    dialog.current?.scrollIntoView({block: 'nearest'});
    dialog.current?.querySelector('input')?.focus({preventScroll: true});
    const onLeave = (event: Event) => {
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target)
      ) {
        setPlacement(undefined);
      }
    };
    // Before the page's own Escape, which leaves Settings.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setPlacement(undefined);
        trigger.current?.focus();
      }
    };
    document.addEventListener('mousedown', onLeave);
    document.addEventListener('focusin', onLeave);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onLeave);
      document.removeEventListener('focusin', onLeave);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const {label, paints} = COLOR_INFO[name];
  const check = weakestCheck(name, colors);
  const failing = check !== undefined && check.ratio < check.min;
  const value = own ? colors[name] : t('Auto');
  const warning = failing && (
    <span className="grid flex-none text-warn">
      <WarnIcon size={14} />
    </span>
  );
  const swatch = (
    <span
      className={`flex-none rounded-md bg-(--swatch) ring-1 ring-border ring-inset ${wide ? 'size-5' : 'size-6'}`}
      style={styleVars({'--swatch': colors[name]})}
    />
  );
  return (
    <div ref={root} className={wide ? 'relative -mx-2' : 'relative -mr-2'}>
      <button
        ref={trigger}
        type="button"
        className={`flex min-h-9 items-center gap-2.5 rounded-lg border-0 px-2 text-left ${wide ? 'w-full' : ''} ${open ? 'bg-soft' : 'bg-transparent hover:bg-soft'}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={[
          t(label),
          value,
          failing && t(check.min < 4 ? 'hard to see' : 'hard to read'),
        ]
          .filter(Boolean)
          .join(', ')}
        onClick={() =>
          setPlacement(open ? undefined : menuPlacement(trigger.current))
        }
      >
        {wide && swatch}
        {wide && <span className="min-w-0 flex-1 text-ink">{t(label)}</span>}
        {warning}
        <span
          className={`font-mono text-sm ${own ? 'text-ink-2' : 'text-ink-3'}`}
        >
          {value}
        </span>
        {!wide && swatch}
      </button>
      {open && (
        <div
          ref={dialog}
          role="dialog"
          aria-label={t(label)}
          className={`absolute right-0 z-dropdown flex w-76 flex-col gap-3.5 rounded-xl border border-solid border-border bg-surface p-4 ${placement === 'up' ? 'bottom-full mb-1' : 'top-full mt-1'}`}
        >
          <div>
            <h4 className="m-0 text-base font-semibold">{t(label)}</h4>
            <p className="m-0 text-ink-3">{t(paints)}</p>
          </div>
          <Picker
            name={name}
            colors={colors}
            resetLabel={resetLabel}
            onPick={onPick}
            onReset={onReset}
          />
        </div>
      )}
    </div>
  );
}
