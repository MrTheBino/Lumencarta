const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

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
