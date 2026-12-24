// A telephone writes where it was into every photograph. Tropos Field says that it does not follow where people are, so the position is taken out
// before a photograph is kept, on the telephone itself (C.11B). The picture, its orientation, and when and with what it was taken stay as they are,
// byte for byte. Taken out: the GPS part of Exif, XMP and text blocks (they can repeat the position), and whatever a telephone hangs on behind the
// picture, for example a short film. A PDF is left as it is.
const text = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const join = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4]; // bytes for one value of each TIFF type

/** Empties the GPS part of an Exif block in place. False when the block cannot be read: then the whole block has to go. */
function emptyGps(b: Uint8Array): boolean {
  try {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), order = text(b, 0, 2), le = order === 'II';
    if ((!le && order !== 'MM') || v.getUint16(2, le) !== 42) return false;
    const first = v.getUint32(4, le);
    for (let i = 0, n = v.getUint16(first, le); i < n; i++) {
      const entry = first + 2 + i * 12;
      if (v.getUint16(entry, le) !== 0x8825) continue;
      const gps = v.getUint32(entry + 8, le), many = v.getUint16(gps, le);
      if (gps + 2 + many * 12 > b.length) return false;
      for (let k = 0; k < many; k++) {
        const e = gps + 2 + k * 12, size = (SIZES[v.getUint16(e + 2, le)] ?? 0) * v.getUint32(e + 4, le);
        if (!size) return false;
        if (size > 4) { const at = v.getUint32(e + 8, le); if (at + size > b.length) return false; b.fill(0, at, at + size); }
      }
      b.fill(0, gps, gps + 2 + many * 12);
    }
    return true;
  } catch { return false; }
}

function jpeg(b: Uint8Array): Uint8Array {
  const parts = [b.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= b.length) {
    if (b[at] !== 0xff) throw new Error('not a JPEG this can read');
    const kind = b[at + 1]!;
    if (kind === 0xff) { at++; continue; } // filling
    if (kind === 0xd9) break;
    let end = at + 2 + (b[at + 2]! << 8 | b[at + 3]!);
    if (end > b.length) throw new Error('not a JPEG this can read');
    let part: Uint8Array | null = b.subarray(at, end);
    if (kind === 0xe1) { // Exif stays without its position; XMP goes
      if (text(b, at + 4, 4) === 'Exif') { part = part.slice(); if (!emptyGps(part.subarray(10))) part = null; } else part = null;
    } else if (kind === 0xed || kind === 0xfe || (kind === 0xe2 && text(b, at + 4, 3) === 'MPF')) part = null; // IPTC, comments, the list of further pictures
    if (kind === 0xda) { // the picture itself: up to the next marker
      while (end + 1 < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && b[end + 1] !== 0xff && !(b[end + 1]! >= 0xd0 && b[end + 1]! <= 0xd7))) end++;
      part = b.subarray(at, end + 1 < b.length ? end : b.length);
      if (end + 1 >= b.length) end = b.length;
    }
    if (part) parts.push(part);
    at = end;
  }
  return join([...parts, Uint8Array.of(0xff, 0xd9)]);
}

function png(b: Uint8Array): Uint8Array {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), parts = [b.subarray(0, 8)];
  for (let at = 8; at + 12 <= b.length;) {
    const end = at + 12 + v.getUint32(at), kind = text(b, at + 4, 4);
    if (end > b.length) throw new Error('not a PNG this can read');
    if (!['eXIf', 'tEXt', 'zTXt', 'iTXt'].includes(kind)) parts.push(b.subarray(at, end));
    if (kind === 'IEND') break;
    at = end;
  }
  return join(parts);
}

function webp(b: Uint8Array): Uint8Array {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), parts: Uint8Array[] = [], total = Math.min(b.length, 8 + v.getUint32(4, true));
  let gone = 0;
  for (let at = 12; at + 8 <= total;) {
    const size = v.getUint32(at + 4, true), end = at + 8 + size + (size & 1), kind = text(b, at, 4);
    if (at + 8 + size > total) throw new Error('not a WebP this can read');
    let part: Uint8Array | null = b.slice(at, end);
    if (kind === 'XMP ') { part = null; gone |= 4; }
    if (kind === 'EXIF') { const from = text(b, at + 8, 4) === 'Exif' ? 14 : 8; if (!emptyGps(part!.subarray(from))) { part = null; gone |= 8; } }
    if (part) parts.push(part);
    at = end;
  }
  if (text(parts[0]!, 0, 4) === 'VP8X') parts[0]![8]! &= ~gone; // the file says at its beginning what is in it
  const out = join([b.slice(0, 12), ...parts]);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return out;
}

/** The same photograph without the place where it was taken. Throws when a file that says it is a photograph cannot be read as one. */
export function withoutPosition(bytes: Uint8Array): Uint8Array {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpeg(bytes);
  if (text(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return png(bytes);
  if (text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 4) === 'WEBP') return webp(bytes);
  return bytes;
}
