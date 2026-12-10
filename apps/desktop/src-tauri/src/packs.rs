//! File access for DungeonDraft packs (ADR-0010): settings, listing the pack folder, reading
//! byte ranges of pack files, and the index and thumbnail caches.
//!
//! Packs are only read. Range reads are limited to pack files (`.dungeondraft_pack` and Lumencarta's
//! `.lcpack`, ADR-0018) directly inside the configured pack folder, so the frontend cannot read
//! arbitrary files.

use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// Same locations as the MCP server (`packages/mcp/src/settings.ts`).
pub fn config_dir() -> PathBuf {
    xdg_dir("XDG_CONFIG_HOME", ".config").join("lumencarta")
}

pub fn cache_dir() -> PathBuf {
    xdg_dir("XDG_CACHE_HOME", ".cache").join("lumencarta")
}

fn xdg_dir(var: &str, fallback: &str) -> PathBuf {
    if let Some(dir) = std::env::var_os(var).filter(|v| !v.is_empty()) {
        return PathBuf::from(dir);
    }
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).unwrap_or_default();
    PathBuf::from(home).join(fallback)
}

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub packs_dir: Option<String>,
    /// The app's own settings (P11-02): autosave, new-map defaults, grid and snap at start. The
    /// frontend checks them; kept as JSON here so new fields need no change in Rust.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub app: Option<serde_json::Value>,
    /// Fields written by other versions or tools stay when the file is written again.
    #[serde(flatten)]
    pub other: serde_json::Map<String, serde_json::Value>,
}

/// The settings plus where the pack folder value comes from.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EffectiveSettings {
    pub packs_dir: Option<String>,
    /// "LUMENCARTA_PACKS_DIR", "settings.json" or "none".
    pub packs_dir_source: String,
}

pub struct PackState {
    pub settings: Mutex<Settings>,
    pub config_dir: PathBuf,
    pub cache_dir: PathBuf,
}

impl PackState {
    pub fn load(config_dir: PathBuf, cache_dir: PathBuf) -> Self {
        let settings = std::fs::read_to_string(config_dir.join("settings.json"))
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default();
        Self { settings: Mutex::new(settings), config_dir, cache_dir }
    }

    pub fn effective(&self) -> EffectiveSettings {
        if let Ok(dir) = std::env::var("LUMENCARTA_PACKS_DIR") {
            if !dir.is_empty() {
                return EffectiveSettings { packs_dir: Some(dir), packs_dir_source: "LUMENCARTA_PACKS_DIR".into() };
            }
        }
        let s = self.settings.lock().expect("settings lock");
        match &s.packs_dir {
            Some(dir) => EffectiveSettings { packs_dir: Some(dir.clone()), packs_dir_source: "settings.json".into() },
            None => EffectiveSettings { packs_dir: None, packs_dir_source: "none".into() },
        }
    }

    /// The app's own settings, or null if none were saved yet.
    pub fn app_settings(&self) -> serde_json::Value {
        let s = self.settings.lock().expect("settings lock");
        s.app.clone().unwrap_or(serde_json::Value::Null)
    }

    /// Stores the app's own settings (an object) in settings.json, keeping everything else.
    pub fn set_app_settings(&self, value: serde_json::Value) -> Result<(), String> {
        if !value.is_object() {
            return Err("Settings must be an object.".into());
        }
        let mut s = self.settings.lock().expect("settings lock");
        s.app = Some(value);
        std::fs::create_dir_all(&self.config_dir).map_err(|e| e.to_string())?;
        let text = serde_json::to_string_pretty(&*s).expect("settings serialise");
        write_atomic(&self.config_dir.join("settings.json"), text.as_bytes())
    }

    pub fn set_packs_dir(&self, dir: String) -> Result<EffectiveSettings, String> {
        if !Path::new(&dir).is_dir() {
            return Err(format!("Not a folder: {dir}"));
        }
        let mut s = self.settings.lock().expect("settings lock");
        s.packs_dir = Some(dir);
        std::fs::create_dir_all(&self.config_dir).map_err(|e| e.to_string())?;
        let text = serde_json::to_string_pretty(&*s).expect("settings serialise");
        write_atomic(&self.config_dir.join("settings.json"), text.as_bytes())?;
        drop(s);
        Ok(self.effective())
    }

    fn packs_dir(&self) -> Result<PathBuf, String> {
        self.effective()
            .packs_dir
            .map(PathBuf::from)
            .ok_or_else(|| "No pack folder is set. Choose one under Packs.".to_string())
    }

    /// Resolves a pack file name inside the pack folder; refuses anything else.
    pub fn pack_path(&self, file_name: &str) -> Result<PathBuf, String> {
        if file_name.contains('/') || file_name.contains('\\') || file_name.starts_with('.') {
            return Err(format!("Invalid pack file name: {file_name}"));
        }
        if !is_pack_file(file_name) {
            return Err(format!("Not a pack file: {file_name}"));
        }
        Ok(self.packs_dir()?.join(file_name))
    }
}

/// Copies a Lumencarta pack (`.lcpack`) into the pack folder (phase 14: packs made or bought from
/// artists). DungeonDraft packs are not copied: they stay where the user keeps them (CLAUDE.md).
/// Refuses to replace a pack of the same name unless `replace` is set. Returns the file name.
pub fn install_pack(state: &PackState, source: &Path, replace: bool) -> Result<String, String> {
    let name = source
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .ok_or_else(|| format!("Not a file: {}", source.display()))?;
    if !name.to_lowercase().ends_with(".lcpack") {
        return Err(format!("Only Lumencarta packs (.lcpack) can be added here: {name}"));
    }
    let target = state.packs_dir()?.join(&name);
    if target.exists() && !replace {
        return Err(format!("exists:{name}"));
    }
    let bytes = std::fs::read(source).map_err(|e| format!("Cannot read {}: {e}", source.display()))?;
    write_atomic(&target, &bytes)?;
    Ok(name)
}

/// A DungeonDraft pack or a Lumencarta pack (ADR-0018), by its file name.
pub fn is_pack_file(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.ends_with(".dungeondraft_pack") || lower.ends_with(".lcpack")
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PackFileInfo {
    pub file_name: String,
    /// Changes when the file changes: size and modification time.
    pub stamp: String,
}

pub fn list_pack_files(state: &PackState) -> Result<Vec<PackFileInfo>, String> {
    let dir = state.packs_dir()?;
    let entries = std::fs::read_dir(&dir).map_err(|e| format!("Cannot read the pack folder {}: {e}", dir.display()))?;
    let mut files = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !is_pack_file(&name) {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_file() {
            continue;
        }
        let mtime = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_millis());
        files.push(PackFileInfo { file_name: name, stamp: format!("{}@{mtime}", meta.len()) });
    }
    files.sort_by(|a, b| a.file_name.cmp(&b.file_name));
    Ok(files)
}

pub fn pack_size(state: &PackState, file_name: &str) -> Result<u64, String> {
    let path = state.pack_path(file_name)?;
    std::fs::metadata(&path).map(|m| m.len()).map_err(|e| format!("{file_name}: {e}"))
}

/// Reads exactly `length` bytes at `offset` of a pack file.
pub fn read_range(state: &PackState, file_name: &str, offset: u64, length: u64) -> Result<Vec<u8>, String> {
    const MAX_READ: u64 = 256 * 1024 * 1024;
    if length > MAX_READ {
        return Err(format!("Refusing to read {length} bytes at once from {file_name}"));
    }
    let path = state.pack_path(file_name)?;
    let mut file = std::fs::File::open(&path).map_err(|e| format!("{file_name}: {e}"))?;
    file.seek(SeekFrom::Start(offset)).map_err(|e| format!("{file_name}: {e}"))?;
    let mut buffer = vec![0u8; usize::try_from(length).map_err(|e| e.to_string())?];
    file.read_exact(&mut buffer).map_err(|e| format!("{file_name}: cannot read {length} bytes at {offset}: {e}"))?;
    Ok(buffer)
}

/// Cache file for a key in a cache area ("index" or "thumbs"); same naming as the MCP server.
pub fn cache_file(state: &PackState, area: &str, key: &str, extension: &str) -> Result<PathBuf, String> {
    if area != "index" && area != "thumbs" {
        return Err(format!("Unknown cache area: {area}"));
    }
    let hash = Sha256::digest(key.as_bytes());
    let name: String = hash.iter().map(|b| format!("{b:02x}")).collect();
    Ok(state.cache_dir.join(area).join(format!("{name}.{extension}")))
}

/// Decodes a percent-encoded header value (cache keys travel in HTTP-like headers).
pub fn percent_decode(text: &str) -> Result<String, String> {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = text.get(i + 1..i + 3).ok_or("truncated percent escape")?;
            out.push(u8::from_str_radix(hex, 16).map_err(|_| format!("invalid percent escape %{hex}"))?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|e| e.to_string())
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        e.to_string()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_settings_are_stored_and_other_fields_kept() {
        let dir = std::env::temp_dir().join(format!("lumencarta-settings-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("settings.json"), r#"{"packsDir":"/p","future":42}"#).unwrap();
        let state = PackState::load(dir.clone(), dir.join("cache"));
        assert_eq!(state.app_settings(), serde_json::Value::Null);
        state.set_app_settings(serde_json::json!({ "autosaveMinutes": 5 })).unwrap();
        assert!(state.set_app_settings(serde_json::json!(3)).is_err());
        let text: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(dir.join("settings.json")).unwrap()).unwrap();
        assert_eq!(
            text,
            serde_json::json!({ "packsDir": "/p", "future": 42, "app": { "autosaveMinutes": 5 } })
        );
        let again = PackState::load(dir.clone(), dir.join("cache"));
        assert_eq!(again.app_settings(), serde_json::json!({ "autosaveMinutes": 5 }));
    }

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lumencarta-packs-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn settings_are_saved_and_the_pack_folder_is_validated() {
        let root = temp("settings");
        let state = PackState::load(root.join("config"), root.join("cache"));
        if std::env::var("LUMENCARTA_PACKS_DIR").is_err() {
            assert_eq!(state.effective().packs_dir_source, "none");
        }
        assert!(state.set_packs_dir(root.join("missing").to_string_lossy().into()).is_err());
        state.set_packs_dir(root.to_string_lossy().into()).unwrap();
        let reloaded = PackState::load(root.join("config"), root.join("cache"));
        assert_eq!(reloaded.settings.lock().unwrap().packs_dir.as_deref(), Some(root.to_string_lossy().as_ref()));
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn only_pack_files_inside_the_pack_folder_can_be_read() {
        let root = temp("range");
        std::fs::write(root.join("a.dungeondraft_pack"), b"0123456789").unwrap();
        std::fs::write(root.join("notes.txt"), b"x").unwrap();
        let state = PackState::load(root.join("config"), root.join("cache"));
        *state.settings.lock().unwrap() = Settings { packs_dir: Some(root.to_string_lossy().into()), ..Settings::default() };
        if std::env::var("LUMENCARTA_PACKS_DIR").is_ok() {
            return; // the environment overrides the folder; covered by the TypeScript tests
        }
        assert_eq!(read_range(&state, "a.dungeondraft_pack", 2, 3).unwrap(), b"234");
        assert!(read_range(&state, "a.dungeondraft_pack", 8, 5).unwrap_err().contains("cannot read 5 bytes"));
        assert!(read_range(&state, "../etc/passwd", 0, 1).is_err());
        assert!(read_range(&state, "notes.txt", 0, 1).unwrap_err().contains("Not a pack file"));
        assert!(read_range(&state, ".hidden.dungeondraft_pack", 0, 1).is_err());
        assert_eq!(pack_size(&state, "a.dungeondraft_pack").unwrap(), 10);
        assert!(is_pack_file("b.lcpack") && is_pack_file("C.LCPACK") && !is_pack_file("b.zip"));
        let files = list_pack_files(&state).unwrap();
        assert_eq!(files.len(), 1);
        assert!(files[0].stamp.starts_with("10@"));
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn percent_decoding_restores_cache_keys() {
        assert_eq!(percent_decode("a.dungeondraft_pack%0A10%401").unwrap(), "a.dungeondraft_pack\n10@1");
        assert_eq!(percent_decode("Sk%C3%B8ll").unwrap(), "Skøll");
        assert!(percent_decode("%4").is_err());
        assert!(percent_decode("%zz").is_err());
    }

    #[test]
    fn cache_files_are_named_by_hash_in_known_areas() {
        let root = temp("cache");
        let state = PackState::load(root.join("config"), root.join("cache"));
        let file = cache_file(&state, "index", "a.dungeondraft_pack\n10@1", "json").unwrap();
        assert!(file.starts_with(root.join("cache").join("index")));
        assert_eq!(file.file_name().unwrap().len(), 64 + 5);
        assert!(cache_file(&state, "../x", "k", "json").is_err());
        write_atomic(&file, b"{}").unwrap();
        assert_eq!(std::fs::read(&file).unwrap(), b"{}");
        std::fs::remove_dir_all(&root).unwrap();
    }
}

#[cfg(test)]
mod install_tests {
    use super::*;

    #[test]
    fn installs_lumencarta_packs_only_and_asks_before_replacing() {
        let root = std::env::temp_dir().join(format!("lumencarta-install-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let folder = root.join("packs");
        std::fs::create_dir_all(&folder).unwrap();
        let state = PackState::load(root.join("config"), root.join("cache"));
        state.set_packs_dir(folder.to_string_lossy().into()).unwrap();
        let pack = root.join("forest.lcpack");
        std::fs::write(&pack, b"PK v1").unwrap();
        assert_eq!(install_pack(&state, &pack, false).unwrap(), "forest.lcpack");
        assert_eq!(std::fs::read(folder.join("forest.lcpack")).unwrap(), b"PK v1");
        std::fs::write(&pack, b"PK v2").unwrap();
        assert_eq!(install_pack(&state, &pack, false).unwrap_err(), "exists:forest.lcpack");
        install_pack(&state, &pack, true).unwrap();
        assert_eq!(std::fs::read(folder.join("forest.lcpack")).unwrap(), b"PK v2");
        let dd = root.join("x.dungeondraft_pack");
        std::fs::write(&dd, b"GDPC").unwrap();
        assert!(install_pack(&state, &dd, false).unwrap_err().contains("Only Lumencarta packs"));
        assert!(!folder.join("x.dungeondraft_pack").exists());
    }
}
