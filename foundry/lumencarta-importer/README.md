# Lumencarta Importer (Foundry VTT V14)

Imports scenes exported from Lumencarta as a scene package (`.lcscene`): one Foundry level per
floor with its image, and the walls, doors, windows, lights, stairs and floors of every level
(ADR-0020).

## Install

1. In the Lumencarta repository: `pnpm build:foundry`. This writes
   `foundry/lumencarta-importer/dist/lumencarta-importer.zip`.
2. Unzip it into Foundry's `Data/modules/` folder (it contains the folder `lumencarta-importer/`).
3. Restart Foundry and enable "Lumencarta Importer" in the world's module settings.

## Use

1. In Lumencarta: Export → "Foundry scene with levels (.lcscene)".
2. In Foundry, as a gamemaster: Scenes directory → "Import Lumencarta scene" → choose the file.

The images go to `Data/lumencarta/<scene-id>/`. Each import creates a new scene; importing the
same file twice gives two scenes.
