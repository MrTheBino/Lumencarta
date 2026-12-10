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
