//! Autosave recovery files (P11-03, Q-076): copies of unsaved maps in
//! `<cache>/lumencarta/recovery/<map id>.json`, never the user's own files.

use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::packs::{cache_dir, write_atomic};

pub fn recovery_dir() -> PathBuf {
    cache_dir().join("recovery")
}

/// Map IDs become file names: only letters, digits, `-` and `_`, at most 100 characters.
fn file_for(dir: &Path, id: &str) -> Result<PathBuf, String> {
    let ok = !id.is_empty()
        && id.len() <= 100
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if ok {
        Ok(dir.join(format!("{id}.json")))
    } else {
        Err(format!("Invalid map ID for a recovery file: {id}"))
    }
}

pub fn write(dir: &Path, id: &str, text: &str) -> Result<(), String> {
    write_atomic(&file_for(dir, id)?, text.as_bytes())
}

pub fn remove(dir: &Path, id: &str) -> Result<(), String> {
    match std::fs::remove_file(file_for(dir, id)?) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[derive(Serialize, Debug, PartialEq)]
pub struct RecoveryFile {
    pub id: String,
    pub text: String,
}

/// Every recovery file (unreadable ones are skipped).
pub fn list(dir: &Path) -> Vec<RecoveryFile> {
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut files: Vec<RecoveryFile> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let id = name.strip_suffix(".json")?.to_owned();
            let text = std::fs::read_to_string(e.path()).ok()?;
            Some(RecoveryFile { id, text })
        })
        .collect();
    files.sort_by(|a, b| a.id.cmp(&b.id));
    files
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_lists_and_removes_recovery_files() {
        let dir = std::env::temp_dir().join(format!("lumencarta-recovery-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        assert!(list(&dir).is_empty());
        write(&dir, "map-1", "{\"a\":1}").unwrap();
        write(&dir, "map_2", "{}").unwrap();
        assert_eq!(
            list(&dir),
            vec![
                RecoveryFile { id: "map-1".into(), text: "{\"a\":1}".into() },
                RecoveryFile { id: "map_2".into(), text: "{}".into() },
            ]
        );
        remove(&dir, "map-1").unwrap();
        remove(&dir, "map-1").unwrap(); // already gone: fine
        assert_eq!(list(&dir).len(), 1);
        assert!(write(&dir, "../escape", "x").is_err());
        assert!(write(&dir, "", "x").is_err());
        assert!(remove(&dir, "a/b").is_err());
    }
}
