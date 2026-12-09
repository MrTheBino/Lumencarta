# Lumencarta: pack catalog performance

- **Measured on:** 2026-12-09
- **Versions:** `@lumencarta/ddpack` at phase 2 (P2-05), Node 26.14, CachyOS, NVMe SSD (Dropbox
  folder, files local), the maintainer's 50 packs (11 GB)
- **Measured by:** agent, `pnpm test:packs` (`packages/ddpack/test-packs/catalog.packs.test.ts`)
- **Used by:** phase 2 performance targets

## Question

Does the catalog meet the phase 2 targets for large packs (cold under 30 s, warm under 1 s,
under 500 MB)?

## Observations

| Measurement                                                    | Result       | Target                   |
| -------------------------------------------------------------- | ------------ | ------------------------ |
| Packs / assets                                                 | 50 / 174,466 | –                        |
| PCK file table of FA_Objects_A (258,246 files)                 | 0.73 s       | –                        |
| Cold load of all packs (tables + metadata, writes index cache) | 2.8 s        | < 30 s                   |
| Warm load (index cache)                                        | 0.21 s       | < 1 s (with build)       |
| Catalog build from loaded packs                                | 0.49 s       | (included above: 0.70 s) |
| Catalog heap                                                   | ≈ 112 MB     | < 500 MB                 |
| Search "chest" (383 results)                                   | 17 ms        | –                        |
| Search "wood table", kind objects                              | 20 ms        | –                        |
| Tag filter                                                     | 25 ms        | –                        |
| No filter, results 5000–5050 (sorts all 174k)                  | 161 ms       | –                        |

The OS file cache was warm for the cold run (packs had been read before). A first run after a
reboot may take longer for the table reads.

## Conclusion for Lumencarta

The three catalog targets are met with a wide margin. The browser scroll and thumbnail targets
are measured in the desktop app (P2-10).

## Open points

- Cold load right after a reboot (OS cache empty).
- Unfiltered browsing sorts all assets per query; cache the sorted order if it shows up in the UI.
