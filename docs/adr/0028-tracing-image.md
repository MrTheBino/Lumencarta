# ADR-0028: Tracing image of a floor

- **Status:** Accepted
- **Date:** 2026-12-12
- **Phase:** 18

## Context

People and Claude rebuild maps from pictures: the map of an adventure, a sketch, a screenshot. Until
now the picture lay beside the editor and its measures were typed in by hand (the map "Mound
Exterior", 2026-12-12). A picture under the map needs a place in the model, but it is not part of the
map: it is often bought and must not reach players or other people by accident.

## Decision

A floor has an optional `tracing`: the path of a picture file, its place and width in cells, opacity,
visibility, and whether it lies under the map's content or over the whole map.

- **The file is referenced, never copied** (Q-160). While a map is open, the path is absolute; the
  session writes it relative to the map file when the picture lies beside or below it, and makes it
  absolute again when the map is opened. So "Save as" into another folder keeps the picture, a folder
  with map and picture can be moved, and the MCP server and the hidden render app need no extra rule.
- **Beside the light and the look.** The editor and the exports draw it in a container of its own, so
  a dark map does not hide it. While it lies under a floor, the plain background moves out of the lit
  part and the faint floor below is not shown; the picture shows where the floor is empty.
- **Size in cells, height from the picture.** Fitting needs no knowledge of the image: two points and
  the number of cells between them scale the picture around the first point (`fitTracing`), one more
  click moves a point to the nearest grid corner (`alignTracing`).
- **Shown at 4096 pixels at most** on the longer side, with smaller copies for far zoom.
- **Exports leave it out** unless asked for, each time anew (Q-161). It never goes into a Foundry
  scene or into the data of a dd2vtt file.
- **Local pictures only.** The path may come from somebody else's map: the app reads only PNG, WebP
  and JPEG, and no `\\server` paths, where Windows would sign in to a foreign computer.

Measured with a release build on the maintainer's Linux desktop (WebKitGTK 2.54) and a picture
of 4945 × 6563 pixels: 0.5 s until it shows from a JPEG of 10 MB, 1.0 s from a PNG of 41 MB; about
300 to 400 MB more main memory while it shows. Calculated, the texture takes about 67 MB of graphics
memory; in full size it would be 173 MB.

## Consequences

- A picture that was moved or deleted is missing in the map: the map opens as usual, a message names
  the file, and the panel offers to choose it again.
- Recordings of actions contain the picture's path, like the map they start from.
- Very large pictures lose detail: one of 6563 pixels is shown at 62 %.

## Alternatives considered

- **The picture inside the map file:** maps of 10 to 40 MB, slow saving and autosaving, and purchased
  pictures passed on with every map.
- **An element on a layer:** it would take part in selecting, layers, light and every export, and each
  of these would need an exception.
