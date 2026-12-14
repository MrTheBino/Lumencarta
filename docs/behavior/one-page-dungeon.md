# One Page Dungeon: the JSON export

- **Measured on:** 2026-12-14
- **Versions:** files with `version` "1.2.7", from https://watabou.github.io/one-page-dungeon/
- **Measured by:** agent, from three dungeons of the maintainer (JSON and picture each)
- **Used by:** the importer of phase 20

## Question

What the numbers in the file mean, and what of the picture the file does not say.

## Setup

Three dungeons with 41, 75 and 57 rectangles and together 93 doors. The room numbers in each picture and their
positions in the file gave the turn and the scale of the picture (largest error 0.6 px at about 50 px per square).
With that, all doors were cut out, sorted by type and turned the same way, and the colour of each floor square was
compared with the water list. The files and pictures stay with the maintainer.

## Observations

| Field             | Meaning                                                                                                                                                                     |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`, `story`  | plain text                                                                                                                                                                  |
| `rects`           | floor in whole squares: `x`, `y`, `w`, `h`, also negative; y grows downwards. Rooms, corridors and one 1 × 1 rectangle per door                                             |
| `rects[].rotunda` | a round room, its circle inside the square (one example, 5 × 5)                                                                                                             |
| `rects[].ending`  | the last room; two of the three have the exit stairs (type 8)                                                                                                               |
| `doors`           | the square `x`, `y`, the direction `dir` and the `type`, see below                                                                                                          |
| `notes`           | `ref` (the number as text), `text`, `pos`: the centre of the number, in squares                                                                                             |
| `columns`         | grid corners, not squares                                                                                                                                                   |
| `water`           | whole squares. Some lie outside the floor (48 of 104) and show nothing there. Of the 56 on the floor, 50 show water at their centre; the edge is drawn as a soft, wavy line |

Doors. "Near" is the side `dir` comes from.

| Type | Seen | In the picture                                                       |
| ---- | ---- | -------------------------------------------------------------------- |
| 0    | 35   | nothing, an open passage                                             |
| 1    | 26   | a door in the middle of the square                                   |
| 2    | 14   | a narrowing in the middle, open                                      |
| 3    | 3    | the entrance: steps, open to the outside on the near side            |
| 4    | 1    | a narrowing with a dotted line across                                |
| 5    | 3    | a door of two halves in the middle                                   |
| 6    | 2    | a closed wall on the near edge of the square                         |
| 7    | 2    | a door near the near edge, with one more line along it               |
| 8    | 2    | steps out of the last room, open to the outside on the far side      |
| 9    | 5    | steps inside, in a passage; the lines get shorter in direction `dir` |

The pictures are turned by the generator; the file is straight.

**Not in the file:** wells, coffins, crates, barrels, rubble, cracks, curtains, the round step in a last room, the
drawing style. Some of it is named in the notes.

## Conclusion for Lumencarta

- Water counts only on the floor.
- **Interpretation, not stated anywhere in the files:** 4 is a portcullis, 6 a secret door, 7 a barred door; 3 and 8 are
  stairs up and down.

## Open points

- Other values of `type`, other versions of the file, round rooms of other sizes.
