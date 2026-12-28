import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {CloseIcon, MoreIcon, PlusIcon} from '../icons.tsx';
import {moveTab} from '../panels.ts';
import {closePanelTabs, setPanelOrder} from '../store.ts';
import {ContextMenu, type MenuEntry} from './ContextMenu.tsx';
import {keyCombo} from '../platform.ts';
import {t} from '../i18n.tsx';

/** One tab in the panel's strip. */
export interface TabSpec {
  /** A view's name, or a file's `fileTabKey`. */
  key: string;
  name: string;
  /** The whole path or address, on hover. */
  title?: string;
  icon: ReactNode;
  /** A file's name, in the code font. */
  mono?: boolean;
  /** A count after the name, such as Source Control's changed files. */
  badge?: number;
  /** A dot after the name, such as how the services are doing. */
  mark?: ReactNode;
  current: boolean;
  select: () => void;
  /** Review stays while there are edits. */
  closable: boolean;
  /** What else its right-click menu offers. */
  menu?: MenuEntry[];
}

/** With more tabs than this, those not showing share what is left evenly, and drop to their icon when it is little. */
const ROOMY = 4;

/** A drag moves a tab once the pointer has gone this far, so a click never does. */
const DRAG_START = 4;

/**
 * The side panel's tabs: the current one is a card, with its menu and close buttons, and the rest are an icon and a
 * name. A tab is picked on press, dragged to move it, closed by its button, a middle click or Delete, and its ⋯ or a
 * right click offers Close, Close others and Close tabs to the right. The arrows move between tabs. They fit their
 * names, then shrink, to their icon when there are many; past that the strip scrolls, keeping the current tab in
 * view. The + button opens a New tab.
 */
export function PanelTabs({
  path,
  tabs,
  newTab,
}: {
  path: string;
  tabs: TabSpec[];
  newTab: () => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    key: string;
    startX: number;
    grab: number;
    left: number;
    moved: boolean;
    el: HTMLElement;
  }>(undefined);
  const [dragging, setDragging] = useState<string>();
  const [menu, setMenu] = useState<{x: number; y: number; key: string}>();
  // A click on ⋯ closes its menu on mousedown; the click that follows must not open it again.
  const menuClosed = useRef(0);
  const current = tabs.find(tab => tab.current)?.key;
  const crowded = tabs.length > ROOMY;
  const order = tabs.map(tab => tab.key).join('\n');

  useEffect(() => {
    strip.current
      ?.querySelector<HTMLElement>('.panel-tab[aria-current="true"]')
      ?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  }, [current]);

  // The dragged tab follows the pointer from wherever the new order puts it.
  useLayoutEffect(() => {
    const d = drag.current;
    if (d?.moved) {
      d.el.style.transform = `translateX(${d.left - d.el.offsetLeft}px)`;
    }
  }, [order]);

  const close = (keys: string[]) => closePanelTabs(path, keys);
  const closable = (list: TabSpec[]) =>
    list.filter(tab => tab.closable).map(tab => tab.key);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>, tab: TabSpec) => {
    if (
      event.button !== 0 ||
      (event.target instanceof Element &&
        event.target.closest('[data-tab-tool]'))
    ) {
      return;
    }
    if (!tab.current) {
      tab.select();
    }
    const el = event.currentTarget;
    drag.current = {
      key: tab.key,
      startX: event.clientX,
      grab: event.clientX - el.getBoundingClientRect().left,
      left: el.offsetLeft,
      moved: false,
      el,
    };
    el.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const box = strip.current;
    if (
      !d ||
      !box ||
      (!d.moved && Math.abs(event.clientX - d.startX) < DRAG_START)
    ) {
      return;
    }
    if (!d.moved) {
      d.moved = true;
      setDragging(d.key);
    }
    const rect = box.getBoundingClientRect();
    const width = d.el.offsetWidth;
    d.left = Math.max(
      0,
      Math.min(
        event.clientX - d.grab - rect.left + box.scrollLeft,
        box.scrollWidth - width,
      ),
    );
    d.el.style.transform = `translateX(${d.left - d.el.offsetLeft}px)`;
    // Where the pointer is decides the place, as in a browser, whatever the tab's width does on becoming current.
    const at = event.clientX - rect.left + box.scrollLeft;
    const els = [...box.querySelectorAll<HTMLElement>('.panel-tab')];
    const index = els.filter(
      el => el !== d.el && el.offsetLeft + el.offsetWidth / 2 < at,
    ).length;
    const keys = els.map(el => el.dataset.key!);
    const next = moveTab(keys, d.key, index);
    if (next.join('\n') !== keys.join('\n')) {
      setPanelOrder(path, next);
    }
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = undefined;
    if (!d?.moved) {
      return;
    }
    d.el.style.transform = '';
    setDragging(undefined);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
        '.panel-tab-name',
      ),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) {
      return;
    }
    const go = (index: number) => {
      const next = (index + tabs.length) % tabs.length;
      tabs[next].select();
      buttons[next]?.focus();
    };
    if (event.key === 'ArrowRight') {
      go(at + 1);
    } else if (event.key === 'ArrowLeft') {
      go(at - 1);
    } else if (event.key === 'Home') {
      go(0);
    } else if (event.key === 'End') {
      go(tabs.length - 1);
    } else if (event.key === 'Delete' && tabs[at]?.closable) {
      close([tabs[at].key]);
    } else {
      return;
    }
    event.preventDefault();
  };

  const tabMenu = (key: string): MenuEntry[] => {
    const at = tabs.findIndex(tab => tab.key === key);
    const tab = tabs[at];
    if (!tab) {
      return [];
    }
    const others = closable(tabs.filter(other => other.key !== key));
    const right = closable(tabs.slice(at + 1));
    const entries: MenuEntry[] = [
      {
        label: t('Close'),
        hint: t('Middle-click'),
        disabled: !tab.closable,
        onSelect: () => close([key]),
      },
      {
        label: t('Close others'),
        disabled: !others.length,
        onSelect: () => close(others),
      },
      {
        label: t('Close tabs to the right'),
        disabled: !right.length,
        onSelect: () => close(right),
      },
    ];
    return tab.menu?.length ? [...entries, 'separator', ...tab.menu] : entries;
  };
  const newTabTitle = `${t('New tab')} (${keyCombo(['⌘', 'T'])})`;

  return (
    <>
      <div
        ref={strip}
        className={`panel-tabs items-center gap-0.5${dragging ? ' is-dragging' : ''}`}
        role="tablist"
        aria-label={t('Panel views')}
        onKeyDown={onKeyDown}
      >
        {tabs.map(tab => (
          <div
            key={tab.key}
            data-key={tab.key}
            className={`panel-tab h-9 max-w-60 ${tab.current ? 'flex-none rounded-xl border border-solid border-edge bg-surface' : crowded ? '@container' : 'basis-auto'} ${dragging === tab.key ? 'dragging' : ''}`}
            aria-current={tab.current}
            title={tab.title ?? tab.name}
            onPointerDown={event => onPointerDown(event, tab)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onAuxClick={event => {
              if (event.button !== 1) {
                return;
              }
              event.preventDefault();
              if (tab.closable) {
                close([tab.key]);
              }
            }}
            onContextMenu={event => {
              event.preventDefault();
              setMenu({x: event.clientX, y: event.clientY, key: tab.key});
            }}
          >
            <div className="panel-tab-box rounded-xl">
              <button
                type="button"
                role="tab"
                aria-selected={tab.current}
                tabIndex={tab.current ? 0 : -1}
                className="panel-tab-name"
                onClick={tab.select}
              >
                <span className="panel-tab-icon">{tab.icon}</span>
                <span
                  className={`panel-tab-label ellipsis${tab.mono ? ' mono' : ''}`}
                >
                  {tab.name}
                </span>
                {tab.badge ? (
                  <span className="panel-tab-badge">{tab.badge}</span>
                ) : null}
                {tab.mark}
              </button>
              {tab.current && (
                <button
                  type="button"
                  className="grid size-6 flex-none place-items-center rounded-md border-0 bg-transparent p-0 text-ink-2 hover:bg-tab hover:text-ink"
                  data-tab-tool
                  aria-label={t('More')}
                  title={t('More')}
                  aria-haspopup="menu"
                  aria-expanded={menu?.key === tab.key}
                  onClick={event => {
                    if (Date.now() - menuClosed.current < 300) {
                      return;
                    }
                    const rect = event.currentTarget.getBoundingClientRect();
                    setMenu({x: rect.left, y: rect.bottom + 6, key: tab.key});
                  }}
                >
                  <MoreIcon size={14} />
                </button>
              )}
              {tab.closable && (
                <button
                  type="button"
                  className="panel-tab-close size-6 rounded-md"
                  data-tab-tool
                  tabIndex={-1}
                  aria-label={t('Close {name}', {name: tab.name})}
                  title={t('Close')}
                  onClick={() => close([tab.key])}
                >
                  <CloseIcon size={12} width={2.2} />
                </button>
              )}
            </div>
          </div>
        ))}
        <button
          type="button"
          className="panel-new-tab ml-1"
          aria-label={t('New tab')}
          title={newTabTitle}
          onClick={newTab}
        >
          <PlusIcon size={14} />
        </button>
      </div>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={tabs.find(tab => tab.key === menu.key)?.name ?? ''}
          entries={tabMenu(menu.key)}
          onClose={() => {
            menuClosed.current = Date.now();
            setMenu(undefined);
          }}
        />
      )}
    </>
  );
}
