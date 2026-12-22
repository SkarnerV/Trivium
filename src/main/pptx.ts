import {inflateRawSync} from 'node:zlib';

const MAX_ZIP_ENTRIES = 2000;
const MAX_ZIP_BYTES = 64 * 1024 * 1024;
const DEFAULT_SLIDE_W = 12_192_000; // 16:9 widescreen in EMU (13.333 in)
const DEFAULT_SLIDE_H = 6_858_000; // 7.5 in
const EMU_PER_POINT = 12_700;

const MEDIA_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
};

const DEFAULT_THEME_COLORS: Record<string, string> = {
  dk1: '#111827',
  lt1: '#ffffff',
  dk2: '#334155',
  lt2: '#f1f5f9',
  accent1: '#2563eb',
  accent2: '#dc2626',
  accent3: '#16a34a',
  accent4: '#7c3aed',
  accent5: '#0891b2',
  accent6: '#ea580c',
  hlink: '#2563eb',
  folHlink: '#7c3aed',
};

const DEFAULT_COLOR_MAP: Record<string, string> = {
  bg1: 'lt1',
  tx1: 'dk1',
  bg2: 'lt2',
  tx2: 'dk2',
  accent1: 'accent1',
  accent2: 'accent2',
  accent3: 'accent3',
  accent4: 'accent4',
  accent5: 'accent5',
  accent6: 'accent6',
  hlink: 'hlink',
  folHlink: 'folHlink',
};

export interface VirtualAsset {
  body: Uint8Array;
  type: string;
}

export interface RenderedPptx {
  html: string;
  media: Map<string, VirtualAsset>;
  slideCount: number;
}

interface XmlNode {
  name: string;
  local: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}

interface Theme {
  colors: Record<string, string>;
  colorMap: Record<string, string>;
  majorFont: string;
  minorFont: string;
}

interface PlaceholderStyle {
  box?: Box;
  fontSizePt?: number;
  color?: string;
  bold?: boolean;
  align?: string;
}

interface RelEntry {
  target: string;
  type: string;
}

interface SlideLayoutInfo {
  placeholders: Map<string, PlaceholderStyle>;
  backgroundCss?: string;
  backgroundMedia?: string;
  theme: Theme;
  titleFontPt: number;
  bodyFontPt: number;
}

/** Fast structural check so snapshot reading can tell a complete ZIP from a half-written file. */
export function isZipArchive(bytes: Uint8Array): boolean {
  if (bytes.length < 22) {
    return false;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x04034b50) {
    return false;
  }
  return findEocd(bytes, view) >= 0;
}

/** Extracts stored and deflate-compressed entries from a ZIP buffer with zip-bomb bounds. */
export function extractZip(bytes: Uint8Array): Map<string, Uint8Array> {
  if (bytes.length < 22) {
    throw new Error('Archive is too small to be a ZIP file.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEocd(bytes, view);
  if (eocdOffset < 0) {
    throw new Error('Missing ZIP end-of-central-directory record.');
  }

  let totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdSize = view.getUint32(eocdOffset + 12, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  if (
    totalEntries === 0xffff ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff
  ) {
    const locatorOffset = eocdOffset - 20;
    if (
      locatorOffset >= 0 &&
      view.getUint32(locatorOffset, true) === 0x07064b50
    ) {
      const zip64EocdOffset = Number(
        view.getBigUint64(locatorOffset + 8, true),
      );
      if (
        zip64EocdOffset >= 0 &&
        zip64EocdOffset + 56 <= bytes.length &&
        view.getUint32(zip64EocdOffset, true) === 0x06064b50
      ) {
        totalEntries = Number(view.getBigUint64(zip64EocdOffset + 32, true));
        cdSize = Number(view.getBigUint64(zip64EocdOffset + 40, true));
        cdOffset = Number(view.getBigUint64(zip64EocdOffset + 48, true));
      }
    }
  }

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error('Presentation archive has too many entries.');
  }
  if (cdOffset < 0 || cdOffset + cdSize > bytes.length) {
    throw new Error('ZIP central directory is out of bounds.');
  }

  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, Uint8Array>();
  let totalBytes = 0;
  let cursor = cdOffset;
  const cdEnd = cdOffset + cdSize;

  for (let index = 0; index < totalEntries && cursor + 46 <= cdEnd; index++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('Invalid ZIP central directory header.');
    }
    const method = view.getUint16(cursor + 10, true);
    let compressedSize = view.getUint32(cursor + 20, true);
    let uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    let localOffset = view.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const extraStart = nameStart + nameLength;
    const nextCursor = extraStart + extraLength + commentLength;
    if (nextCursor > bytes.length) {
      throw new Error('Truncated ZIP central directory entry.');
    }

    if (
      uncompressedSize === 0xffffffff ||
      compressedSize === 0xffffffff ||
      localOffset === 0xffffffff
    ) {
      const zip64 = readZip64Extra(
        bytes,
        view,
        extraStart,
        extraLength,
        uncompressedSize === 0xffffffff,
        compressedSize === 0xffffffff,
        localOffset === 0xffffffff,
      );
      uncompressedSize = zip64.uncompressedSize ?? uncompressedSize;
      compressedSize = zip64.compressedSize ?? compressedSize;
      localOffset = zip64.localOffset ?? localOffset;
    }

    const rawName = decoder.decode(bytes.subarray(nameStart, extraStart));
    const normalized = normalizeZipPath(rawName);
    cursor = nextCursor;

    if (!normalized || normalized.endsWith('/')) {
      continue;
    }
    if (localOffset < 0 || localOffset + 30 > bytes.length) {
      throw new Error('ZIP local file header is out of bounds.');
    }
    if (view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error('Invalid ZIP local file header.');
    }
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) {
      throw new Error('Truncated ZIP entry payload.');
    }

    const remaining = MAX_ZIP_BYTES - totalBytes;
    if (uncompressedSize > remaining) {
      throw new Error('Presentation archive exceeds the preview size limit.');
    }

    const payload = bytes.subarray(dataStart, dataEnd);
    let output: Uint8Array;
    if (method === 0) {
      output = bytes.slice(dataStart, dataEnd);
    } else if (method === 8) {
      const inflated = inflateRawSync(payload, {maxOutputLength: remaining});
      output = new Uint8Array(
        inflated.buffer,
        inflated.byteOffset,
        inflated.byteLength,
      );
    } else {
      continue;
    }

    totalBytes += output.byteLength;
    if (totalBytes > MAX_ZIP_BYTES) {
      throw new Error('Presentation archive exceeds the preview size limit.');
    }
    entries.set(normalized, output);
  }

  return entries;
}

function findEocd(bytes: Uint8Array, view: DataView): number {
  const minOffset = Math.max(0, bytes.length - 65_557);
  for (let offset = bytes.length - 22; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      const commentLen = view.getUint16(offset + 20, true);
      if (offset + 22 + commentLen === bytes.length) {
        return offset;
      }
    }
  }
  return -1;
}

function readZip64Extra(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  length: number,
  needUncompressed: boolean,
  needCompressed: boolean,
  needLocalOffset: boolean,
): {
  uncompressedSize?: number;
  compressedSize?: number;
  localOffset?: number;
} {
  let pos = start;
  const end = start + length;
  while (pos + 4 <= end && pos + 4 <= bytes.length) {
    const headerId = view.getUint16(pos, true);
    const dataSize = view.getUint16(pos + 2, true);
    pos += 4;
    if (headerId === 0x0001) {
      let field = pos;
      const limit = Math.min(end, pos + dataSize);
      const result: {
        uncompressedSize?: number;
        compressedSize?: number;
        localOffset?: number;
      } = {};
      if (needUncompressed && field + 8 <= limit) {
        result.uncompressedSize = Number(view.getBigUint64(field, true));
        field += 8;
      }
      if (needCompressed && field + 8 <= limit) {
        result.compressedSize = Number(view.getBigUint64(field, true));
        field += 8;
      }
      if (needLocalOffset && field + 8 <= limit) {
        result.localOffset = Number(view.getBigUint64(field, true));
      }
      return result;
    }
    pos += dataSize;
  }
  return {};
}

function normalizeZipPath(raw: string): string {
  return raw
    .replaceAll('\\', '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter(part => part && part !== '.')
    .join('/');
}

/** Parses an OOXML document into a lightweight tree preserving tag order and text whitespace. */
function parseXml(input: string): XmlNode | undefined {
  const root: XmlNode = {
    name: '#root',
    local: '#root',
    attrs: {},
    children: [],
    text: '',
  };
  const stack: XmlNode[] = [root];
  let index = 0;
  const total = input.length;

  while (index < total) {
    const lt = input.indexOf('<', index);
    if (lt < 0) {
      const tail = input.slice(index);
      if (tail) {
        stack[stack.length - 1].text += decodeEntities(tail);
      }
      break;
    }
    if (lt > index) {
      stack[stack.length - 1].text += decodeEntities(input.slice(index, lt));
    }

    if (input.startsWith('<!--', lt)) {
      const end = input.indexOf('-->', lt + 4);
      index = end < 0 ? total : end + 3;
      continue;
    }
    if (input.startsWith('<![CDATA[', lt)) {
      const end = input.indexOf(']]>', lt + 9);
      const content = end < 0 ? input.slice(lt + 9) : input.slice(lt + 9, end);
      stack[stack.length - 1].text += content;
      index = end < 0 ? total : end + 3;
      continue;
    }
    if (input.startsWith('<?', lt)) {
      const end = input.indexOf('?>', lt + 2);
      index = end < 0 ? total : end + 2;
      continue;
    }
    if (input.startsWith('<!', lt)) {
      const end = input.indexOf('>', lt + 2);
      index = end < 0 ? total : end + 1;
      continue;
    }
    if (input.startsWith('</', lt)) {
      const gt = input.indexOf('>', lt + 2);
      if (gt < 0) {
        break;
      }
      const closeName = input.slice(lt + 2, gt).trim();
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].name === closeName) {
          stack.length = i;
          break;
        }
      }
      index = gt + 1;
      continue;
    }

    const parsedTag = readStartTag(input, lt + 1);
    if (!parsedTag) {
      index = lt + 1;
      continue;
    }
    const node: XmlNode = {
      name: parsedTag.name,
      local: localName(parsedTag.name),
      attrs: parsedTag.attrs,
      children: [],
      text: '',
    };
    stack[stack.length - 1].children.push(node);
    if (!parsedTag.selfClosing) {
      stack.push(node);
    }
    index = parsedTag.nextIndex;
  }

  return root.children[0];
}

function readStartTag(
  input: string,
  start: number,
):
  | {
      name: string;
      attrs: Record<string, string>;
      selfClosing: boolean;
      nextIndex: number;
    }
  | undefined {
  const total = input.length;
  let pos = start;
  while (pos < total && !isTagBoundary(input[pos])) {
    pos++;
  }
  const tagName = input.slice(start, pos);
  if (!tagName) {
    return undefined;
  }
  const attrs: Record<string, string> = {};
  let selfClosing = false;

  while (pos < total) {
    while (pos < total && isWhitespace(input[pos])) {
      pos++;
    }
    if (pos >= total) {
      break;
    }
    if (input[pos] === '>') {
      return {name: tagName, attrs, selfClosing, nextIndex: pos + 1};
    }
    if (input[pos] === '/' && input[pos + 1] === '>') {
      selfClosing = true;
      return {name: tagName, attrs, selfClosing, nextIndex: pos + 2};
    }
    const attrStart = pos;
    while (
      pos < total &&
      !isWhitespace(input[pos]) &&
      input[pos] !== '=' &&
      input[pos] !== '>' &&
      input[pos] !== '/'
    ) {
      pos++;
    }
    const attrName = input.slice(attrStart, pos);
    while (pos < total && isWhitespace(input[pos])) {
      pos++;
    }
    let value = '';
    if (input[pos] === '=') {
      pos++;
      while (pos < total && isWhitespace(input[pos])) {
        pos++;
      }
      const quote = input[pos];
      if (quote === '"' || quote === "'") {
        pos++;
        const valueStart = pos;
        const closeQuote = input.indexOf(quote, pos);
        if (closeQuote < 0) {
          value = decodeEntities(input.slice(valueStart));
          pos = total;
        } else {
          value = decodeEntities(input.slice(valueStart, closeQuote));
          pos = closeQuote + 1;
        }
      } else {
        const valueStart = pos;
        while (pos < total && !isTagBoundary(input[pos])) {
          pos++;
        }
        value = decodeEntities(input.slice(valueStart, pos));
      }
    }
    if (attrName) {
      attrs[attrName] = value;
    }
  }
  return {name: tagName, attrs, selfClosing, nextIndex: total};
}

function isWhitespace(char: string): boolean {
  return char === ' ' || char === '\n' || char === '\r' || char === '\t';
}

function isTagBoundary(char: string): boolean {
  return isWhitespace(char) || char === '>' || char === '/';
}

function localName(tag: string): string {
  const colon = tag.indexOf(':');
  return colon >= 0 ? tag.slice(colon + 1) : tag;
}

function decodeEntities(text: string): string {
  if (!text.includes('&')) {
    return text;
  }
  return text.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
    (full, entity: string) => {
      switch (entity) {
        case 'amp':
          return '&';
        case 'lt':
          return '<';
        case 'gt':
          return '>';
        case 'quot':
          return '"';
        case 'apos':
          return "'";
        default: {
          const code = entity.startsWith('#x')
            ? Number.parseInt(entity.slice(2), 16)
            : Number.parseInt(entity.slice(1), 10);
          if (Number.isFinite(code) && code >= 0 && code <= 0x10ffff) {
            return String.fromCodePoint(code);
          }
          return full;
        }
      }
    },
  );
}

function child(node: XmlNode | undefined, local: string): XmlNode | undefined {
  return node?.children.find(item => item.local === local);
}

function children(node: XmlNode | undefined, local: string): XmlNode[] {
  return node ? node.children.filter(item => item.local === local) : [];
}

function attr(node: XmlNode | undefined, key: string): string | undefined {
  if (!node) {
    return undefined;
  }
  if (key in node.attrs) {
    return node.attrs[key];
  }
  const targetLocal = localName(key);
  const preferNamespaced = key.includes(':');
  for (const [k, v] of Object.entries(node.attrs)) {
    if (
      localName(k) === targetLocal &&
      (!preferNamespaced || k.includes(':'))
    ) {
      return v;
    }
  }
  return undefined;
}

function numAttr(node: XmlNode | undefined, key: string): number | undefined {
  const raw = attr(node, key);
  if (raw === undefined) {
    return undefined;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function readXmlPart(
  entries: Map<string, Uint8Array>,
  partPath: string,
): XmlNode | undefined {
  const raw = entries.get(partPath);
  if (!raw) {
    return undefined;
  }
  return parseXml(new TextDecoder('utf-8').decode(raw));
}

function relsPathFor(partPath: string): string {
  const slash = partPath.lastIndexOf('/');
  if (slash < 0) {
    return `_rels/${partPath}.rels`;
  }
  return `${partPath.slice(0, slash)}/_rels/${partPath.slice(slash + 1)}.rels`;
}

function resolvePartPath(basePart: string, target: string): string {
  const cleanTarget = target.replaceAll('\\', '/');
  if (cleanTarget.startsWith('/')) {
    return normalizeZipPath(cleanTarget);
  }
  const slash = basePart.lastIndexOf('/');
  const baseSegments = slash < 0 ? [] : basePart.slice(0, slash).split('/');
  const segments = [...baseSegments];
  for (const part of cleanTarget.split('/')) {
    if (!part || part === '.') {
      continue;
    }
    if (part === '..') {
      segments.pop();
    } else {
      segments.push(part);
    }
  }
  return segments.join('/');
}

function parseRels(
  entries: Map<string, Uint8Array>,
  partPath: string,
): Map<string, RelEntry> {
  const map = new Map<string, RelEntry>();
  const xml = readXmlPart(entries, relsPathFor(partPath));
  if (!xml) {
    return map;
  }
  for (const rel of children(xml, 'Relationship')) {
    const id = attr(rel, 'Id');
    const target = attr(rel, 'Target');
    const targetMode = attr(rel, 'TargetMode');
    const type = attr(rel, 'Type') ?? '';
    if (!id || !target || targetMode === 'External') {
      continue;
    }
    map.set(id, {target: resolvePartPath(partPath, target), type});
  }
  return map;
}

function parseTheme(
  entries: Map<string, Uint8Array>,
  themePath: string | undefined,
  colorMap: Record<string, string>,
): Theme {
  const colors: Record<string, string> = {...DEFAULT_THEME_COLORS};
  let majorFont = 'system-ui, sans-serif';
  let minorFont = 'system-ui, sans-serif';

  const xml = themePath ? readXmlPart(entries, themePath) : undefined;
  const elements = child(xml, 'themeElements');
  const scheme = child(elements, 'clrScheme');
  if (scheme) {
    for (const slot of scheme.children) {
      const srgb = child(slot, 'srgbClr');
      const sys = child(slot, 'sysClr');
      const hex = attr(srgb, 'val') ?? attr(sys, 'lastClr');
      if (hex && /^[0-9a-fA-F]{6}$/.test(hex)) {
        colors[slot.local] = `#${hex.toLowerCase()}`;
      }
    }
  }
  const fontScheme = child(elements, 'fontScheme');
  const major = attr(
    child(child(fontScheme, 'majorFont'), 'latin'),
    'typeface',
  );
  const minor = attr(
    child(child(fontScheme, 'minorFont'), 'latin'),
    'typeface',
  );
  if (major && !major.startsWith('+')) {
    majorFont = major;
  }
  if (minor && !minor.startsWith('+')) {
    minorFont = minor;
  }
  return {colors, colorMap, majorFont, minorFont};
}

function parseColorMap(masterXml: XmlNode | undefined): Record<string, string> {
  const map = {...DEFAULT_COLOR_MAP};
  const clrMap = child(masterXml, 'clrMap');
  if (!clrMap) {
    return map;
  }
  for (const [k, v] of Object.entries(clrMap.attrs)) {
    const key = localName(k);
    if (key && v) {
      map[key] = v;
    }
  }
  return map;
}

function resolveColorNode(
  node: XmlNode | undefined,
  theme: Theme,
): string | undefined {
  if (!node) {
    return undefined;
  }
  const srgb = child(node, 'srgbClr');
  const scheme = child(node, 'schemeClr');
  const colorNode = srgb ?? scheme;
  if (!colorNode) {
    return undefined;
  }
  let baseHex: string | undefined;
  if (srgb) {
    const val = attr(srgb, 'val');
    if (val && /^[0-9a-fA-F]{6}$/.test(val)) {
      baseHex = `#${val.toLowerCase()}`;
    }
  } else if (scheme) {
    const val = attr(scheme, 'val');
    if (val) {
      const mapped = theme.colorMap[val] ?? val;
      baseHex = theme.colors[mapped] ?? theme.colors[val];
    }
  }
  if (!baseHex) {
    return undefined;
  }
  return applyColorTransforms(baseHex, colorNode);
}

function applyColorTransforms(hex: string, colorNode: XmlNode): string {
  let r = Number.parseInt(hex.slice(1, 3), 16);
  let g = Number.parseInt(hex.slice(3, 5), 16);
  let b = Number.parseInt(hex.slice(5, 7), 16);
  let alpha = 1;

  const lumMod = numAttr(child(colorNode, 'lumMod'), 'val');
  const lumOff = numAttr(child(colorNode, 'lumOff'), 'val');
  if (lumMod !== undefined || lumOff !== undefined) {
    const [h, s, l] = rgbToHsl(r, g, b);
    const nextL = clamp01(
      l * (lumMod !== undefined ? lumMod / 100_000 : 1) +
        (lumOff !== undefined ? lumOff / 100_000 : 0),
    );
    [r, g, b] = hslToRgb(h, s, nextL);
  }

  const tint = numAttr(child(colorNode, 'tint'), 'val');
  if (tint !== undefined) {
    const factor = clamp01(tint / 100_000);
    r = Math.round(r * factor + 255 * (1 - factor));
    g = Math.round(g * factor + 255 * (1 - factor));
    b = Math.round(b * factor + 255 * (1 - factor));
  }

  const shade = numAttr(child(colorNode, 'shade'), 'val');
  if (shade !== undefined) {
    const factor = clamp01(shade / 100_000);
    r = Math.round(r * factor);
    g = Math.round(g * factor);
    b = Math.round(b * factor);
  }

  const alphaAttr = numAttr(child(colorNode, 'alpha'), 'val');
  if (alphaAttr !== undefined) {
    alpha = clamp01(alphaAttr / 100_000);
  }

  if (alpha < 0.999) {
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function toHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, '0');
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) {
    return [0, 0, l];
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const gray = Math.round(l * 255);
    return [gray, gray, gray];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number): number => {
    let x = t;
    if (x < 0) {
      x += 1;
    }
    if (x > 1) {
      x -= 1;
    }
    if (x < 1 / 6) {
      return p + (q - p) * 6 * x;
    }
    if (x < 1 / 2) {
      return q;
    }
    if (x < 2 / 3) {
      return p + (q - p) * (2 / 3 - x) * 6;
    }
    return p;
  };
  return [
    Math.round(hue(h + 1 / 3) * 255),
    Math.round(hue(h) * 255),
    Math.round(hue(h - 1 / 3) * 255),
  ];
}

function extractBox(xfrm: XmlNode | undefined): Box | undefined {
  if (!xfrm) {
    return undefined;
  }
  const off = child(xfrm, 'off');
  const ext = child(xfrm, 'ext');
  const x = numAttr(off, 'x');
  const y = numAttr(off, 'y');
  const w = numAttr(ext, 'cx');
  const h = numAttr(ext, 'cy');
  if (
    x === undefined ||
    y === undefined ||
    w === undefined ||
    h === undefined
  ) {
    return undefined;
  }
  const rot = (numAttr(xfrm, 'rot') ?? 0) / 60_000;
  return {x, y, w, h, rot};
}

function placeholderKeys(shape: XmlNode): string[] {
  const nvPr = child(child(shape, 'nvSpPr'), 'nvPr');
  const ph = child(nvPr, 'ph');
  if (!ph) {
    return [];
  }
  const type = attr(ph, 'type');
  const idx = attr(ph, 'idx');
  const keys: string[] = [];
  if (type && idx) {
    keys.push(`${type}:${idx}`);
  }
  if (idx) {
    keys.push(`idx:${idx}`);
  }
  if (type) {
    keys.push(`type:${type}`);
  }
  return keys;
}

function collectPlaceholders(
  xml: XmlNode | undefined,
  theme: Theme,
  target: Map<string, PlaceholderStyle>,
): void {
  const spTree = child(child(xml, 'cSld'), 'spTree');
  if (!spTree) {
    return;
  }
  for (const sp of children(spTree, 'sp')) {
    const keys = placeholderKeys(sp);
    if (!keys.length) {
      continue;
    }
    const box = extractBox(child(child(sp, 'spPr'), 'xfrm'));
    const lstStyle = child(child(sp, 'txBody'), 'lstStyle');
    const lvl1 = child(lstStyle, 'lvl1pPr');
    const defRPr = child(lvl1, 'defRPr');
    const sz = numAttr(defRPr, 'sz');
    const color = resolveColorNode(child(defRPr, 'solidFill'), theme);
    const bold = attr(defRPr, 'b') === '1';
    const align = attr(lvl1, 'algn');
    const entry: PlaceholderStyle = {
      box,
      fontSizePt: sz !== undefined ? sz / 100 : undefined,
      color,
      bold: attr(defRPr, 'b') !== undefined ? bold : undefined,
      align,
    };
    for (const key of keys) {
      const existing = target.get(key);
      target.set(key, {
        box: entry.box ?? existing?.box,
        fontSizePt: entry.fontSizePt ?? existing?.fontSizePt,
        color: entry.color ?? existing?.color,
        bold: entry.bold ?? existing?.bold,
        align: entry.align ?? existing?.align,
      });
    }
  }
}

function extractFillCss(
  container: XmlNode | undefined,
  theme: Theme,
): string | undefined {
  if (!container) {
    return undefined;
  }
  if (child(container, 'noFill')) {
    return 'transparent';
  }
  const solid = resolveColorNode(child(container, 'solidFill'), theme);
  if (solid) {
    return solid;
  }
  const grad = child(container, 'gradFill');
  if (grad) {
    const stops = children(child(grad, 'gsLst'), 'gs')
      .map(gs => {
        const pos = (numAttr(gs, 'pos') ?? 0) / 1000;
        const color = resolveColorNode(gs, theme);
        return color ? {pos, color} : undefined;
      })
      .filter(
        (stop): stop is {pos: number; color: string} => stop !== undefined,
      )
      .sort((a, b) => a.pos - b.pos);
    if (stops.length >= 2) {
      const lin = child(grad, 'lin');
      const angle = ((numAttr(lin, 'ang') ?? 0) / 60_000 + 90) % 360;
      const list = stops
        .map(stop => `${stop.color} ${stop.pos.toFixed(1)}%`)
        .join(', ');
      return `linear-gradient(${angle.toFixed(1)}deg, ${list})`;
    }
    if (stops.length === 1) {
      return stops[0].color;
    }
  }
  return undefined;
}

function extractBackground(
  xml: XmlNode | undefined,
  rels: Map<string, RelEntry>,
  theme: Theme,
  registerMedia: (partPath: string) => string | undefined,
): {css?: string; media?: string} {
  const bg = child(child(xml, 'cSld'), 'bg');
  if (!bg) {
    return {};
  }
  const bgPr = child(bg, 'bgPr');
  if (bgPr) {
    const blip = child(child(bgPr, 'blipFill'), 'blip');
    const embed = attr(blip, 'embed');
    if (embed) {
      const rel = rels.get(embed);
      const mediaUrl = rel ? registerMedia(rel.target) : undefined;
      if (mediaUrl) {
        return {media: mediaUrl};
      }
    }
    const css = extractFillCss(bgPr, theme);
    if (css && css !== 'transparent') {
      return {css};
    }
  }
  const bgRef = child(bg, 'bgRef');
  const refColor = resolveColorNode(bgRef, theme);
  return refColor ? {css: refColor} : {};
}

function defaultStyleFontPt(
  masterXml: XmlNode | undefined,
  styleName: string,
  fallback: number,
): number {
  const txStyles = child(masterXml, 'txStyles');
  const style = child(txStyles, styleName);
  const lvl1 = child(style, 'lvl1pPr');
  const sz = numAttr(child(lvl1, 'defRPr'), 'sz');
  return sz !== undefined && sz > 0 ? sz / 100 : fallback;
}

/** Renders a .pptx archive snapshot into a self-contained zero-script HTML slide deck and media map. */
export function renderPptx(bytes: Uint8Array): RenderedPptx {
  const entries = extractZip(bytes);
  const presentationXml = readXmlPart(entries, 'ppt/presentation.xml');
  if (!presentationXml) {
    throw new Error('Missing ppt/presentation.xml in presentation archive.');
  }

  const sldSz = child(presentationXml, 'sldSz');
  const slideW = Math.max(1, numAttr(sldSz, 'cx') ?? DEFAULT_SLIDE_W);
  const slideH = Math.max(1, numAttr(sldSz, 'cy') ?? DEFAULT_SLIDE_H);
  const slideWidthPt = slideW / EMU_PER_POINT;

  const presRels = parseRels(entries, 'ppt/presentation.xml');
  const slidePaths = orderedSlidePaths(presentationXml, presRels, entries);

  const media = new Map<string, VirtualAsset>();
  const mediaKeys = new Map<string, string>();
  const registerMedia = (partPath: string): string | undefined => {
    const existing = mediaKeys.get(partPath);
    if (existing) {
      return existing;
    }
    const payload = entries.get(partPath);
    if (!payload) {
      return undefined;
    }
    const dot = partPath.lastIndexOf('.');
    const ext = dot >= 0 ? partPath.slice(dot).toLowerCase() : '';
    const mime = MEDIA_TYPES[ext];
    if (!mime) {
      return undefined;
    }
    const key = `media/asset-${media.size + 1}${ext}`;
    media.set(key, {body: payload, type: mime});
    mediaKeys.set(partPath, key);
    return key;
  };

  const layoutCache = new Map<string, SlideLayoutInfo>();
  const loadLayoutInfo = (
    slideRels: Map<string, RelEntry>,
  ): SlideLayoutInfo => {
    const layoutRel = [...slideRels.values()].find(rel =>
      rel.type.endsWith('/slideLayout'),
    );
    const cacheKey = layoutRel?.target ?? '__default__';
    const cached = layoutCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const layoutXml = layoutRel
      ? readXmlPart(entries, layoutRel.target)
      : undefined;
    const layoutRels = layoutRel
      ? parseRels(entries, layoutRel.target)
      : new Map<string, RelEntry>();
    const masterRel = [...layoutRels.values()].find(rel =>
      rel.type.endsWith('/slideMaster'),
    );
    const masterXml = masterRel
      ? readXmlPart(entries, masterRel.target)
      : undefined;
    const masterRels = masterRel
      ? parseRels(entries, masterRel.target)
      : new Map<string, RelEntry>();
    const themeRel =
      [...masterRels.values()].find(rel => rel.type.endsWith('/theme')) ??
      [...presRels.values()].find(rel => rel.type.endsWith('/theme'));
    const themePath =
      themeRel?.target ??
      (entries.has('ppt/theme/theme1.xml')
        ? 'ppt/theme/theme1.xml'
        : undefined);

    const colorMap = parseColorMap(masterXml);
    const theme = parseTheme(entries, themePath, colorMap);

    const placeholders = new Map<string, PlaceholderStyle>();
    collectPlaceholders(masterXml, theme, placeholders);
    collectPlaceholders(layoutXml, theme, placeholders);

    const layoutBg = extractBackground(
      layoutXml,
      layoutRels,
      theme,
      registerMedia,
    );
    const masterBg = extractBackground(
      masterXml,
      masterRels,
      theme,
      registerMedia,
    );

    const info: SlideLayoutInfo = {
      placeholders,
      backgroundCss: layoutBg.css ?? masterBg.css,
      backgroundMedia: layoutBg.media ?? masterBg.media,
      theme,
      titleFontPt: defaultStyleFontPt(masterXml, 'titleStyle', 36),
      bodyFontPt: defaultStyleFontPt(masterXml, 'bodyStyle', 18),
    };
    layoutCache.set(cacheKey, info);
    return info;
  };

  const slidesHtml = slidePaths.map((slidePath, index) => {
    const slideNumber = index + 1;
    const slideXml = readXmlPart(entries, slidePath);
    const slideRels = parseRels(entries, slidePath);
    const layout = loadLayoutInfo(slideRels);
    const slideBg = extractBackground(
      slideXml,
      slideRels,
      layout.theme,
      registerMedia,
    );
    const bgCss = slideBg.css ?? layout.backgroundCss ?? '#ffffff';
    const bgMedia = slideBg.media ?? layout.backgroundMedia;

    const spTree = child(child(slideXml, 'cSld'), 'spTree');
    const elementsHtml = spTree
      ? renderShapeTree(spTree, {
          slideW,
          slideH,
          slideWidthPt,
          slideNumber,
          rels: slideRels,
          layout,
          registerMedia,
        })
      : '';

    const notes = extractSlideNotes(entries, slideRels);
    const bgStyle = `background:${bgCss};`;
    const bgImageTag = bgMedia
      ? `<img class="slide-bg" src="${escapeHtml(bgMedia)}" alt="" />`
      : '';
    const notesHtml = notes
      ? `<details class="notes"><summary>Notes</summary><p>${escapeHtml(notes)}</p></details>`
      : '';

    return `<section class="slide-wrap" aria-label="Slide ${slideNumber}">
  <div class="slide-meta"><span>${slideNumber} / ${slidePaths.length}</span></div>
  <div class="slide" style="${bgStyle}">${bgImageTag}${elementsHtml}</div>
  ${notesHtml}
</section>`;
  });

  const aspect = `${slideW} / ${slideH}`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #eef0f4;
    color: #111827;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
  }
  .deck {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
    padding: 20px 16px 32px;
  }
  .slide-wrap {
    width: 100%;
    max-width: 960px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .slide-meta {
    display: flex;
    justify-content: flex-end;
    font-size: 11px;
    color: #64748b;
    font-variant-numeric: tabular-nums;
  }
  .slide {
    position: relative;
    width: 100%;
    aspect-ratio: ${aspect};
    container-type: inline-size;
    overflow: hidden;
    background: #ffffff;
    border-radius: 6px;
    box-shadow: 0 2px 10px rgba(15, 23, 42, 0.12), 0 0 0 1px rgba(15, 23, 42, 0.08);
  }
  .slide-bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }
  .el {
    position: absolute;
    overflow: hidden;
  }
  .shape {
    display: flex;
    flex-direction: column;
  }
  .shape-p {
    margin: 0;
    line-height: 1.25;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .pic {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: fill;
  }
  .tbl {
    width: 100%;
    height: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  .tbl td {
    border: 1px solid rgba(15, 23, 42, 0.18);
    padding: 0.4cqw 0.6cqw;
    vertical-align: middle;
    overflow: hidden;
  }
  .graphic-placeholder {
    width: 100%;
    height: 100%;
    border: 1px dashed rgba(100, 116, 139, 0.55);
    border-radius: 4px;
    background: rgba(241, 245, 249, 0.7);
    color: #475569;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.4cqw;
    padding: 0.8cqw;
    text-align: center;
  }
  .notes {
    background: #ffffff;
    border: 1px solid rgba(15, 23, 42, 0.1);
    border-radius: 6px;
    padding: 6px 10px;
    font-size: 12px;
    color: #475569;
  }
  .notes summary {
    cursor: pointer;
    font-weight: 500;
    color: #334155;
  }
  .notes p {
    margin: 6px 0 2px;
    white-space: pre-wrap;
    line-height: 1.5;
  }
  .empty-deck {
    padding: 48px 16px;
    text-align: center;
    color: #64748b;
    font-size: 14px;
  }
</style>
</head>
<body>
<main class="deck">${
    slidesHtml.length
      ? slidesHtml.join('\n')
      : '<div class="empty-deck">No slides found in this presentation.</div>'
  }</main>
</body>
</html>`;

  return {html, media, slideCount: slidePaths.length};
}

function orderedSlidePaths(
  presentationXml: XmlNode,
  presRels: Map<string, RelEntry>,
  entries: Map<string, Uint8Array>,
): string[] {
  const sldIdLst = child(presentationXml, 'sldIdLst');
  const ordered: string[] = [];
  for (const sldId of children(sldIdLst, 'sldId')) {
    const rid = attr(sldId, 'r:id');
    const rel = rid ? presRels.get(rid) : undefined;
    if (rel && entries.has(rel.target)) {
      ordered.push(rel.target);
    }
  }
  if (ordered.length > 0) {
    return ordered;
  }
  return [...entries.keys()]
    .filter(path => /^ppt\/slides\/slide\d+\.xml$/i.test(path))
    .sort((a, b) => {
      const na = Number(/slide(\d+)\.xml$/i.exec(a)?.[1] ?? 0);
      const nb = Number(/slide(\d+)\.xml$/i.exec(b)?.[1] ?? 0);
      return na - nb;
    });
}

interface RenderContext {
  slideW: number;
  slideH: number;
  slideWidthPt: number;
  slideNumber: number;
  rels: Map<string, RelEntry>;
  layout: SlideLayoutInfo;
  registerMedia: (partPath: string) => string | undefined;
}

interface GroupTransform {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  childX: number;
  childY: number;
}

function renderShapeTree(
  tree: XmlNode,
  ctx: RenderContext,
  group?: GroupTransform,
): string {
  const parts: string[] = [];
  for (const node of tree.children) {
    switch (node.local) {
      case 'sp': {
        const html = renderShape(node, ctx, group);
        if (html) {
          parts.push(html);
        }
        break;
      }
      case 'pic': {
        const html = renderPicture(node, ctx, group);
        if (html) {
          parts.push(html);
        }
        break;
      }
      case 'graphicFrame': {
        const html = renderGraphicFrame(node, ctx, group);
        if (html) {
          parts.push(html);
        }
        break;
      }
      case 'cxnSp': {
        const html = renderConnector(node, ctx, group);
        if (html) {
          parts.push(html);
        }
        break;
      }
      case 'grpSp': {
        const xfrm = child(child(node, 'grpSpPr'), 'xfrm');
        const box = extractBox(xfrm);
        const chOff = child(xfrm, 'chOff');
        const chExt = child(xfrm, 'chExt');
        const chX = numAttr(chOff, 'x') ?? 0;
        const chY = numAttr(chOff, 'y') ?? 0;
        const chW = numAttr(chExt, 'cx') ?? box?.w ?? 1;
        const chH = numAttr(chExt, 'cy') ?? box?.h ?? 1;
        const mapped = box ? applyGroupTransform(box, group) : undefined;
        const nextGroup: GroupTransform | undefined = mapped
          ? {
              offsetX: mapped.x,
              offsetY: mapped.y,
              scaleX: chW > 0 ? mapped.w / chW : 1,
              scaleY: chH > 0 ? mapped.h / chH : 1,
              childX: chX,
              childY: chY,
            }
          : group;
        parts.push(renderShapeTree(node, ctx, nextGroup));
        break;
      }
      default:
        break;
    }
  }
  return parts.join('');
}

function applyGroupTransform(box: Box, group: GroupTransform | undefined): Box {
  if (!group) {
    return box;
  }
  return {
    x: group.offsetX + (box.x - group.childX) * group.scaleX,
    y: group.offsetY + (box.y - group.childY) * group.scaleY,
    w: box.w * group.scaleX,
    h: box.h * group.scaleY,
    rot: box.rot,
  };
}

function boxStyle(box: Box, slideW: number, slideH: number): string {
  const left = (box.x / slideW) * 100;
  const top = (box.y / slideH) * 100;
  const width = (box.w / slideW) * 100;
  const height = (box.h / slideH) * 100;
  const rot =
    Math.abs(box.rot) > 0.1
      ? `transform:rotate(${box.rot.toFixed(2)}deg);`
      : '';
  return `left:${left.toFixed(3)}%;top:${top.toFixed(3)}%;width:${width.toFixed(3)}%;height:${height.toFixed(3)}%;${rot}`;
}

function findPlaceholder(
  shape: XmlNode,
  layout: SlideLayoutInfo,
): {style?: PlaceholderStyle; type?: string} {
  const ph = child(child(child(shape, 'nvSpPr'), 'nvPr'), 'ph');
  const type = attr(ph, 'type');
  for (const key of placeholderKeys(shape)) {
    const found = layout.placeholders.get(key);
    if (found) {
      return {style: found, type};
    }
  }
  return {type};
}

function renderShape(
  shape: XmlNode,
  ctx: RenderContext,
  group: GroupTransform | undefined,
): string {
  const spPr = child(shape, 'spPr');
  const {style: phStyle, type: phType} = findPlaceholder(shape, ctx.layout);
  const rawBox = extractBox(child(spPr, 'xfrm')) ?? phStyle?.box;
  if (!rawBox || (rawBox.w <= 0 && rawBox.h <= 0)) {
    return '';
  }
  const box = applyGroupTransform(rawBox, group);
  const fill = extractFillCss(spPr, ctx.layout.theme);
  const border = extractBorderCss(
    child(spPr, 'ln'),
    ctx.layout.theme,
    ctx.slideW,
  );
  const preset = attr(child(spPr, 'prstGeom'), 'prst');
  const radius = shapeRadiusCss(preset);

  const txBody = child(shape, 'txBody');
  const bodyPr = child(txBody, 'bodyPr');
  const anchor = attr(bodyPr, 'anchor');
  const justify =
    anchor === 'ctr'
      ? 'justify-content:center;'
      : anchor === 'b'
        ? 'justify-content:flex-end;'
        : 'justify-content:flex-start;';
  const padL = ((numAttr(bodyPr, 'lIns') ?? 91_440) / ctx.slideW) * 100;
  const padR = ((numAttr(bodyPr, 'rIns') ?? 91_440) / ctx.slideW) * 100;
  const padT = ((numAttr(bodyPr, 'tIns') ?? 45_720) / ctx.slideW) * 100;
  const padB = ((numAttr(bodyPr, 'bIns') ?? 45_720) / ctx.slideW) * 100;

  const isTitle = phType === 'title' || phType === 'ctrTitle';
  const defaultFontPt =
    phStyle?.fontSizePt ??
    (isTitle
      ? ctx.layout.titleFontPt
      : phType === 'subTitle'
        ? Math.max(18, Math.round(ctx.layout.titleFontPt * 0.6))
        : ctx.layout.bodyFontPt);
  const defaultColor =
    phStyle?.color ??
    ctx.layout.theme.colors[ctx.layout.theme.colorMap.tx1] ??
    '#111827';
  const defaultFont = isTitle
    ? ctx.layout.theme.majorFont
    : ctx.layout.theme.minorFont;

  const paragraphsHtml = txBody
    ? renderParagraphs(txBody, ctx, {
        defaultFontPt,
        defaultColor,
        defaultFont,
        defaultBold: phStyle?.bold ?? isTitle,
        defaultAlign:
          phStyle?.align ?? (phType === 'ctrTitle' ? 'ctr' : undefined),
      })
    : '';

  if (!paragraphsHtml && (!fill || fill === 'transparent') && !border) {
    return '';
  }

  const styles = [
    boxStyle(box, ctx.slideW, ctx.slideH),
    fill && fill !== 'transparent' ? `background:${fill};` : '',
    border,
    radius,
    justify,
    `padding:${padT.toFixed(2)}cqw ${padR.toFixed(2)}cqw ${padB.toFixed(2)}cqw ${padL.toFixed(2)}cqw;`,
  ].join('');

  return `<div class="el shape" style="${styles}">${paragraphsHtml}</div>`;
}

function shapeRadiusCss(preset: string | undefined): string {
  if (!preset) {
    return '';
  }
  if (preset === 'ellipse') {
    return 'border-radius:50%;';
  }
  if (preset.includes('round') || preset.includes('Round')) {
    return 'border-radius:1.2cqw;';
  }
  return '';
}

function extractBorderCss(
  ln: XmlNode | undefined,
  theme: Theme,
  slideW: number,
): string {
  if (!ln || child(ln, 'noFill')) {
    return '';
  }
  const color = resolveColorNode(child(ln, 'solidFill'), theme);
  if (!color) {
    return '';
  }
  const widthEmu = numAttr(ln, 'w') ?? 12_700;
  const widthCqw = Math.max(0.08, (widthEmu / slideW) * 100);
  const dash = attr(child(ln, 'prstDash'), 'val');
  const style =
    dash === 'dash' || dash === 'lgDash'
      ? 'dashed'
      : dash === 'dot' || dash === 'sysDot'
        ? 'dotted'
        : 'solid';
  return `border:${widthCqw.toFixed(2)}cqw ${style} ${color};`;
}

interface TextDefaults {
  defaultFontPt: number;
  defaultColor: string;
  defaultFont: string;
  defaultBold: boolean;
  defaultAlign?: string;
}

function renderParagraphs(
  container: XmlNode,
  ctx: RenderContext,
  defaults: TextDefaults,
): string {
  const paragraphs = children(container, 'p');
  const output: string[] = [];
  let autoNumIndex = 0;

  for (const p of paragraphs) {
    const pPr = child(p, 'pPr');
    const lvl = numAttr(pPr, 'lvl') ?? 0;
    const align = attr(pPr, 'algn') ?? defaults.defaultAlign;
    const alignCss =
      align === 'ctr'
        ? 'text-align:center;'
        : align === 'r'
          ? 'text-align:right;'
          : align === 'just'
            ? 'text-align:justify;'
            : 'text-align:left;';

    const hasBuNone = Boolean(child(pPr, 'buNone'));
    const buChar = attr(child(pPr, 'buChar'), 'char');
    const hasAutoNum = Boolean(child(pPr, 'buAutoNum'));
    let bullet = '';
    if (!hasBuNone) {
      if (hasAutoNum) {
        autoNumIndex++;
        bullet = `${autoNumIndex}. `;
      } else if (buChar) {
        bullet = `${buChar} `;
      }
    } else {
      autoNumIndex = 0;
    }

    const runs: string[] = [];
    for (const item of p.children) {
      if (item.local === 'r' || item.local === 'fld') {
        const rPr = child(item, 'rPr');
        const textNode = child(item, 't');
        const rawText =
          item.local === 'fld' && attr(item, 'type') === 'slidenum'
            ? String(ctx.slideNumber)
            : (textNode?.text ?? '');
        if (!rawText) {
          continue;
        }
        runs.push(renderRun(rawText, rPr, ctx, defaults));
      } else if (item.local === 'br') {
        runs.push('<br />');
      }
    }

    const indent = lvl > 0 ? `padding-left:${(lvl * 2.2).toFixed(2)}cqw;` : '';
    const content = runs.length > 0 ? runs.join('') : '&nbsp;';
    const bulletHtml =
      bullet && runs.length > 0
        ? `<span style="font-size:${ptToCqw(defaults.defaultFontPt, ctx.slideWidthPt)}cqw;color:${defaults.defaultColor};">${escapeHtml(bullet)}</span>`
        : '';
    output.push(
      `<p class="shape-p" style="${alignCss}${indent}">${bulletHtml}${content}</p>`,
    );
  }
  return output.join('');
}

function renderRun(
  text: string,
  rPr: XmlNode | undefined,
  ctx: RenderContext,
  defaults: TextDefaults,
): string {
  const sz = numAttr(rPr, 'sz');
  const fontPt = sz !== undefined && sz > 0 ? sz / 100 : defaults.defaultFontPt;
  const color =
    resolveColorNode(child(rPr, 'solidFill'), ctx.layout.theme) ??
    defaults.defaultColor;
  const boldAttr = attr(rPr, 'b');
  const bold =
    boldAttr !== undefined
      ? boldAttr === '1' || boldAttr === 'true'
      : defaults.defaultBold;
  const italicAttr = attr(rPr, 'i');
  const italic = italicAttr === '1' || italicAttr === 'true';
  const underlineAttr = attr(rPr, 'u');
  const underline = Boolean(underlineAttr && underlineAttr !== 'none');
  const strikeAttr = attr(rPr, 'strike');
  const strike = Boolean(strikeAttr && strikeAttr !== 'noStrike');

  const rawFont =
    attr(child(rPr, 'ea'), 'typeface') ??
    attr(child(rPr, 'latin'), 'typeface') ??
    defaults.defaultFont;
  const resolvedFont = resolveThemeFont(rawFont, ctx.layout.theme);

  const decorations: string[] = [];
  if (underline) {
    decorations.push('underline');
  }
  if (strike) {
    decorations.push('line-through');
  }

  const styles = [
    `font-size:${ptToCqw(fontPt, ctx.slideWidthPt)}cqw;`,
    `color:${color};`,
    bold ? 'font-weight:700;' : '',
    italic ? 'font-style:italic;' : '',
    decorations.length ? `text-decoration:${decorations.join(' ')};` : '',
    resolvedFont ? `font-family:${safeFontFamily(resolvedFont)};` : '',
  ].join('');
  return `<span style="${styles}">${escapeHtml(text)}</span>`;
}

function resolveThemeFont(font: string, theme: Theme): string {
  if (font.startsWith('+mj')) {
    return theme.majorFont;
  }
  if (font.startsWith('+mn')) {
    return theme.minorFont;
  }
  return font;
}

function safeFontFamily(font: string): string {
  const cleaned = font.replace(/["'\\;<>]/g, '').trim();
  if (!cleaned || cleaned === 'system-ui, sans-serif') {
    return 'inherit';
  }
  return `"${cleaned}", system-ui, sans-serif`;
}

function ptToCqw(fontPt: number, slideWidthPt: number): string {
  const cqw = Math.max(0.6, (fontPt / slideWidthPt) * 100);
  return cqw.toFixed(3);
}

function renderPicture(
  pic: XmlNode,
  ctx: RenderContext,
  group: GroupTransform | undefined,
): string {
  const rawBox = extractBox(child(child(pic, 'spPr'), 'xfrm'));
  if (!rawBox || rawBox.w <= 0 || rawBox.h <= 0) {
    return '';
  }
  const blip = child(child(pic, 'blipFill'), 'blip');
  const embed = attr(blip, 'embed');
  if (!embed) {
    return '';
  }
  const rel = ctx.rels.get(embed);
  const mediaKey = rel ? ctx.registerMedia(rel.target) : undefined;
  if (!mediaKey) {
    return '';
  }
  const box = applyGroupTransform(rawBox, group);
  const alt = attr(child(child(pic, 'nvPicPr'), 'cNvPr'), 'descr') ?? '';
  return `<div class="el" style="${boxStyle(box, ctx.slideW, ctx.slideH)}"><img class="pic" src="${escapeHtml(mediaKey)}" alt="${escapeHtml(alt)}" /></div>`;
}

function renderConnector(
  cxn: XmlNode,
  ctx: RenderContext,
  group: GroupTransform | undefined,
): string {
  const spPr = child(cxn, 'spPr');
  const rawBox = extractBox(child(spPr, 'xfrm'));
  if (!rawBox) {
    return '';
  }
  const ln = child(spPr, 'ln');
  const color =
    resolveColorNode(child(ln, 'solidFill'), ctx.layout.theme) ?? '#94a3b8';
  const box = applyGroupTransform(rawBox, group);
  const widthEmu = numAttr(ln, 'w') ?? 12_700;
  const strokeCqw = Math.max(0.1, (widthEmu / ctx.slideW) * 100);
  if (box.h <= box.w) {
    const lineBox: Box = {...box, h: Math.max(box.h, widthEmu * 2)};
    return `<div class="el" style="${boxStyle(lineBox, ctx.slideW, ctx.slideH)}border-top:${strokeCqw.toFixed(2)}cqw solid ${color};"></div>`;
  }
  const lineBox: Box = {...box, w: Math.max(box.w, widthEmu * 2)};
  return `<div class="el" style="${boxStyle(lineBox, ctx.slideW, ctx.slideH)}border-left:${strokeCqw.toFixed(2)}cqw solid ${color};"></div>`;
}

function renderGraphicFrame(
  frame: XmlNode,
  ctx: RenderContext,
  group: GroupTransform | undefined,
): string {
  const rawBox = extractBox(child(frame, 'xfrm'));
  if (!rawBox || rawBox.w <= 0 || rawBox.h <= 0) {
    return '';
  }
  const box = applyGroupTransform(rawBox, group);
  const graphicData = child(child(frame, 'graphic'), 'graphicData');
  const tbl = child(graphicData, 'tbl');
  if (tbl) {
    return renderTable(tbl, box, ctx);
  }
  const name =
    attr(child(child(frame, 'nvGraphicFramePr'), 'cNvPr'), 'name') ??
    'Embedded graphic';
  return `<div class="el" style="${boxStyle(box, ctx.slideW, ctx.slideH)}"><div class="graphic-placeholder">${escapeHtml(name)}</div></div>`;
}

function renderTable(tbl: XmlNode, box: Box, ctx: RenderContext): string {
  const cols = children(child(tbl, 'tblGrid'), 'gridCol').map(
    col => numAttr(col, 'w') ?? 1,
  );
  const totalColW = cols.reduce((sum, w) => sum + w, 0) || 1;
  const colGroup = cols.length
    ? `<colgroup>${cols
        .map(
          w => `<col style="width:${((w / totalColW) * 100).toFixed(2)}%" />`,
        )
        .join('')}</colgroup>`
    : '';

  const rowsHtml = children(tbl, 'tr')
    .map(tr => {
      const cells = children(tr, 'tc')
        .map(tc => {
          if (attr(tc, 'hMerge') === '1' || attr(tc, 'vMerge') === '1') {
            return '';
          }
          const colSpan = numAttr(tc, 'gridSpan');
          const rowSpan = numAttr(tc, 'rowSpan');
          const tcPr = child(tc, 'tcPr');
          const fill = extractFillCss(tcPr, ctx.layout.theme);
          const txBody = child(tc, 'txBody');
          const content = txBody
            ? renderParagraphs(txBody, ctx, {
                defaultFontPt: 13,
                defaultColor: '#111827',
                defaultFont: ctx.layout.theme.minorFont,
                defaultBold: false,
              })
            : '';
          const spans = [
            colSpan && colSpan > 1 ? ` colspan="${colSpan}"` : '',
            rowSpan && rowSpan > 1 ? ` rowspan="${rowSpan}"` : '',
            fill && fill !== 'transparent'
              ? ` style="background:${fill};"`
              : '',
          ].join('');
          return `<td${spans}>${content}</td>`;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  return `<div class="el" style="${boxStyle(box, ctx.slideW, ctx.slideH)}"><table class="tbl">${colGroup}<tbody>${rowsHtml}</tbody></table></div>`;
}

function extractSlideNotes(
  entries: Map<string, Uint8Array>,
  slideRels: Map<string, RelEntry>,
): string {
  const notesRel = [...slideRels.values()].find(rel =>
    rel.type.endsWith('/notesSlide'),
  );
  if (!notesRel) {
    return '';
  }
  const xml = readXmlPart(entries, notesRel.target);
  const spTree = child(child(xml, 'cSld'), 'spTree');
  if (!spTree) {
    return '';
  }
  const lines: string[] = [];
  for (const sp of children(spTree, 'sp')) {
    const phType = attr(
      child(child(child(sp, 'nvSpPr'), 'nvPr'), 'ph'),
      'type',
    );
    if (phType === 'sldNum' || phType === 'sldImg') {
      continue;
    }
    const txBody = child(sp, 'txBody');
    for (const p of children(txBody, 'p')) {
      const text = children(p, 'r')
        .map(r => child(r, 't')?.text ?? '')
        .join('')
        .trim();
      if (text) {
        lines.push(text);
      }
    }
  }
  return lines.join('\n');
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
