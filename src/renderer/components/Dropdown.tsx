import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {t} from '../i18n.tsx';

export interface DropdownOption {
  value: string;
  label: string;
  /** Short text on the right of the row, such as a provider. */
  hint?: string;
  description?: string;
  /** Rows with the same group are listed under that heading. */
  group?: string;
  /** The row's tooltip. */
  title?: string;
  /** Listed, but can't be chosen. */
  disabled?: boolean;
  /** Shown where the check mark goes. */
  icon?: ReactNode;
  /** What the row shows in place of its label. */
  content?: ReactNode;
}

const MENU_GAP = 6;
const MENU_MAX = 320;

function CheckIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m5 12 5 5 9-10" />
    </svg>
  );
}

function CaretIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** Opens a menu above its trigger when there is not enough room below it, in the window or the dialog that cuts it off. */
export function menuPlacement(trigger: HTMLElement | null): 'up' | 'down' {
  const rect = trigger?.getBoundingClientRect();
  if (!rect) return 'down';
  const dialog = trigger?.closest('dialog')?.getBoundingClientRect();
  const below = (dialog?.bottom ?? window.innerHeight) - rect.bottom;
  const above = rect.top - (dialog?.top ?? 0);
  return below < MENU_MAX + MENU_GAP && above > below ? 'up' : 'down';
}

/**
 * The searchable, keyboard-driven list inside a dropdown menu. Takes focus when
 * it mounts; arrows, Home and End move, Enter picks, Escape and Tab call onClose.
 */
export function OptionList({
  value,
  options,
  label,
  onChoose,
  onClose,
  searchThreshold = 9,
  searchLabel = t('Search…'),
  closeOnTab = true,
  labelsOnly = false,
  note,
  extra,
}: {
  value: string;
  options: DropdownOption[];
  label: string;
  onChoose: (option: DropdownOption) => void;
  /** refocus is false when Tab moves focus on by itself. */
  onClose: (refocus: boolean) => void;
  searchThreshold?: number;
  searchLabel?: string;
  /** A menu with more controls lets Tab reach them and closes when focus leaves. */
  closeOnTab?: boolean;
  /** The search looks at the labels alone, not at hints and headings. */
  labelsOnly?: boolean;
  /** Said above the list. */
  note?: ReactNode;
  /** A row after the matches, made from what was typed. */
  extra?: (query: string) => DropdownOption | undefined;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(() =>
    Math.max(
      0,
      options.findIndex(option => option.value === value),
    ),
  );
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const id = useId();
  const searchable = options.length >= searchThreshold;

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(option =>
      (labelsOnly
        ? [option.label]
        : [option.label, option.hint, option.group]
      ).some(text => text?.toLowerCase().includes(q)),
    );
  }, [options, query, labelsOnly]);
  const added = extra?.(query);
  const visible = added ? [...matches, added] : matches;
  /** The nearest row that can be chosen, from `index` on in steps of `by`; -1 when there is none. */
  const enabled = (index: number, by: 1 | -1): number => {
    let at = index;
    while (visible[at]?.disabled) {
      at += by;
    }
    return visible[at] ? at : -1;
  };
  const current = visible[active]?.disabled ? enabled(0, 1) : active;
  const go = (index: number) => {
    if (index >= 0) {
      setActive(index);
    }
  };

  useEffect(() => {
    (searchable ? search.current : list.current)?.focus();
  }, [searchable]);

  // Keep the highlighted row in view while moving with the keyboard.
  useLayoutEffect(() => {
    list.current
      ?.querySelector<HTMLElement>(`[data-index="${current}"]`)
      ?.scrollIntoView({block: 'nearest'});
  }, [current]);

  const onKey = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    const last = visible.length - 1;
    const chosen = visible[current];
    if (event.key === 'ArrowDown') {
      go(enabled(current + 1, 1));
    } else if (event.key === 'ArrowUp') {
      go(enabled(current - 1, -1));
    } else if (event.key === 'Home') {
      go(enabled(0, 1));
    } else if (event.key === 'End') {
      go(enabled(last, -1));
    } else if (event.key === 'Enter') {
      if (chosen) {
        onChoose(chosen);
      }
    } else if (event.key === 'Escape') {
      onClose(true);
    } else if (event.key === 'Tab' && closeOnTab) {
      onClose(false);
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  let lastGroup: string | undefined;
  return (
    <div className="dd-options" onKeyDown={onKey}>
      {searchable && (
        <input
          ref={search}
          className="dd-search bg-surface text-ink"
          aria-label={searchLabel}
          placeholder={searchLabel}
          value={query}
          onChange={event => {
            setQuery(event.target.value);
            setActive(0);
          }}
          aria-controls={id}
          aria-activedescendant={
            visible[current] ? `${id}-${current}` : undefined
          }
        />
      )}
      {note && <p className="m-0 px-2.5 py-1.5 text-sm text-ink-3">{note}</p>}
      <div
        ref={list}
        id={id}
        role="listbox"
        aria-label={label}
        tabIndex={-1}
        className="dd-list"
        aria-activedescendant={
          visible[current] ? `${id}-${current}` : undefined
        }
      >
        {visible.map((option, index) => {
          const heading =
            option.group && option.group !== lastGroup
              ? option.group
              : undefined;
          lastGroup = option.group;
          const isSelected = option.value === value;
          return (
            <div key={option.value} role="presentation">
              {heading && <div className="dd-group">{heading}</div>}
              <div
                id={`${id}-${index}`}
                data-index={index}
                role="option"
                aria-selected={isSelected}
                aria-disabled={option.disabled}
                title={option.title}
                className={`dd-option ${index === current ? 'active' : ''} ${option.disabled ? 'cursor-default text-ink-4' : ''}`}
                onMouseMove={() =>
                  !option.disabled && index !== current && setActive(index)
                }
                onMouseDown={event => event.preventDefault()}
                onClick={() => !option.disabled && onChoose(option)}
              >
                <span className="dd-check">
                  {isSelected ? <CheckIcon /> : option.icon}
                </span>
                <span className="dd-label ellipsis">
                  {option.content ?? option.label}
                  {option.description && (
                    <span className="dd-desc">{option.description}</span>
                  )}
                </span>
                {option.hint && <span className="dd-hint">{option.hint}</span>}
              </div>
            </div>
          );
        })}
        {!visible.length && (
          <div className="dd-empty">{t('Nothing matches')}</div>
        )}
      </div>
    </div>
  );
}

/**
 * A select replacement: a button that opens a list of options. Opens upward when
 * there is no room below, filters with a search box when the list is long, and
 * works with the keyboard (arrows, Enter, Escape, Home, End).
 */
export function Dropdown({
  value,
  options,
  onChange,
  label,
  variant = 'soft',
  align = 'left',
  placeholder = t('Choose…'),
  searchThreshold = 9,
  icon,
}: {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  /** Accessible name, also shown as the trigger's tooltip. */
  label: string;
  /** "ghost" is transparent until hovered, for the composer; "soft" is a filled control for forms. */
  variant?: 'ghost' | 'soft';
  align?: 'left' | 'right';
  placeholder?: string;
  /** Show a search box when there are at least this many options. */
  searchThreshold?: number;
  icon?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<'up' | 'down'>('down');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = options.find(option => option.value === value);

  const show = () => {
    setPlacement(menuPlacement(trigger.current));
    setOpen(true);
  };

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };

  const choose = (option: DropdownOption) => {
    close();
    if (option.value !== value) onChange(option.value);
  };

  // Close on a click anywhere else.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div
      ref={root}
      className={`dd ${variant === 'ghost' ? 'dd-ghost' : 'dd-soft'} ${open ? 'open' : ''}`}
    >
      <button
        ref={trigger}
        type="button"
        className="dd-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${selected?.label ?? placeholder}`}
        title={label}
        onClick={() => (open ? close() : show())}
        onKeyDown={event => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault();
            show();
          }
        }}
      >
        {icon}
        <span className="dd-value">{selected?.label ?? placeholder}</span>
        <CaretIcon />
      </button>
      {open && (
        <div className={`dd-menu ${placement} ${align}`}>
          <OptionList
            value={value}
            options={options}
            label={label}
            searchThreshold={searchThreshold}
            onChoose={choose}
            onClose={close}
          />
        </div>
      )}
    </div>
  );
}
