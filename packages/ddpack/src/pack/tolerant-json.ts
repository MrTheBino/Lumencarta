/**
 * Parses JSON the way DungeonDraft (Godot 3) accepts it: trailing commas before `]` or `}` are
 * allowed, a byte order mark is ignored. Measured in FA_Objects_A (docs/behavior).
 *
 * @throws SyntaxError with the original parser message if the text is still not valid JSON.
 */
export function parseTolerantJson(text: string): unknown {
  return JSON.parse(stripTrailingCommas(text.replace(/^\uFEFF/, '')));
}

/** Removes commas that are followed (after whitespace) by `]` or `}`, outside of strings. */
export function stripTrailingCommas(text: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (inString) {
      out += c;
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      out += c;
      continue;
    }
    if (c === ',') {
      let j = i + 1;
      while (j < text.length && /\s/.test(text.charAt(j))) j++;
      const next = text.charAt(j);
      if (next === ']' || next === '}') continue; // drop the trailing comma
    }
    out += c;
  }
  return out;
}
