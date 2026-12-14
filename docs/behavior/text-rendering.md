# Text in Chromium and WebKitGTK

- **Measured on:** 2026-12-14
- **Versions:** Playwright's Chromium 159, webkit2gtk-4.1 2.54, PixiJS 8.23.0 (WebGL2), CachyOS, NVIDIA GeForce RTX 5080
- **Measured by:** agent, on the maintainer's machine
- **Used by:** ADR-0029, phase 20 (P20-01)

## Question

Does text on a map look the same in the app (WebKitGTK) and in Chromium, which runs the screenshot tests? Do its lines
break at the same place at every zoom? How fast is it, and how large may it get?

## Setup

A page outside the repository, opened in both engines, with six or seven free fonts (Alegreya Sans, IM Fell English,
EB Garamond, Cinzel, Grenze Gotisch, Kalam, and for A Uncial Antiqua) loaded from their files, and a note of 34 words. Two ways to draw:

- **A:** the browser sets the text (PixiJS `Text`, canvas `fillText`);
- **B:** the outlines and widths of the letters are taken from the font file beforehand; our code places the letters and
  draws them as `Path2D`.

The WebKitGTK page ran in a plain WebKit2 window, not in the app itself.

## Observations

**Way A:**

- WebKitGTK scales the widths of letters exactly with the size. Chromium rounds them at small sizes: widths differ by up to 10 % from
  those at 256 px.
- The same note with the same width, relative to the size, broke differently in the two engines in 46 of 420 cases at
  100 px, and still in 16 of 420 at 200 px. Within Chromium it changed with the size.
- With the same seven lines of text, 6.3 % of the pixels differed by more than 32 levels.

**Way B:**

- The widths are numbers from the file, so lines break the same everywhere.
- With six lines and a note, 0.35 % of the pixels differed by more than 32 levels (antialiasing of the edges).

| Time to draw and show (median, ms) | A Chromium | A WebKitGTK | B Chromium | B WebKitGTK |
| ---------------------------------- | ---------: | ----------: | ---------: | ----------: |
| label, 64 px                       |        0.7 |           1 |        1.3 |           2 |
| label, 512 px                      |        1.3 |           7 |        2.1 |           7 |
| note in 10 cells, 64 px            |        0.9 |           2 |        2.4 |           3 |
| note in 10 cells, 256 px           |         26 |          25 |        4.3 |          21 |
| 100 labels of 100 px, together     |         15 |          48 |         56 |          92 |

The first text took up to 119 ms. Times in WebKitGTK are whole milliseconds. A has an outline too, in the single texts.

**Size:** a text 24,596 px wide was drawn correctly. At 49,192 px, more than the graphics card's 32,768, the picture was
wrong in both engines, in WebKitGTK without any error.

**Files:** outlines and widths of about 300 letters (Latin with accents) take 30 to 90 KB per font compressed, IM Fell
English with its rough edges 294 KB.

## Conclusion for Lumencarta

Way B (ADR-0029). Text is drawn in pieces no larger than an export tile, never as one picture of any size.

## Open points

- Windows (WebView2) and macOS (WKWebView) are not measured. Way B leaves them only the antialiasing.
- Pairs of letters set closer (kerning) were left out in the trial of way B.
