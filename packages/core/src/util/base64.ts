const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = new Map(Array.from({ length: ALPHABET.length }, (_, i) => [ALPHABET.charAt(i), i]));

/** Standard base64 with padding. Pure, so it runs in Node and in the webview alike. */
export function toBase64(bytes: Uint8Array): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const byte = (i: number): number => (i < view.byteLength ? view.getUint8(i) : 0);
  const out: string[] = [];
  for (let i = 0; i < view.byteLength; i += 3) {
    const n = (byte(i) << 16) | (byte(i + 1) << 8) | byte(i + 2);
    const chars = [n >> 18, (n >> 12) & 63, (n >> 6) & 63, n & 63].map((c) => ALPHABET.charAt(c));
    const present = Math.min(3, view.byteLength - i); // 1 → 2 chars, 2 → 3 chars, 3 → 4 chars
    out.push(chars.slice(0, present + 1).join('') + '='.repeat(3 - present));
  }
  return out.join('');
}

/** Decodes standard base64 with padding; undefined if the text is not valid base64. */
export function fromBase64(text: string): Uint8Array | undefined {
  if (text.length % 4 !== 0) return undefined;
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - padding);
  let o = 0;
  for (let i = 0; i < text.length; i += 4) {
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const c = text.charAt(i + k);
      const last = i + 4 === text.length;
      if (c === '=' && last && k >= 4 - padding) {
        n <<= 6;
        continue;
      }
      const v = LOOKUP.get(c);
      if (v === undefined) return undefined;
      n = (n << 6) | v;
    }
    for (const b of [(n >> 16) & 255, (n >> 8) & 255, n & 255]) if (o < out.length) out[o++] = b;
  }
  return out;
}
