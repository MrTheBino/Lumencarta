//! Writes a Lumencarta pack (`.lcpack`, ADR-0018) from a plan made by `planPack` in TypeScript
//! (ADR-0022). The zip layout is exactly that of `packages/ddpack/src/lcpack/zip.ts` (stored files,
//! no extra fields, a fixed DOS date, zip64 records for large packs), so the same plan gives the same
//! bytes in Node and here; `same_bytes_as_typescript` checks it.
//!
//! Image bytes never pass through the webview: user files and entries of the opened pack are read
//! here in chunks, once for the CRC and once to copy.

use serde::Deserialize;
use std::fs::File;
use std::io::{BufWriter, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

const LOCAL: u32 = 0x0403_4b50;
const CENTRAL: u32 = 0x0201_4b50;
const END: u32 = 0x0605_4b50;
const END64: u32 = 0x0606_4b50;
const LOCATOR64: u32 = 0x0706_4b50;
const MAX32: u64 = 0xffff_ffff;
/// DOS date 1980-01-01, as in zip.ts.
const DOS_DATE: u16 = 0x0021;
const CHUNK: usize = 1 << 20;

/// One file of the pack, as `PlannedFile` in plan.ts.
#[derive(Deserialize, Debug, Clone)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum PlannedFile {
    Bytes { path: String, bytes: Vec<u8> },
    File { path: String, file: String },
    Pack { path: String, offset: u64, size: u64 },
}

impl PlannedFile {
    fn path(&self) -> &str {
        match self {
            PlannedFile::Bytes { path, .. } | PlannedFile::File { path, .. } | PlannedFile::Pack { path, .. } => path,
        }
    }
}

struct Entry {
    path: String,
    size: u64,
    crc: u32,
    offset: u64,
}

fn crc_table() -> [u32; 256] {
    let mut table = [0u32; 256];
    for (n, slot) in table.iter_mut().enumerate() {
        let mut c = n as u32;
        for _ in 0..8 {
            c = if c & 1 != 0 { 0xedb8_8320 ^ (c >> 1) } else { c >> 1 };
        }
        *slot = c;
    }
    table
}

/// Reads `size` bytes from `reader` in chunks, calling `each` for every chunk.
fn chunks(reader: &mut impl Read, size: u64, mut each: impl FnMut(&[u8]) -> Result<(), String>) -> Result<(), String> {
    let mut left = size;
    let mut buf = vec![0u8; CHUNK];
    while left > 0 {
        let n = left.min(CHUNK as u64) as usize;
        reader.read_exact(&mut buf[..n]).map_err(|e| format!("{e}"))?;
        each(&buf[..n])?;
        left -= n as u64;
    }
    Ok(())
}

/// Opens the source of a planned file at its start; returns the reader and the byte count.
fn open_source(f: &PlannedFile, opened: Option<&Path>) -> Result<(Box<dyn Read>, u64), String> {
    match f {
        PlannedFile::Bytes { bytes, .. } => Ok((Box::new(std::io::Cursor::new(bytes.clone())), bytes.len() as u64)),
        PlannedFile::File { path, file } => {
            let handle = File::open(file).map_err(|e| format!("Cannot read \"{file}\" for {path}: {e}"))?;
            let size = handle.metadata().map_err(|e| format!("Cannot read \"{file}\" for {path}: {e}"))?.len();
            Ok((Box::new(handle), size))
        }
        PlannedFile::Pack { path, offset, size } => {
            let pack = opened.ok_or_else(|| format!("{path} comes from the opened pack, but no pack file was given."))?;
            let mut handle = File::open(pack).map_err(|e| format!("Cannot read the opened pack {}: {e}", pack.display()))?;
            let len = handle.metadata().map_err(|e| format!("{e}"))?.len();
            if offset + size > len {
                return Err(format!("The opened pack ended early while copying {path}; was it changed on disk?"));
            }
            handle.seek(SeekFrom::Start(*offset)).map_err(|e| format!("{e}"))?;
            Ok((Box::new(handle.take(*size)), *size))
        }
    }
}

fn local_header(path: &str, size: u64, crc: u32) -> Result<Vec<u8>, String> {
    if size >= MAX32 {
        return Err(format!("{path} is 4 GiB or larger; a pack cannot hold it."));
    }
    let name = path.as_bytes();
    let mut out = Vec::with_capacity(30 + name.len());
    out.extend_from_slice(&LOCAL.to_le_bytes());
    out.extend_from_slice(&45u16.to_le_bytes());
    out.extend_from_slice(&0x0800u16.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // stored
    out.extend_from_slice(&0u16.to_le_bytes()); // time
    out.extend_from_slice(&DOS_DATE.to_le_bytes());
    out.extend_from_slice(&crc.to_le_bytes());
    out.extend_from_slice(&(size as u32).to_le_bytes());
    out.extend_from_slice(&(size as u32).to_le_bytes());
    out.extend_from_slice(&(name.len() as u16).to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // no extra field
    out.extend_from_slice(name);
    Ok(out)
}

fn central_directory(entries: &[Entry], cd_offset: u64) -> Vec<u8> {
    let mut out = Vec::new();
    for e in entries {
        let name = e.path.as_bytes();
        let big = e.offset >= MAX32;
        out.extend_from_slice(&CENTRAL.to_le_bytes());
        out.extend_from_slice(&45u16.to_le_bytes());
        out.extend_from_slice(&45u16.to_le_bytes());
        out.extend_from_slice(&0x0800u16.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes()); // stored
        out.extend_from_slice(&0u16.to_le_bytes()); // time
        out.extend_from_slice(&DOS_DATE.to_le_bytes());
        out.extend_from_slice(&e.crc.to_le_bytes());
        out.extend_from_slice(&(e.size as u32).to_le_bytes());
        out.extend_from_slice(&(e.size as u32).to_le_bytes());
        out.extend_from_slice(&(name.len() as u16).to_le_bytes());
        out.extend_from_slice(&(if big { 12u16 } else { 0 }).to_le_bytes());
        out.extend_from_slice(&[0u8; 10]); // comment length, disk, internal and external attributes
        out.extend_from_slice(&(if big { MAX32 as u32 } else { e.offset as u32 }).to_le_bytes());
        out.extend_from_slice(name);
        if big {
            out.extend_from_slice(&1u16.to_le_bytes());
            out.extend_from_slice(&8u16.to_le_bytes());
            out.extend_from_slice(&e.offset.to_le_bytes());
        }
    }
    let cd_size = out.len() as u64;
    let zip64 = entries.len() >= 0xffff || cd_offset + cd_size >= MAX32;
    if zip64 {
        let end64_at = cd_offset + cd_size;
        let n = entries.len() as u64;
        out.extend_from_slice(&END64.to_le_bytes());
        out.extend_from_slice(&44u64.to_le_bytes());
        out.extend_from_slice(&45u16.to_le_bytes());
        out.extend_from_slice(&45u16.to_le_bytes());
        out.extend_from_slice(&[0u8; 8]); // disk numbers
        out.extend_from_slice(&n.to_le_bytes());
        out.extend_from_slice(&n.to_le_bytes());
        out.extend_from_slice(&cd_size.to_le_bytes());
        out.extend_from_slice(&cd_offset.to_le_bytes());
        out.extend_from_slice(&LOCATOR64.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&end64_at.to_le_bytes());
        out.extend_from_slice(&1u32.to_le_bytes());
    }
    let count = if zip64 { 0xffff } else { entries.len() as u16 };
    out.extend_from_slice(&END.to_le_bytes());
    out.extend_from_slice(&[0u8; 4]); // disk numbers
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&(if zip64 { MAX32 as u32 } else { cd_size as u32 }).to_le_bytes());
    out.extend_from_slice(&(if zip64 { MAX32 as u32 } else { cd_offset as u32 }).to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // comment length
    out
}

fn tmp_path(out: &Path) -> PathBuf {
    let mut name = out.as_os_str().to_owned();
    name.push(".tmp");
    PathBuf::from(name)
}

/// Writes the plan to `out` (through `<out>.tmp`, renamed when complete). Returns the pack's size.
pub fn write_pack(plan: &[PlannedFile], out: &Path, opened: Option<&Path>) -> Result<u64, String> {
    let name = out.to_string_lossy();
    if !name.ends_with(".lcpack") && !name.ends_with(".lcscene") {
        return Err(format!("A pack must be saved as .lcpack (a scene as .lcscene): {}", out.display()));
    }
    let tmp = tmp_path(out);
    let result = (|| -> Result<u64, String> {
        let table = crc_table();
        let mut writer = BufWriter::new(File::create(&tmp).map_err(|e| format!("Cannot write {}: {e}", tmp.display()))?);
        let mut entries = Vec::with_capacity(plan.len());
        let mut offset = 0u64;
        for f in plan {
            // First pass: the CRC (the local header needs it before the data).
            let (mut reader, size) = open_source(f, opened)?;
            let mut c = 0xffff_ffffu32;
            chunks(&mut reader, size, |b| {
                for &byte in b {
                    c = table[((c ^ u32::from(byte)) & 255) as usize] ^ (c >> 8);
                }
                Ok(())
            })
            .map_err(|e| format!("Cannot read {}: {e}", f.path()))?;
            let crc = c ^ 0xffff_ffff;
            let header = local_header(f.path(), size, crc)?;
            writer.write_all(&header).map_err(|e| format!("{e}"))?;
            // Second pass: the bytes.
            let (mut reader, _) = open_source(f, opened)?;
            chunks(&mut reader, size, |b| writer.write_all(b).map_err(|e| format!("{e}")))
                .map_err(|e| format!("Cannot copy {}: {e}", f.path()))?;
            entries.push(Entry { path: f.path().to_string(), size, crc, offset });
            offset += header.len() as u64 + size;
        }
        writer.write_all(&central_directory(&entries, offset)).map_err(|e| format!("{e}"))?;
        writer.flush().map_err(|e| format!("{e}"))?;
        writer.get_ref().sync_all().map_err(|e| format!("{e}"))?;
        Ok(std::fs::metadata(&tmp).map_err(|e| format!("{e}"))?.len())
    })();
    match result {
        Ok(size) => {
            std::fs::rename(&tmp, out).map_err(|e| format!("Cannot save {}: {e}", out.display()))?;
            Ok(size)
        }
        Err(e) => {
            let _ = std::fs::remove_file(&tmp);
            Err(e)
        }
    }
}

/// Image files below a folder, sorted (adding a whole folder to a pack).
pub fn image_files(dir: &Path) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        for entry in std::fs::read_dir(&d).map_err(|e| format!("Cannot read {}: {e}", d.display()))? {
            let path = entry.map_err(|e| format!("{e}"))?.path();
            let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            if name.starts_with('.') {
                continue;
            }
            if path.is_dir() {
                stack.push(path);
            } else {
                let lower = name.to_lowercase();
                if [".png", ".webp", ".jpg", ".jpeg"].iter().any(|ext| lower.ends_with(ext)) {
                    out.push(path.to_string_lossy().to_string());
                }
            }
        }
    }
    out.sort();
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::{Digest, Sha256};

    fn dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("lumencarta-pack-write-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// The fixed plan of the cross-check; `test/plan-cross-check.test.ts` writes the same in Node.
    fn cross_check_plan(image: &Path) -> Vec<PlannedFile> {
        vec![
            PlannedFile::Bytes { path: "pack.json".into(), bytes: b"{\"format\":\"lumencarta-pack\"}\n".to_vec() },
            PlannedFile::Bytes { path: "tags.json".into(), bytes: b"{\"tags\":{}}\n".to_vec() },
            PlannedFile::File { path: "textures/objects/a_1x1.png".into(), file: image.to_string_lossy().into() },
        ]
    }

    #[test]
    fn same_bytes_as_typescript() {
        let d = dir("cross");
        let image = d.join("a.png");
        std::fs::write(&image, (0u8..=255).cycle().take(5000).collect::<Vec<u8>>()).unwrap();
        let out = d.join("x.lcpack");
        write_pack(&cross_check_plan(&image), &out, None).unwrap();
        let hash = format!("{:x}", Sha256::digest(std::fs::read(&out).unwrap()));
        // The same constant is asserted by packages/ddpack/test/plan-cross-check.test.ts.
        assert_eq!(hash, "5388bc6700bb9a72a30a1484245f6821bdf012129adafa8c420854410134f8d6");
    }

    #[test]
    fn copies_entries_of_the_opened_pack_and_saves_over_it() {
        let d = dir("copy");
        let image = d.join("a.png");
        std::fs::write(&image, b"0123456789").unwrap();
        let pack = d.join("p.lcpack");
        write_pack(&cross_check_plan(&image), &pack, None).unwrap();
        let bytes = std::fs::read(&pack).unwrap();
        // The image's data starts after its 30-byte header and name.
        let name = "textures/objects/a_1x1.png";
        let at = bytes.windows(name.len()).position(|w| w == name.as_bytes()).unwrap() + name.len();
        let plan = vec![
            PlannedFile::Bytes { path: "pack.json".into(), bytes: b"{}\n".to_vec() },
            PlannedFile::Pack { path: name.into(), offset: at as u64, size: 10 },
        ];
        write_pack(&plan, &pack, Some(&pack)).unwrap();
        let after = std::fs::read(&pack).unwrap();
        assert!(after.windows(10).any(|w| w == b"0123456789"));
        assert!(!tmp_path(&pack).exists());
    }

    #[test]
    fn refuses_bad_input_with_clear_errors_and_leaves_nothing() {
        let d = dir("bad");
        let out = d.join("x.lcpack");
        let missing = vec![PlannedFile::File { path: "textures/objects/a.png".into(), file: d.join("gone.png").to_string_lossy().into() }];
        let err = write_pack(&missing, &out, None).unwrap_err();
        assert!(err.contains("Cannot read") && err.contains("gone.png"), "{err}");
        assert!(!out.exists() && !tmp_path(&out).exists());
        let from_pack = vec![PlannedFile::Pack { path: "a.png".into(), offset: 0, size: 4 }];
        assert!(write_pack(&from_pack, &out, None).unwrap_err().contains("no pack file was given"));
        assert!(write_pack(&[], &d.join("x.zip"), None).unwrap_err().contains(".lcpack"));
    }

    #[test]
    fn lists_image_files_of_a_folder() {
        let d = dir("list");
        std::fs::create_dir_all(d.join("sub")).unwrap();
        for f in ["b.PNG", "sub/a.webp", "notes.txt", ".hidden.png"] {
            std::fs::write(d.join(f), b"x").unwrap();
        }
        let files = image_files(&d).unwrap();
        // The system's separator (Windows: backslashes, R-02).
        let names: Vec<String> = files
            .iter()
            .map(|f| std::path::Path::new(f).file_name().unwrap().to_string_lossy().into_owned())
            .collect();
        assert_eq!(names, vec!["b.PNG", "a.webp"]);
    }
}
