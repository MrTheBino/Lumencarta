# Installing Lumencarta

Download the file for your system from the
[releases page](https://github.com/MrTheBino/Lumencarta/releases):

| System                             | File                                  |
| ---------------------------------- | ------------------------------------- |
| Windows                            | `Lumencarta_<version>_x64-setup.exe`  |
| macOS (Apple Silicon and Intel)    | `Lumencarta_<version>_universal.dmg`  |
| Ubuntu 22.04, Debian 12 or newer   | `Lumencarta_<version>_amd64.deb`      |
| Other Linux (64-bit Intel and AMD) | `Lumencarta_<version>_amd64.AppImage` |

**Expect a warning on Windows and macOS.** Lumencarta is free and open source, and its builds are
not signed with a paid certificate, so the system cannot name the publisher. The steps below get
you past it. Only do this with a file from the releases page above.

## Windows

1. Run the `.exe`. Windows shows "Windows protected your PC".
2. Click **More info**, then **Run anyway**.
3. Follow the installer. It installs for your user only and needs no administrator rights.

If there is no "Run anyway", Windows 11's **Smart App Control** is probably on. It blocks unsigned
apps and has no exception for a single app; see
[Microsoft's explanation](https://support.microsoft.com/en-us/topic/what-is-smart-app-control-285ea03d-fa88-4d56-882e-6698afdb7003)
before you decide to turn it off.

## macOS

1. Open the `.dmg` and drag Lumencarta into **Applications**.
2. Open Lumencarta. macOS refuses; close the message.
3. Open **System Settings → Privacy & Security**, scroll down and click **Open Anyway**.
4. Confirm with **Open**. From now on it opens with a double click.

## Linux

**Ubuntu and Debian:** install the package with the libraries it needs:

```bash
sudo apt install ./Lumencarta_<version>_amd64.deb
```

**AppImage:** make the file executable and run it:

```bash
chmod +x Lumencarta_<version>_amd64.AppImage
./Lumencarta_<version>_amd64.AppImage
```

If it complains about FUSE, install FUSE 2 (`libfuse2t64` on Ubuntu 24.04, `libfuse2` on older
Ubuntu and Debian, `fuse2` on Arch).

## Set your pack folder

Lumencarta comes with walls, floors, terrain, paths and roofs, but without objects. Those come from
asset packs: packs made with Lumencarta (`.lcpack`), also from your own images, and the DungeonDraft
packs you own.

1. Open **Settings → Settings…** in the menu.
2. Next to **Packs**, click **Choose…** and pick the folder with your packs.

Lumencarta only reads the packs; it never changes or copies them.

## Connect Claude (optional)

Claude can build maps in Lumencarta while you watch. This needs [Node.js](https://nodejs.org/) 22
or newer (tested with 26).

1. Start Lumencarta once, then open **Settings → Settings…** and go to **Claude (MCP)**.
2. Copy the text for the Claude you use:
   - **Claude Code:** paste the command into a terminal and run it. `claude mcp get lumencarta`
     shows whether it is connected.
   - **Claude Desktop:** in Claude's own settings, open **Developer → Edit Config**, add the entry
     to the file, then quit Claude Desktop completely and start it again.
3. Ask Claude: "Create a 10 × 8 map with one room and show me a preview."

More about working with Claude: [setup-claude.md](setup-claude.md).

## Foundry VTT module (optional)

`.dd2vtt` files need no Lumencarta module. For `.lcscene` files, which keep all floors of a map in one scene,
install the importer in Foundry V14: **Add-on Modules → Install Module**, paste this address into
**Manifest URL** and click **Install**:

```text
https://github.com/MrTheBino/lumencarta-importer/releases/latest/download/module.json
```

Then enable "Lumencarta Importer" in your world's module settings.

## Updating

Lumencarta does not look for new versions. Download the new file and install it over the old one;
your settings stay. Start the new version once, so the server for Claude is updated too, then
restart Claude.

## Your files

| What                                  | Where                                                  |
| ------------------------------------- | ------------------------------------------------------ |
| Maps                                  | where you save them                                    |
| Settings, plugins, server for Claude  | `.config/lumencarta` in your user folder (all systems) |
| Cache, recovery copies, crash reports | `.cache/lumencarta` in your user folder (all systems)  |

Uninstalling leaves these two folders in place; delete them if you want to remove everything.

## If something goes wrong

Open an [issue](https://github.com/MrTheBino/Lumencarta/issues) with your system, the version (in
the window title) and what you did. Crash reports are in `.cache/lumencarta/logs`; Lumencarta never
sends them anywhere. Please do not attach purchased packs.
