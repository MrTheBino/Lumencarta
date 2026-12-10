//! Plugin folders and the user's permission decisions (ADR-0019). The frontend checks the
//! manifests and runs the plugins in Web Workers; this module only reads the folders and stores
//! the decisions in `plugins.json`, the same file the MCP server reads.

use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::{json, Value};

use crate::packs::{config_dir, write_atomic};

/// `LUMENCARTA_PLUGINS_DIR`, else `<config>/lumencarta/plugins` (same as the MCP server).
pub fn plugins_dir() -> PathBuf {
    match std::env::var_os("LUMENCARTA_PLUGINS_DIR").filter(|v| !v.is_empty()) {
        Some(dir) => PathBuf::from(dir),
        None => config_dir().join("plugins"),
    }
}

pub fn grants_file() -> PathBuf {
    config_dir().join("plugins.json")
}

/// One folder in the plugin folder: its plugin.json and script, or why they cannot be read.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PluginFolder {
    pub folder: String,
    pub manifest: Option<String>,
    pub code: Option<String>,
    pub error: Option<String>,
}

const PERMISSIONS: [&str; 2] = ["files.read", "files.write"];

/// A plain file name ending in `.js`, so `main` cannot point outside the plugin's folder.
fn is_script_name(name: &str) -> bool {
    name.ends_with(".js")
        && !name.starts_with('.')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

fn is_plugin_id(id: &str) -> bool {
    let mut chars = id.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_lowercase())
        && id.len() <= 40
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Reads every plugin folder; a missing plugin folder means no plugins.
pub fn list_plugins(dir: &Path) -> Vec<PluginFolder> {
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut folders: Vec<String> = entries
        .flatten()
        .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
        .map(|e| e.file_name().to_string_lossy().into_owned())
        // Hidden folders are an install in progress or the version it replaces.
        .filter(|name| !name.starts_with('.'))
        .collect();
    folders.sort();
    folders.into_iter().map(|folder| read_plugin(dir, folder)).collect()
}

fn read_plugin(dir: &Path, folder: String) -> PluginFolder {
    let fail = |folder: String, manifest: Option<String>, error: String| PluginFolder {
        folder,
        manifest,
        code: None,
        error: Some(error),
    };
    let Ok(manifest) = std::fs::read_to_string(dir.join(&folder).join("plugin.json")) else {
        return fail(folder, None, "No plugin.json in this folder.".into());
    };
    let main = serde_json::from_str::<Value>(&manifest)
        .ok()
        .and_then(|v| v.get("main").and_then(Value::as_str).map(str::to_owned));
    let Some(main) = main.filter(|m| is_script_name(m)) else {
        // The frontend explains what is wrong with plugin.json.
        return PluginFolder { folder, manifest: Some(manifest), code: None, error: None };
    };
    match std::fs::read_to_string(dir.join(&folder).join(&main)) {
        Ok(code) => PluginFolder { folder, manifest: Some(manifest), code: Some(code), error: None },
        Err(_) => fail(folder, Some(manifest), format!("Cannot read its script \"{main}\".")),
    }
}

/// The stored decisions: `{ "permissions": { "<plugin id>": { "<permission>": "granted" | "denied" } } }`.
pub fn read_grants(file: &Path) -> Value {
    std::fs::read_to_string(file)
        .ok()
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .filter(|v| v.get("permissions").map(Value::is_object).unwrap_or(false))
        .unwrap_or_else(|| json!({ "permissions": {} }))
}

/// Stores the user's decision for one permission of one plugin.
pub fn set_grant(file: &Path, plugin_id: &str, permission: &str, decision: &str) -> Result<Value, String> {
    if !is_plugin_id(plugin_id) {
        return Err(format!("Invalid plugin ID: {plugin_id}"));
    }
    if !PERMISSIONS.contains(&permission) {
        return Err(format!("Unknown permission: {permission}"));
    }
    if decision != "granted" && decision != "denied" {
        return Err(format!("A decision is \"granted\" or \"denied\", not \"{decision}\"."));
    }
    let mut grants = read_grants(file);
    let plugins = grants
        .get_mut("permissions")
        .and_then(Value::as_object_mut)
        .ok_or("plugins.json has no permissions object")?;
    let entry = plugins.entry(plugin_id.to_owned()).or_insert_with(|| json!({}));
    if !entry.is_object() {
        *entry = json!({});
    }
    if let Some(map) = entry.as_object_mut() {
        map.insert(permission.to_owned(), Value::String(decision.to_owned()));
    }
    let text = serde_json::to_string_pretty(&grants).map_err(|e| e.to_string())?;
    write_atomic(file, text.as_bytes())?;
    Ok(grants)
}

/// A plain file name for a plugin file: letters, digits, `.`, `_`, `-`, not starting with `.`.
fn is_plugin_file_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 100
        && !name.starts_with('.')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

/// One file of a plugin to install (P11-05): a plain name and its text.
#[derive(serde::Deserialize, Debug)]
pub struct PluginFile {
    pub name: String,
    pub text: String,
}

/// Installs (or updates) a plugin: its files go into `<dir>/<id>/`, replacing an older version
/// at once (written next to it, then swapped). The frontend has checked plugin.json and asked
/// the user; this checks the ID and the file names again.
pub fn install(dir: &Path, id: &str, files: &[PluginFile]) -> Result<(), String> {
    if !is_plugin_id(id) {
        return Err(format!("Invalid plugin ID: {id}"));
    }
    if !files.iter().any(|f| f.name == "plugin.json") {
        return Err("A plugin needs a plugin.json.".into());
    }
    if let Some(bad) = files.iter().find(|f| !is_plugin_file_name(&f.name)) {
        return Err(format!("Invalid file name in the plugin: {}", bad.name));
    }
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let staging = dir.join(format!(".{id}.installing"));
    let _ = std::fs::remove_dir_all(&staging);
    std::fs::create_dir_all(&staging).map_err(|e| e.to_string())?;
    for f in files {
        std::fs::write(staging.join(&f.name), &f.text).map_err(|e| e.to_string())?;
    }
    let target = dir.join(id);
    let old = dir.join(format!(".{id}.old"));
    let _ = std::fs::remove_dir_all(&old);
    if target.exists() {
        std::fs::rename(&target, &old).map_err(|e| e.to_string())?;
    }
    if let Err(e) = std::fs::rename(&staging, &target) {
        let _ = std::fs::rename(&old, &target); // put the old version back
        return Err(e.to_string());
    }
    let _ = std::fs::remove_dir_all(&old);
    Ok(())
}

/// Removes an installed plugin's folder.
pub fn remove(dir: &Path, id: &str) -> Result<(), String> {
    if !is_plugin_id(id) {
        return Err(format!("Invalid plugin ID: {id}"));
    }
    match std::fs::remove_dir_all(dir.join(id)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// The plain files of a plugin folder chosen to install (no subfolders), with their text.
pub fn read_folder(folder: &Path) -> Result<Vec<(String, String)>, String> {
    let entries = std::fs::read_dir(folder).map_err(|e| format!("Cannot read {}: {e}", folder.display()))?;
    let mut files = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !entry.file_type().map(|t| t.is_file()).unwrap_or(false) || !is_plugin_file_name(&name) {
            continue;
        }
        if let Ok(text) = std::fs::read_to_string(entry.path()) {
            files.push((name, text));
        }
    }
    files.sort();
    Ok(files)
}

/// Switches a plugin off (it is not loaded) or on again; kept in plugins.json under `disabled`.
pub fn set_enabled(file: &Path, plugin_id: &str, enabled: bool) -> Result<Value, String> {
    if !is_plugin_id(plugin_id) {
        return Err(format!("Invalid plugin ID: {plugin_id}"));
    }
    let mut grants = read_grants(file);
    let mut disabled: Vec<String> = grants
        .get("disabled")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect())
        .unwrap_or_default();
    disabled.retain(|d| d != plugin_id);
    if !enabled {
        disabled.push(plugin_id.to_owned());
    }
    disabled.sort();
    if let Some(obj) = grants.as_object_mut() {
        obj.insert("disabled".into(), json!(disabled));
    }
    let text = serde_json::to_string_pretty(&grants).map_err(|e| e.to_string())?;
    write_atomic(file, text.as_bytes())?;
    Ok(grants)
}

/// Forgets a removed plugin's permission decisions and whether it was switched off.
pub fn forget(file: &Path, plugin_id: &str) -> Result<Value, String> {
    let mut grants = read_grants(file);
    if let Some(perms) = grants.get_mut("permissions").and_then(Value::as_object_mut) {
        perms.remove(plugin_id);
    }
    if let Some(disabled) = grants.get_mut("disabled").and_then(Value::as_array_mut) {
        disabled.retain(|v| v.as_str() != Some(plugin_id));
    }
    let text = serde_json::to_string_pretty(&grants).map_err(|e| e.to_string())?;
    write_atomic(file, text.as_bytes())?;
    Ok(grants)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lumencarta-plugins-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn add(dir: &Path, folder: &str, manifest: &str, files: &[(&str, &str)]) {
        let d = dir.join(folder);
        std::fs::create_dir_all(&d).unwrap();
        std::fs::write(d.join("plugin.json"), manifest).unwrap();
        for (name, text) in files {
            std::fs::write(d.join(name), text).unwrap();
        }
    }

    #[test]
    fn lists_plugin_folders_with_manifest_and_script() {
        let dir = temp_dir("list");
        add(&dir, "b-traps", r#"{"main":"plugin.js"}"#, &[("plugin.js", "code")]);
        add(&dir, "a-escape", r#"{"main":"../../secret.js"}"#, &[]);
        add(&dir, "c-missing", r#"{"main":"gone.js"}"#, &[]);
        std::fs::create_dir_all(dir.join("d-empty")).unwrap();
        std::fs::write(dir.join("loose-file.txt"), "x").unwrap();
        let list = list_plugins(&dir);
        assert_eq!(
            list,
            vec![
                PluginFolder {
                    folder: "a-escape".into(),
                    manifest: Some(r#"{"main":"../../secret.js"}"#.into()),
                    code: None,
                    error: None
                },
                PluginFolder {
                    folder: "b-traps".into(),
                    manifest: Some(r#"{"main":"plugin.js"}"#.into()),
                    code: Some("code".into()),
                    error: None
                },
                PluginFolder {
                    folder: "c-missing".into(),
                    manifest: Some(r#"{"main":"gone.js"}"#.into()),
                    code: None,
                    error: Some("Cannot read its script \"gone.js\".".into())
                },
                PluginFolder {
                    folder: "d-empty".into(),
                    manifest: None,
                    code: None,
                    error: Some("No plugin.json in this folder.".into())
                },
            ]
        );
        assert!(list_plugins(&dir.join("nope")).is_empty());
    }

    #[test]
    fn stores_permission_decisions() {
        let dir = temp_dir("grants");
        let file = dir.join("plugins.json");
        assert_eq!(read_grants(&file), json!({ "permissions": {} }));
        set_grant(&file, "random-traps", "files.read", "granted").unwrap();
        set_grant(&file, "random-traps", "files.write", "denied").unwrap();
        set_grant(&file, "other", "files.read", "denied").unwrap();
        assert_eq!(
            read_grants(&file),
            json!({ "permissions": {
                "random-traps": { "files.read": "granted", "files.write": "denied" },
                "other": { "files.read": "denied" }
            } })
        );
        assert!(set_grant(&file, "Bad ID", "files.read", "granted").is_err());
        assert!(set_grant(&file, "x", "network", "granted").is_err());
        assert!(set_grant(&file, "x", "files.read", "maybe").is_err());
        std::fs::write(&file, "not json").unwrap();
        assert_eq!(read_grants(&file), json!({ "permissions": {} }));
    }

    fn file(name: &str, text: &str) -> PluginFile {
        PluginFile { name: name.into(), text: text.into() }
    }

    #[test]
    fn installs_updates_and_removes_plugins() {
        let dir = temp_dir("install");
        install(&dir, "traps", &[file("plugin.json", "{\"v\":1}"), file("plugin.js", "one")]).unwrap();
        assert_eq!(std::fs::read_to_string(dir.join("traps/plugin.js")).unwrap(), "one");
        // An update replaces the whole folder: files of the old version do not stay.
        std::fs::write(dir.join("traps/old.txt"), "x").unwrap();
        install(&dir, "traps", &[file("plugin.json", "{\"v\":2}"), file("plugin.js", "two")]).unwrap();
        assert_eq!(std::fs::read_to_string(dir.join("traps/plugin.js")).unwrap(), "two");
        assert!(!dir.join("traps/old.txt").exists());
        assert!(!dir.join(".traps.old").exists() && !dir.join(".traps.installing").exists());
        remove(&dir, "traps").unwrap();
        assert!(!dir.join("traps").exists());
        remove(&dir, "traps").unwrap(); // already gone: fine
    }

    #[test]
    fn refuses_unsafe_plugins() {
        let dir = temp_dir("refuse");
        let ok = [file("plugin.json", "{}")];
        assert!(install(&dir, "../escape", &ok).is_err());
        assert!(install(&dir, "Bad ID", &ok).is_err());
        assert!(install(&dir, "x1", &[file("plugin.js", "x")]).is_err());
        assert!(install(&dir, "x1", &[file("plugin.json", "{}"), file("../a.js", "x")]).is_err());
        assert!(install(&dir, "x1", &[file("plugin.json", "{}"), file("sub/a.js", "x")]).is_err());
        assert!(install(&dir, "x1", &[file("plugin.json", "{}"), file(".hidden", "x")]).is_err());
        assert!(remove(&dir, "..").is_err());
    }

    #[test]
    fn reads_the_plain_files_of_a_folder() {
        let dir = temp_dir("folder");
        add(&dir, "p", "{}", &[("plugin.js", "code")]);
        std::fs::create_dir_all(dir.join("p/sub")).unwrap();
        std::fs::write(dir.join("p/.secret"), "x").unwrap();
        assert_eq!(
            read_folder(&dir.join("p")).unwrap(),
            vec![("plugin.js".to_owned(), "code".to_owned()), ("plugin.json".to_owned(), "{}".to_owned())]
        );
        assert!(read_folder(&dir.join("nope")).is_err());
    }

    #[test]
    fn switches_plugins_off_and_on_and_forgets_removed_ones() {
        let dir = temp_dir("enable");
        let f = dir.join("plugins.json");
        set_grant(&f, "a", "files.read", "granted").unwrap();
        set_enabled(&f, "a", false).unwrap();
        set_enabled(&f, "b", false).unwrap();
        assert_eq!(read_grants(&f)["disabled"], json!(["a", "b"]));
        set_enabled(&f, "a", true).unwrap();
        assert_eq!(read_grants(&f)["disabled"], json!(["b"]));
        forget(&f, "b").unwrap();
        forget(&f, "a").unwrap();
        assert_eq!(read_grants(&f), json!({ "permissions": {}, "disabled": [] }));
        assert!(set_enabled(&f, "Bad", false).is_err());
    }

    #[test]
    fn script_names_stay_inside_the_folder() {
        assert!(is_script_name("plugin.js"));
        assert!(is_script_name("random-traps.min.js"));
        assert!(!is_script_name("../plugin.js"));
        assert!(!is_script_name("sub/plugin.js"));
        assert!(!is_script_name(".hidden.js"));
        assert!(!is_script_name("plugin.ts"));
    }
}
