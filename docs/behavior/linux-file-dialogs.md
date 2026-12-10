# Linux: native file dialogs on KDE

- **Measured on:** pending (code reading only, see Open points)
- **Versions:** tauri-plugin-dialog 2.9.0, rfd 0.18.0 / Linux (CachyOS, KDE Plasma)
- **Measured by:** Claude (agent)
- **Used by:** apps/desktop

## Question

On KDE, Lumencarta's open and save dialogs are the GTK file chooser instead of the KDE one. Why,
and how do we get the KDE dialog?

## Setup

Read the dependency sources in the cargo registry.

## Observations

- `tauri-plugin-dialog` 2.9.0 enables the feature `gtk3` by default (rfd GTK3 backend). The
  alternative feature `xdg-portal` uses the portal only, with no GTK fallback.
- The rfd GTK3 backend creates dialogs with `gtk_file_chooser_native_new`
  (`rfd-0.18.0/src/backend/gtk3/file_dialog/dialog_ffi.rs`), so it uses `GtkFileChooserNative`.
- `GtkFileChooserNative` goes through xdg-desktop-portal when `GTK_USE_PORTAL=1` is set. On KDE
  the portal backend (xdg-desktop-portal-kde) shows the KDE file dialog.
- A KDE session is recognised by `XDG_CURRENT_DESKTOP`, a `:`-separated list that contains `KDE`.

## Conclusion for Lumencarta

At startup, before any thread starts, the desktop app sets `GTK_USE_PORTAL=1` if
`XDG_CURRENT_DESKTOP` contains `KDE` and `GTK_USE_PORTAL` is not set yet. A value the user set
is never overridden. Pinned by `file_portal_only_on_kde_and_never_overrides_the_user` in
`apps/desktop/src-tauri/src/lib.rs`.

## Open points

- Not yet confirmed in the running app that the KDE dialog appears (open, save, folder picker).
- Not verified whether GTK falls back to its own dialog when no portal service is running.
- Other desktops (GNOME and others) keep the GTK dialog. Not decided whether they should use the
  portal too.
