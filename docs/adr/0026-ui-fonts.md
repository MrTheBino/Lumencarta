# ADR-0026: The UI ships its own fonts

- **Status:** Accepted
- **Date:** 2026-12-11
- **Phase:** 10 (Q-129)

## Context

The UI used the system's fonts: `system-ui` in the panels, the browser's control font in
buttons and fields, and whatever font had a symbol for the tool and layer icons. CI on GitHub
had failed since 2026-12-09: the Ubuntu runner has DejaVu Sans where the maintainer's machine
has Noto Sans, so every screenshot of a panel came out a different size. The same differences
would show on Windows and macOS.

## Decision

1. **Fonts** in `apps/desktop/src/fonts`, SIL Open Font License 1.1 (`OFL.txt`):
   - Noto Sans (regular, bold, italic) as `'Lumencarta Sans'`;
   - Noto Sans Mono (regular, bold) as `'Lumencarta Mono'`;
   - the symbols the UI uses and Noto Sans lacks, cut from Noto Sans Symbols 2, Noto Sans Math
     and Noto Sans Mono into small files. Both families use them through `unicode-range`.
2. **Use:** panels set `'Lumencarta Sans', sans-serif` or `'Lumencarta Mono', monospace`;
   `index.html` sets the sans family for the body and for buttons, fields and lists.
3. **Generated:** `apps/desktop/scripts/ui-fonts.py` writes the symbol files, `fonts.css` and
   `symbols.json` from the Noto fonts installed on the machine. Run it after adding a symbol.
4. **Screenshot tests** run Chromium with `e2e/fonts.conf`: the system's font setup, then fixed
   rendering settings (antialiasing, subpixel order, LCD filter). Chromium takes these from
   fontconfig also for web fonts; with the runner's own settings the text of 8 panels still
   differed on CI.
5. **Guarded** by `apps/desktop/test/ui-fonts.test.ts`:
   - every character beyond ASCII in the UI and core sources is in a shipped font;
   - no panel names a generic font family without a Lumencarta family first.

## Consequences

- The UI looks the same on every system; panel screenshots match between the local machine
  and CI (checked with a font setup that has DejaVu only).
- The layer bar's eye and lock are drawn from Noto Sans Symbols 2, in one colour, instead of the
  system's colour emoji.
- The app is about 1 MB larger.
- The shipped Noto Sans is not pixel-identical to the system's Noto Sans (the system applies its
  own hinting), so the panel references were made anew.
