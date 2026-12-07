/**
 * How the browser tool reads a page: a script installed in a world of its own in the page, which the page's scripts
 * can't see, walks the DOM into a tree of what a person can read and use, and names each element the agent can act
 * on with a ref. The tree comes back as JSON and is written out here, as indented lines.
 */

/** One thing on the page, as the snapshot shows it. */
export interface SnapNode {
  role: string;
  name?: string;
  /** For elements the agent can act on: what to pass as `ref`. */
  ref?: string;
  value?: string;
  /** A link's address, or a frame's. */
  url?: string;
  level?: number;
  checked?: boolean | 'mixed';
  disabled?: boolean;
  expanded?: boolean;
  selected?: boolean;
  pressed?: boolean;
  focused?: boolean;
  /** Why its content isn't shown, such as a frame from another origin. */
  note?: string;
  /**
   * An input a sign-in goes into: a password, an email, or one marked for a username. Never printed; it tells the
   * browser tool when to mention the user's saved sign-ins.
   */
  signIn?: boolean;
  children?: SnapNode[];
}

/** What `snapshot()` in the page returns. */
export interface PageSnapshot {
  url: string;
  title: string;
  tree: SnapNode[];
  /** The number the next new ref takes, so refs stay unique in the tab when its next document starts counting. */
  next: number;
  /** The window's scroll position and size, and the page's. */
  scroll: {
    x: number;
    y: number;
    width: number;
    height: number;
    pageWidth: number;
    pageHeight: number;
  };
}

function quote(text: string): string {
  return JSON.stringify(text);
}

/** One node as a line: its role, its name in quotes, then its state in brackets. */
export function nodeLine(node: SnapNode): string {
  if (node.role === 'text') return `text: ${node.name ?? ''}`;
  const parts = [node.role];
  if (node.name) parts.push(quote(node.name));
  const state: string[] = [];
  if (node.ref) state.push(`ref=${node.ref}`);
  if (node.level) state.push(`level=${node.level}`);
  if (node.checked !== undefined)
    state.push(
      node.checked === 'mixed'
        ? 'checked=mixed'
        : node.checked
          ? 'checked'
          : 'unchecked',
    );
  if (node.selected) state.push('selected');
  if (node.pressed) state.push('pressed');
  if (node.expanded !== undefined)
    state.push(node.expanded ? 'expanded' : 'collapsed');
  if (node.disabled) state.push('disabled');
  if (node.focused) state.push('focused');
  if (state.length) parts.push(`[${state.join(', ')}]`);
  let line = parts.join(' ');
  if (node.value !== undefined) line += `: ${quote(node.value)}`;
  if (node.url) line += ` -> ${node.url}`;
  if (node.note) line += ` (${node.note})`;
  return line;
}

/**
 * The tree as indented lines, `- role "name" [ref=e4]`, at most `limit` characters; the end is cut at a whole line
 * and says so.
 */
export function formatSnapshot(
  tree: SnapNode[],
  limit = 40_000,
): {text: string; cut: boolean} {
  const lines: string[] = [];
  let size = 0;
  let cut = false;
  const walk = (nodes: SnapNode[], depth: number): void => {
    for (const node of nodes) {
      if (cut) return;
      const line = `${'  '.repeat(depth)}- ${nodeLine(node)}`;
      if (size + line.length + 1 > limit) {
        cut = true;
        return;
      }
      lines.push(line);
      size += line.length + 1;
      if (node.children?.length) walk(node.children, depth + 1);
    }
  };
  walk(tree, 0);
  return {text: lines.join('\n'), cut};
}

/** The page's address and title, then its tree, as the tool returns it. */
export function describeSnapshot(page: PageSnapshot, limit = 40_000): string {
  const {text, cut} = formatSnapshot(page.tree, limit);
  const {scroll} = page;
  const below = Math.max(0, scroll.pageHeight - scroll.y - scroll.height);
  const lines = [
    `Page: ${page.title || '(no title)'}`,
    `URL: ${page.url}`,
    `Viewport ${scroll.width}×${scroll.height}, scrolled to ${Math.round(scroll.y)} of ${scroll.pageHeight}${below > 0 ? ` (${Math.round(below)}px more below)` : ''}`,
    '',
    text || '(the page shows nothing)',
  ];
  if (cut)
    lines.push(
      `[Snapshot cut at ${limit} characters. Scroll, or use evaluate to read a part of the page.]`,
    );
  return lines.join('\n');
}

/**
 * The script installed in the page's isolated world. It defines `globalThis.__trivium` with what the tool calls:
 * snapshot, point, rect, inputType, focus, select and setValue. It must not use anything outside itself: it is sent as text.
 */
function install(start: number): void {
  const g = globalThis as unknown as {__trivium?: unknown};
  if (g.__trivium) return;

  const byRef = new Map<string, WeakRef<Element>>();
  const refOf = new WeakMap<Element, string>();
  let next = start - 1;

  const INTERACTIVE = new Set([
    'link',
    'button',
    'checkbox',
    'radio',
    'textbox',
    'searchbox',
    'combobox',
    'listbox',
    'option',
    'slider',
    'spinbutton',
    'switch',
    'tab',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'treeitem',
    'file',
    'clickable',
  ]);
  // Roles whose name is their text, so their content isn't listed again under them.
  const NAMED_BY_CONTENT = new Set([
    'link',
    'button',
    'heading',
    'option',
    'tab',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'treeitem',
    'checkbox',
    'radio',
    'switch',
    'clickable',
    'columnheader',
    'rowheader',
    'img',
    'textbox',
    'searchbox',
    'spinbutton',
    'slider',
    'file',
  ]);
  const SKIP = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEMPLATE',
    'HEAD',
    'META',
    'LINK',
    'TITLE',
  ]);
  const LANDMARK: Record<string, string> = {
    NAV: 'navigation',
    MAIN: 'main',
    ASIDE: 'complementary',
    FORM: 'form',
    DIALOG: 'dialog',
    TABLE: 'table',
    THEAD: 'rowgroup',
    TBODY: 'rowgroup',
    TFOOT: 'rowgroup',
    TR: 'row',
    TH: 'columnheader',
    TD: 'cell',
    UL: 'list',
    OL: 'list',
    LI: 'listitem',
    FIELDSET: 'group',
    DETAILS: 'group',
    SUMMARY: 'button',
    ARTICLE: 'article',
    PROGRESS: 'progressbar',
    METER: 'meter',
    LABEL: '',
    HR: 'separator',
  };

  const collapse = (text: string, max = 160): string => {
    const plain = text.replace(/\s+/g, ' ').trim();
    return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
  };

  const refFor = (el: Element): string => {
    let ref = refOf.get(el);
    if (!ref) {
      ref = `e${++next}`;
      refOf.set(el, ref);
    }
    byRef.set(ref, new WeakRef(el));
    return ref;
  };

  const hidden = (el: Element): boolean => {
    if (el.getAttribute('aria-hidden') === 'true' || (el as HTMLElement).hidden)
      return true;
    const style = getComputedStyle(el);
    return (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse'
    );
  };

  const roleOf = (el: Element): string => {
    const explicit = el.getAttribute('role')?.trim().split(/\s+/)[0];
    if (
      explicit &&
      explicit !== 'presentation' &&
      explicit !== 'none' &&
      explicit !== 'generic'
    )
      return explicit;
    const tag = el.tagName;
    if (tag === 'A') return el.hasAttribute('href') ? 'link' : '';
    if (tag === 'BUTTON') return 'button';
    if (tag === 'INPUT') {
      const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
      if (type === 'hidden') return '';
      if (
        type === 'button' ||
        type === 'submit' ||
        type === 'reset' ||
        type === 'image'
      )
        return 'button';
      if (type === 'checkbox')
        return el.getAttribute('role') === 'switch' ? 'switch' : 'checkbox';
      if (type === 'radio') return 'radio';
      if (type === 'range') return 'slider';
      if (type === 'number') return 'spinbutton';
      if (type === 'search') return 'searchbox';
      if (type === 'file') return 'file';
      return 'textbox';
    }
    if (tag === 'TEXTAREA') return 'textbox';
    if (tag === 'SELECT')
      return (el as HTMLSelectElement).multiple ||
        (el as HTMLSelectElement).size > 1
        ? 'listbox'
        : 'combobox';
    if (tag === 'OPTION') return 'option';
    if (tag === 'IMG') return el.getAttribute('alt') ? 'img' : '';
    if (/^H[1-6]$/.test(tag)) return 'heading';
    if (tag === 'IFRAME' || tag === 'FRAME') return 'iframe';
    if (tag === 'svg' || tag === 'SVG')
      return el.getAttribute('aria-label') || el.querySelector(':scope > title')
        ? 'img'
        : '';
    if (
      (el as HTMLElement).isContentEditable &&
      el.getAttribute('contenteditable') !== null
    )
      return 'textbox';
    if (tag in LANDMARK) return LANDMARK[tag]!;
    if (tag === 'HEADER' && !el.closest('article, section, main'))
      return 'banner';
    if (tag === 'FOOTER' && !el.closest('article, section, main'))
      return 'contentinfo';
    // A div or span a framework made clickable: a pointer cursor its parent doesn't have, or a tabindex.
    const html = el as HTMLElement;
    if (html.tabIndex >= 0 && el.hasAttribute('tabindex')) return 'clickable';
    if (el.hasAttribute('onclick')) return 'clickable';
    const cursor = getComputedStyle(el).cursor;
    if (
      cursor === 'pointer' &&
      (!el.parentElement ||
        getComputedStyle(el.parentElement).cursor !== 'pointer')
    )
      return 'clickable';
    return '';
  };

  const textOf = (el: Element): string =>
    collapse((el as HTMLElement).innerText ?? el.textContent ?? '');

  const labelFor = (el: Element): string => {
    const doc = el.ownerDocument;
    const id = el.getAttribute('id');
    if (id) {
      const label = doc.querySelector(`label[for="${CSS.escape(id)}"]`);
      if (label) return textOf(label);
    }
    const wrapping = el.closest('label');
    if (wrapping) {
      const copy = wrapping.cloneNode(true) as HTMLElement;
      copy
        .querySelectorAll('input, select, textarea')
        .forEach(control => control.remove());
      return collapse(copy.textContent ?? '');
    }
    return '';
  };

  const nameOf = (el: Element, role: string): string => {
    const doc = el.ownerDocument;
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const text = labelledBy
        .split(/\s+/)
        .map(id => doc.getElementById(id))
        .filter(Boolean)
        .map(other => textOf(other!))
        .join(' ');
      if (text.trim()) return collapse(text);
    }
    const aria = el.getAttribute('aria-label');
    if (aria?.trim()) return collapse(aria);
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      const type = (el as HTMLInputElement).type;
      if (
        tag === 'INPUT' &&
        (type === 'submit' || type === 'reset' || type === 'button')
      )
        return collapse((el as HTMLInputElement).value || type);
      if (tag === 'INPUT' && type === 'image')
        return collapse(el.getAttribute('alt') ?? '');
      return (
        labelFor(el) ||
        collapse(el.getAttribute('title') ?? '') ||
        collapse(el.getAttribute('placeholder') ?? '')
      );
    }
    if (tag === 'IMG') return collapse(el.getAttribute('alt') ?? '');
    if (tag === 'svg' || tag === 'SVG')
      return collapse(el.querySelector(':scope > title')?.textContent ?? '');
    if (tag === 'IFRAME') return collapse(el.getAttribute('title') ?? '');
    if (NAMED_BY_CONTENT.has(role)) {
      const text = textOf(el);
      if (text) return text;
      const img = el.querySelector('img[alt], svg[aria-label], [aria-label]');
      if (img)
        return collapse(
          img.getAttribute('alt') ?? img.getAttribute('aria-label') ?? '',
        );
    }
    return collapse(el.getAttribute('title') ?? '', 100);
  };

  type Node = {
    role: string;
    name?: string;
    ref?: string;
    value?: string;
    url?: string;
    level?: number;
    checked?: boolean | 'mixed';
    disabled?: boolean;
    expanded?: boolean;
    selected?: boolean;
    pressed?: boolean;
    focused?: boolean;
    note?: string;
    signIn?: boolean;
    children?: Node[];
  };

  const stateOf = (el: Element, role: string, node: Node): void => {
    const tag = el.tagName;
    const html = el as HTMLInputElement;
    if (role === 'heading')
      node.level =
        Number(el.getAttribute('aria-level')) ||
        Number(tag.slice(1)) ||
        undefined;
    if (role === 'link') {
      const href = el.getAttribute('href');
      if (href && !href.startsWith('javascript:'))
        node.url = href.length > 120 ? `${href.slice(0, 119)}…` : href;
    }
    if (tag === 'INPUT' && (html.type === 'checkbox' || html.type === 'radio'))
      node.checked = html.indeterminate ? 'mixed' : html.checked;
    else if (el.hasAttribute('aria-checked')) {
      const value = el.getAttribute('aria-checked');
      node.checked = value === 'mixed' ? 'mixed' : value === 'true';
    }
    if (
      tag === 'INPUT' &&
      ![
        'checkbox',
        'radio',
        'button',
        'submit',
        'reset',
        'image',
        'file',
      ].includes(html.type)
    ) {
      node.value =
        html.type === 'password'
          ? '•'.repeat(Math.min(html.value.length, 12))
          : html.value;
      if (
        html.type === 'password' ||
        html.type === 'email' ||
        /username|email/.test(html.autocomplete)
      ) {
        node.signIn = true;
      }
    } else if (tag === 'TEXTAREA')
      node.value = collapse((el as HTMLTextAreaElement).value, 300);
    else if (tag === 'SELECT') {
      const chosen = [...(el as HTMLSelectElement).selectedOptions].map(
        option => collapse(option.label || option.text),
      );
      node.value = chosen.join(', ');
    } else if (role === 'textbox' && (el as HTMLElement).isContentEditable)
      node.value = collapse((el as HTMLElement).innerText, 300);
    if (tag === 'OPTION') node.selected = (el as HTMLOptionElement).selected;
    else if (el.getAttribute('aria-selected') === 'true') node.selected = true;
    if (el.getAttribute('aria-pressed') === 'true') node.pressed = true;
    const expanded = el.getAttribute('aria-expanded');
    if (expanded === 'true' || expanded === 'false')
      node.expanded = expanded === 'true';
    if (tag === 'DETAILS') node.expanded = (el as HTMLDetailsElement).open;
    if (
      (el as HTMLButtonElement).disabled ||
      el.getAttribute('aria-disabled') === 'true'
    )
      node.disabled = true;
    if (el.ownerDocument.activeElement === el && el !== el.ownerDocument.body)
      node.focused = true;
  };

  /** The nodes for a DOM node's children: shadow content first, slotted content where its slots are. */
  const childNodesOf = (node: globalThis.Node): globalThis.Node[] => {
    const el = node as Element;
    if (el.shadowRoot) return [...el.shadowRoot.childNodes];
    if (el.tagName === 'SLOT') {
      const assigned = (el as HTMLSlotElement).assignedNodes({flatten: true});
      return assigned.length ? assigned : [...el.childNodes];
    }
    return [...node.childNodes];
  };

  /** Text in a line of its own runs on with text beside it, but not across a block such as a paragraph. */
  const walkChildren = (parent: globalThis.Node): Node[] => {
    const out: Node[] = [];
    let open = false;
    const add = (node: Node, merge: boolean) => {
      const last = out.at(-1);
      if (merge && open && node.role === 'text' && last?.role === 'text')
        last.name = collapse(`${last.name} ${node.name}`, 300);
      else out.push(node);
      open = node.role === 'text';
    };
    for (const child of childNodesOf(parent)) {
      if (child.nodeType === 3) {
        const text = collapse(child.textContent ?? '', 300);
        if (text) add({role: 'text', name: text}, true);
      } else if (child.nodeType === 1) {
        const made = walk(child as Element);
        if (!made.length) continue;
        const display = getComputedStyle(child as Element).display;
        const block = !display.startsWith('inline') && display !== 'contents';
        made.forEach((node, index) => add(node, !block || index > 0));
        if (block) open = false;
      }
    }
    return out;
  };

  const walk = (el: Element): Node[] => {
    if (SKIP.has(el.tagName) || hidden(el)) return [];
    const role = roleOf(el);
    if (!role) return walkChildren(el);
    const node: Node = {role};
    const name = nameOf(el, role);
    if (name) node.name = name;
    if (
      INTERACTIVE.has(role) ||
      ((el as HTMLElement).tabIndex >= 0 && el.hasAttribute('tabindex'))
    )
      node.ref = refFor(el);
    stateOf(el, role, node);
    if (role === 'iframe') {
      const frame = el as HTMLIFrameElement;
      const src = frame.getAttribute('src');
      if (src) node.url = src;
      let doc: Document | null = null;
      try {
        doc = frame.contentDocument;
      } catch {
        doc = null;
      }
      if (doc?.body) node.children = walkChildren(doc.body);
      else node.note = "another site's frame; its content isn't shown";
      return [node];
    }
    if (el.tagName === 'SELECT') {
      node.children = [...(el as HTMLSelectElement).options].map(option => ({
        role: 'option',
        name: collapse(option.label || option.text),
        ...(option.selected ? {selected: true} : {}),
      }));
      return [node];
    }
    if (!NAMED_BY_CONTENT.has(role)) {
      const children = walkChildren(el);
      // A container whose only content is its name's text says it once.
      if (
        children.length === 1 &&
        children[0]!.role === 'text' &&
        children[0]!.name === node.name
      )
        return [node];
      if (children.length) node.children = children;
    }
    return [node];
  };

  const element = (ref: string): Element => {
    const el = byRef.get(ref)?.deref();
    if (!el)
      throw new Error(
        `No element has ref ${ref}. Take a new snapshot: the page may have changed.`,
      );
    if (!el.isConnected)
      throw new Error(
        `The element ${ref} is no longer on the page. Take a new snapshot.`,
      );
    return el;
  };

  const describe = (el: Element): string => {
    const id = el.id ? `#${el.id}` : '';
    const cls =
      typeof (el as HTMLElement).className === 'string' &&
      (el as HTMLElement).className.trim()
        ? `.${(el as HTMLElement).className.trim().split(/\s+/)[0]}`
        : '';
    const text = textOf(el).slice(0, 40);
    return `<${el.tagName.toLowerCase()}${id}${cls}>${text ? ` "${text}"` : ''}`;
  };

  /** Where an element is in the top window, in CSS pixels, adding the offsets of the frames it is in. */
  const box = (
    el: Element,
  ): {x: number; y: number; width: number; height: number} => {
    const rect = el.getBoundingClientRect();
    let x = rect.left;
    let y = rect.top;
    let win: Window | null = el.ownerDocument.defaultView;
    while (win && win.frameElement) {
      const frame = win.frameElement;
      const outer = frame.getBoundingClientRect();
      const style = getComputedStyle(frame);
      x +=
        outer.left +
        parseFloat(style.borderLeftWidth) +
        parseFloat(style.paddingLeft);
      y +=
        outer.top +
        parseFloat(style.borderTopWidth) +
        parseFloat(style.paddingTop);
      win = win.parent === win ? null : win.parent;
    }
    return {x, y, width: rect.width, height: rect.height};
  };

  g.__trivium = {
    snapshot(): unknown {
      const root = document.body ?? document.documentElement;
      const doc = document.documentElement;
      return {
        url: location.href,
        title: document.title,
        tree: root ? walkChildren(root) : [],
        next: next + 1,
        scroll: {
          x: scrollX,
          y: scrollY,
          width: innerWidth,
          height: innerHeight,
          pageWidth: Math.max(doc.scrollWidth, document.body?.scrollWidth ?? 0),
          pageHeight: Math.max(
            doc.scrollHeight,
            document.body?.scrollHeight ?? 0,
          ),
        },
      };
    },
    /** Scrolls an element into view and gives the point to click it at, and what covers that point if not itself. */
    point(ref: string): unknown {
      const el = element(ref);
      el.scrollIntoView({
        block: 'center',
        inline: 'center',
        behavior: 'instant' as ScrollBehavior,
      });
      const {x, y, width, height} = box(el);
      if (width === 0 && height === 0)
        throw new Error(
          `The element ${ref} takes no space on the page, so it can't be clicked. ${describe(el)}`,
        );
      const local = el.getBoundingClientRect();
      const hit = el.ownerDocument.elementFromPoint(
        local.left + local.width / 2,
        local.top + local.height / 2,
      );
      const covered =
        hit &&
        hit !== el &&
        !el.contains(hit) &&
        !hit.contains(el) &&
        !(hit as HTMLLabelElement).control?.isSameNode(el)
          ? describe(hit)
          : undefined;
      return {x: x + width / 2, y: y + height / 2, covered, what: describe(el)};
    },
    /** An element's box in the page, for a screenshot of it. */
    rect(ref: string): unknown {
      const el = element(ref);
      el.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'instant' as ScrollBehavior,
      });
      const {x, y, width, height} = box(el);
      return {x: x + scrollX, y: y + scrollY, width, height};
    },
    /** An <input>'s type, such as password, or another element's tag name. */
    inputType(ref: string): string {
      const el = element(ref);
      return el.tagName === 'INPUT'
        ? (el.getAttribute('type') ?? 'text').toLowerCase()
        : el.tagName.toLowerCase();
    },
    /** Puts the keyboard in a text field, selecting what it holds when `clear` is set so typing replaces it. */
    focus(ref: string, clear: boolean): unknown {
      const el = element(ref) as HTMLElement;
      el.scrollIntoView({
        block: 'center',
        inline: 'center',
        behavior: 'instant' as ScrollBehavior,
      });
      const tag = el.tagName;
      const input = el as HTMLInputElement;
      const typable =
        tag === 'TEXTAREA' ||
        (tag === 'INPUT' &&
          ![
            'checkbox',
            'radio',
            'button',
            'submit',
            'reset',
            'image',
            'file',
            'range',
            'color',
            'hidden',
          ].includes(input.type)) ||
        el.isContentEditable;
      if (!typable)
        throw new Error(
          `The element ${ref} isn't a text field. ${describe(el)}`,
        );
      if (input.disabled) throw new Error(`The field ${ref} is disabled.`);
      el.focus();
      // Fields such as dates take their value whole; typing into them goes part by part.
      const whole =
        tag === 'INPUT' &&
        ['date', 'datetime-local', 'month', 'time', 'week'].includes(
          input.type,
        );
      if (clear && !whole) {
        if (tag === 'INPUT' || tag === 'TEXTAREA') input.select();
        else {
          const range = el.ownerDocument.createRange();
          range.selectNodeContents(el);
          const selection = el.ownerDocument.getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
        }
      }
      return {
        whole,
        empty:
          tag === 'INPUT' || tag === 'TEXTAREA'
            ? input.value === ''
            : el.innerText.trim() === '',
      };
    },
    /**
     * Types into the focused field as the editor does, with trusted input events, which works whether or not the
     * page's tab shows. Empty text deletes what is selected. Resolves false when the editor took none of it.
     */
    insert(text: string): boolean {
      const doc =
        document.activeElement?.tagName === 'IFRAME'
          ? ((document.activeElement as HTMLIFrameElement).contentDocument ??
            document)
          : document;
      return text
        ? doc.execCommand('insertText', false, text)
        : doc.execCommand('delete', false);
    },
    /** Sets a field's whole value as the page would see a person do it, for date and time fields. */
    setValue(ref: string, value: string): unknown {
      const el = element(ref) as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(el),
        'value',
      )?.set;
      if (setter) setter.call(el, value);
      else el.value = value;
      el.dispatchEvent(new Event('input', {bubbles: true}));
      el.dispatchEvent(new Event('change', {bubbles: true}));
      return el.value;
    },
    /** Chooses options in a <select> by value or by the text shown. */
    select(ref: string, values: string[]): unknown {
      const el = element(ref);
      if (el.tagName !== 'SELECT')
        throw new Error(
          `The element ${ref} isn't a <select>. Click it, then click the option. ${describe(el)}`,
        );
      const select = el as HTMLSelectElement;
      const wanted = values.map(value => value.trim());
      const options = [...select.options];
      const missing = wanted.filter(
        value =>
          !options.some(
            option =>
              option.value === value ||
              collapse(option.label || option.text) === value,
          ),
      );
      if (missing.length) {
        throw new Error(
          `No option ${missing.map(value => JSON.stringify(value)).join(', ')} in ${ref}. Its options: ${options.map(option => JSON.stringify(collapse(option.label || option.text))).join(', ')}`,
        );
      }
      for (const option of options) {
        const match = wanted.some(
          value =>
            option.value === value ||
            collapse(option.label || option.text) === value,
        );
        if (match || !select.multiple) option.selected = match;
      }
      select.dispatchEvent(new Event('input', {bubbles: true}));
      select.dispatchEvent(new Event('change', {bubbles: true}));
      return [...select.selectedOptions].map(option =>
        collapse(option.label || option.text),
      );
    },
    /** Whether the page shows a text, for wait_for. */
    hasText(text: string): boolean {
      return (document.body?.innerText ?? '').includes(text);
    },
  };
}

/** The installer, as the text evaluated in the page, numbering new refs from `start`. */
export function pageScript(start: number): string {
  return `(${install.toString()})(${Math.max(1, Math.floor(start))})`;
}
