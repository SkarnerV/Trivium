import {
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  useLayoutEffect,
  useRef,
} from 'react';
import type {SlashCommand} from '../../shared/protocol.ts';
import {useMenu} from '../hooks.ts';
import {
  BookIcon,
  CheckIcon,
  PaperclipIcon,
  PlugIcon,
  PlusIcon,
  TerminalIcon,
} from '../icons.tsx';
import {commandKey, keyCombo} from '../platform.ts';
import {t} from '../i18n.tsx';
import {applyStyleVars} from '../ui/style-vars.ts';
import {useCommands} from './CommandMenu.tsx';

interface AddItem {
  group: string;
  label: string;
  icon: ReactNode;
  hint?: string;
  shortcut?: string;
  selected?: boolean;
  choose: () => void;
}

const order: Record<SlashCommand['source'], number> = {
  extension: 0,
  skill: 1,
  trivium: 2,
  prompt: 2,
  agent: 2,
};

interface AddMenuProps {
  pick: () => void;
  items: AddItem[];
  commands?: {
    path: string;
    dismiss: () => void;
    insert: (name: string) => void;
  };
}

/** The panel is anchored to the composer so it spans the editor even in a split. */
export function AddMenu({pick, items, commands}: AddMenuProps) {
  const {open, setOpen, root} = useMenu();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const list = useCommands(open ? commands?.path : undefined);

  useLayoutEffect(() => {
    const menu = panel.current;
    const box = menu?.offsetParent;
    if (!menu || !box) {
      return;
    }
    const fit = () => {
      const available = box.getBoundingClientRect().top - 56;
      applyStyleVars(menu, {
        '--add-height': `${Math.max(56, Math.min(320, available))}px`,
      });
    };
    fit();
    menu.querySelector('button')?.focus({preventScroll: true});
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open]);

  const rows: AddItem[] = [
    {
      group: t('Add'),
      label: t('Attach files or images'),
      icon: <PaperclipIcon />,
      shortcut: keyCombo(['⌘', 'U']),
      choose: pick,
    },
    ...items,
  ];
  if (commands && open) {
    for (const command of list.toSorted(
      (a, b) => order[a.source] - order[b.source],
    )) {
      const skill = command.source === 'skill';
      const extension = command.source === 'extension';
      rows.push({
        group: skill
          ? t('Skills')
          : extension
            ? t('Extensions')
            : t('Commands'),
        label: skill ? command.name.replace(/^skill:/, '') : `/${command.name}`,
        icon: skill ? (
          <BookIcon />
        ) : extension ? (
          <PlugIcon />
        ) : (
          <TerminalIcon />
        ),
        hint: command.description,
        choose: () => commands.insert(command.name),
      });
    }
  }

  const show = () => {
    commands?.dismiss();
    setOpen(true);
  };

  const onKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const buttons = panel.current?.querySelectorAll('button');
    if (!buttons) {
      return;
    }
    const count = buttons.length;
    if (event.key === 'u' && commandKey(event) && !event.altKey) {
      event.preventDefault();
      buttons[0]?.click();
      return;
    }
    switch (event.key) {
      case 'Enter':
        // Let the focused item handle Enter without starting a new session.
        event.stopPropagation();
        return;
      case 'Escape':
        setOpen(false);
        trigger.current?.focus();
        break;
      case 'ArrowDown':
        buttons[(index + 1) % count]?.focus();
        break;
      case 'ArrowUp':
        buttons[(index + count - 1) % count]?.focus();
        break;
      case 'Home':
        buttons[0]?.focus();
        break;
      case 'End':
        buttons[count - 1]?.focus();
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div ref={root} className="flex shrink-0">
      <button
        ref={trigger}
        type="button"
        className="-ml-1 grid size-7 place-items-center rounded-full border-0 bg-transparent p-0 text-ink hover:bg-tray aria-expanded:bg-tray"
        aria-label={t('Add to message')}
        title={t('Add to message')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            show();
          }
        }}
      >
        <PlusIcon size={18} />
      </button>
      {open && (
        <div
          ref={panel}
          role="menu"
          aria-label={t('Add to message')}
          className="absolute -inset-x-px bottom-full z-dropdown mb-1 max-h-(--add-height) overflow-y-auto overscroll-contain rounded-2xl border border-solid border-edge bg-surface p-1.5 text-base text-ink-2"
        >
          {rows.map((row, index) => (
            <Fragment key={`${row.group}:${row.shortcut ?? row.label}`}>
              {row.group !== rows[index - 1]?.group && (
                <div
                  role="presentation"
                  className="px-2 pt-2 pb-1 text-muted first:pt-1"
                >
                  {row.group}
                </div>
              )}
              <button
                type="button"
                role={row.selected === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={row.selected}
                tabIndex={-1}
                className="flex min-h-7 w-full items-center gap-2 rounded-xl border-0 bg-transparent px-2 py-1 text-left hover:bg-tray focus-visible:bg-tray"
                title={row.hint}
                onKeyDown={event => onKeyDown(event, index)}
                onClick={() => {
                  setOpen(false);
                  trigger.current?.focus();
                  row.choose();
                }}
              >
                <span className="flex shrink-0">{row.icon}</span>
                <span className="truncate">{row.label}</span>
                {row.hint && (
                  <span className="min-w-0 flex-1 truncate text-ink-4">
                    {row.hint}
                  </span>
                )}
                {row.shortcut && (
                  <kbd className="ml-auto rounded-full bg-tray px-1.5 font-sans text-sm">
                    {row.shortcut}
                  </kbd>
                )}
                {row.selected && (
                  <span className="ml-auto flex shrink-0 text-accent-text">
                    <CheckIcon />
                  </span>
                )}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
