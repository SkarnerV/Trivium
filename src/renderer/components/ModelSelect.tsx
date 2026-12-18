import {type CSSProperties, useRef, useState} from 'react';
import type {ModelOption} from '../../shared/protocol.ts';
import {useStore} from '../store.ts';
import {useMenu} from '../hooks.ts';
import {
  Dropdown,
  type DropdownOption,
  menuPlacement,
  OptionList,
} from './Dropdown.tsx';
import {t} from '../i18n.tsx';

const EFFORT_LABELS: Record<string, string> = {
  off: 'No thinking',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
};

const effortLabel = (level: string) =>
  EFFORT_LABELS[level] ? t(EFFORT_LABELS[level]) : level;

function levelsOf(model: ModelOption | undefined): string[] {
  return model?.reasoning && model.thinkingLevels.length
    ? model.thinkingLevels
    : [];
}

/** The level to keep when switching models: the current one if the new model has it, else a sensible middle. */
function levelFor(
  model: ModelOption | undefined,
  current: string | undefined,
): string {
  const levels = levelsOf(model);
  if (!levels.length) return 'off';
  if (current && levels.includes(current)) return current;
  return levels.includes('medium') ? 'medium' : levels[levels.length - 1]!;
}

function modelOptions(
  models: ModelOption[],
  value: string | undefined,
  emptyLabel?: string,
  providerField: 'group' | 'hint' = 'group',
): DropdownOption[] {
  const known = models.some(m => m.key === value);
  return [
    ...(emptyLabel !== undefined ? [{value: '', label: emptyLabel}] : []),
    ...(value && !known
      ? [
          {
            value,
            label: t('{model} (unavailable)', {
              model: value.split('/').pop() ?? value,
            }),
          },
        ]
      : []),
    ...models.map(m => ({
      value: m.key,
      label: m.name,
      [providerField]: m.provider,
    })),
  ];
}

/**
 * Model and thinking effort as two separate dropdowns, for forms. The effort
 * dropdown only appears for models that can think.
 */
export function ModelSelect({
  value,
  level,
  emptyLabel,
  variant = 'soft',
  align = 'right',
  onChange,
}: {
  value?: string;
  level?: string;
  /** Offers a "no choice" entry with this label, such as "pi's default". */
  emptyLabel?: string;
  variant?: 'ghost' | 'soft';
  align?: 'left' | 'right';
  onChange: (key: string | undefined, level: string) => void;
}) {
  const models = useStore(s => s.models);
  const model = models.find(m => m.key === value);
  const levels = levelsOf(model);
  const effort = levels.includes(level ?? '') ? level! : levelFor(model, level);
  return (
    <div className="model-select">
      <Dropdown
        label={t('Model')}
        value={value ?? ''}
        options={modelOptions(models, value, emptyLabel)}
        variant={variant}
        align={align}
        placeholder={emptyLabel ?? t('Choose a model')}
        onChange={key => {
          const next = models.find(m => m.key === key);
          onChange(key || undefined, levelFor(next, level));
        }}
      />
      {levels.length > 0 && (
        <Dropdown
          label={t('Thinking effort')}
          value={effort}
          options={levels.map(l => ({value: l, label: effortLabel(l)}))}
          variant={variant}
          align={align}
          onChange={next => onChange(value, next)}
        />
      )}
    </div>
  );
}

/** Search models and adjust the active model's thinking effort in one menu. */
export function ModelMenu({
  value,
  level,
  onChange,
}: {
  value?: string;
  level?: string;
  onChange: (key: string, level: string) => void;
}) {
  const models = useStore(s => s.models);
  const model = models.find(m => m.key === value);
  const levels = levelsOf(model);
  const effort = levels.includes(level ?? '') ? level! : levelFor(model, level);
  const {open, setOpen, root} = useMenu();
  const [placement, setPlacement] = useState<'up' | 'down'>('up');
  const trigger = useRef<HTMLButtonElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const name =
    model?.name ?? (value ? value.split('/').pop()! : t('Choose a model'));

  const show = () => {
    setPlacement(menuPlacement(trigger.current));
    setOpen(true);
  };

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) {
      trigger.current?.focus();
    }
  };

  const chooseModel = (key: string) => {
    if (key !== value) {
      const next = models.find(m => m.key === key);
      onChange(key, levelFor(next, level));
    }
    close();
  };

  const index = Math.max(0, levels.indexOf(effort));
  const last = levels.length - 1;
  return (
    <div ref={root} className={`dd dd-ghost model-menu${open ? ' open' : ''}`}>
      <button
        ref={trigger}
        type="button"
        className="dd-trigger min-h-7 gap-1.5 text-base text-ink hover:bg-tray aria-expanded:bg-tray"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          levels.length
            ? t('Model: {model}, thinking: {effort}', {
                model: name,
                effort: effortLabel(effort),
              })
            : t('Model: {model}', {model: name})
        }
        title={t('Model and thinking effort')}
        onClick={() => (open ? close() : show())}
      >
        <span className="dd-value">{name}</span>
        {levels.length > 0 && (
          <span className="text-muted @max-sm:hidden">
            {effort === 'off' ? t('Off') : effortLabel(effort)}
          </span>
        )}
      </button>
      {open && (
        <div
          className={`dd-menu right max-h-80 w-76 @max-sm:w-60 ${placement}`}
          role="dialog"
          aria-label={t('Model and thinking effort')}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) {
              return;
            }
            if (
              event.key === 'Escape' ||
              (event.key === 'Enter' && event.target === slider.current)
            ) {
              event.preventDefault();
              close();
            }
          }}
        >
          <OptionList
            value={value ?? ''}
            options={modelOptions(models, value, undefined, 'hint')}
            label={t('Model')}
            searchThreshold={1}
            searchLabel={t('Search models or providers')}
            closeOnTab={false}
            onChoose={option => chooseModel(option.value)}
            onClose={close}
          />
          {levels.length > 0 && (
            <div className="mm-effort-pane">
              <div className="flex w-full justify-between text-sm text-muted">
                {t('Thinking effort')}
                <span className="font-medium text-accent-text">
                  {effortLabel(effort)}
                </span>
              </div>
              <div
                className="mm-scale"
                style={{'--mm-fill': last ? index / last : 0} as CSSProperties}
              >
                <div className="mm-ticks" aria-hidden="true">
                  {levels.map((l, i) => (
                    <span key={l} className={i <= index ? 'on' : ''} />
                  ))}
                </div>
                <input
                  ref={slider}
                  type="range"
                  min={0}
                  max={last}
                  step={1}
                  value={index}
                  aria-label={t('Thinking effort')}
                  aria-valuetext={effortLabel(effort)}
                  onChange={event =>
                    onChange(value!, levels[Number(event.target.value)]!)
                  }
                />
              </div>
              <div className="mm-ends" aria-hidden="true">
                <span>{effortLabel(levels[0]!)}</span>
                <span>{effortLabel(levels[last]!)}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
