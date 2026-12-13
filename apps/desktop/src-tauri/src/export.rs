//! Writes exported map images (ADR-0013). The frontend renders the map in tiles and sends whole
//! rows (RGBA, top to bottom); this module streams them into a PNG, WebP or dd2vtt file, so the
//! full image never sits in the webview. Files are written to a temporary file and renamed when
//! complete; a cancelled or failed export leaves nothing behind.

use base64::Engine;
use std::collections::HashMap;
use std::fs::File;
use std::io::{BufReader, BufWriter, Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

/// PNG viewers and Foundry handle large images poorly beyond this; the format allows more.
pub const MAX_PNG_SIDE: u32 = 65_535;
/// Hard limit of the WebP format.
pub const MAX_WEBP_SIDE: u32 = 16_383;
/// What the dd2vtt JSON from the frontend must end with: the image comes last (packages/export).
const DD2VTT_TAIL: &str = "\"image\":\"\"}";

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    Png,
    Webp,
    /// WebP with its alpha channel (the transparent floors of a Foundry scene, ADR-0020).
    #[serde(rename = "webp-alpha")]
    WebpAlpha,
    Dd2vtt,
}

impl Format {
    fn extension(self) -> &'static str {
        match self {
            Format::Png => ".png",
            Format::Webp | Format::WebpAlpha => ".webp",
            Format::Dd2vtt => ".dd2vtt",
        }
    }
}

enum Sink {
    /// PNG rows streamed into `png_tmp`.
    Png(Box<png::StreamWriter<'static, BufWriter<File>>>),
    /// WebP needs the whole image: RGB rows are collected here.
    Webp(Vec<u8>),
}

struct Job {
    format: Format,
    path: PathBuf,
    png_tmp: Option<PathBuf>,
    width: u32,
    height: u32,
    rows: u32,
    sink: Option<Sink>,
    /// dd2vtt: the JSON without the image value (ends with `"image":"`).
    dd2vtt_head: Option<String>,
    /// WebP: 1 (smallest) to 100 (best); None: without loss.
    quality: Option<u8>,
}

impl Job {
    fn cleanup(&self) {
        if let Some(tmp) = &self.png_tmp {
            let _ = std::fs::remove_file(tmp);
        }
        let _ = std::fs::remove_file(tmp_path(&self.path));
    }
}

fn tmp_path(path: &std::path::Path) -> PathBuf {
    let mut s = path.as_os_str().to_owned();
    s.push(".tmp");
    PathBuf::from(s)
}

/// Running exports, by ID.
#[derive(Default)]
pub struct Exports {
    jobs: Mutex<HashMap<u64, Job>>,
    next: AtomicU64,
}

impl Exports {
    /// Starts an export to `path`. For dd2vtt, `dd2vtt` is the file's JSON with an empty image. For
    /// WebP, `quality` is 1 to 100, or None for an image without loss (Q-175).
    pub fn begin(
        &self,
        path: String,
        format: Format,
        width: u32,
        height: u32,
        dd2vtt: Option<String>,
        quality: Option<u8>,
    ) -> Result<u64, String> {
        if quality.is_some_and(|q| !(1..=100).contains(&q)) {
            return Err("The WebP quality must be between 1 and 100.".into());
        }
        if !path.to_lowercase().ends_with(format.extension()) {
            return Err(format!(
                "The file name must end in {}: {path}",
                format.extension()
            ));
        }
        let max = if matches!(format, Format::Webp | Format::WebpAlpha) {
            MAX_WEBP_SIDE
        } else {
            MAX_PNG_SIDE
        };
        if width == 0 || height == 0 || width > max || height > max {
            return Err(format!(
                "The image would be {width}×{height} px; {} allows 1 to {max} px per side. Lower the pixels per grid cell.",
                match format {
                    Format::Webp | Format::WebpAlpha => "WebP",
                    _ => "PNG",
                }
            ));
        }
        let dd2vtt_head = match (format, dd2vtt) {
            (Format::Dd2vtt, Some(json)) => match json.strip_suffix(DD2VTT_TAIL) {
                Some(head) => Some(format!("{head}\"image\":\"")),
                None => return Err("dd2vtt content must end with an empty \"image\" value.".into()),
            },
            (Format::Dd2vtt, None) => return Err("dd2vtt export needs the file content.".into()),
            _ => None,
        };
        let path = PathBuf::from(path);
        let (sink, png_tmp) = match format {
            Format::Webp | Format::WebpAlpha => {
                let channels = if format == Format::WebpAlpha { 4 } else { 3 };
                let bytes = (width as usize) * (height as usize) * channels;
                (Sink::Webp(Vec::with_capacity(bytes)), None)
            }
            Format::Png | Format::Dd2vtt => {
                let png_tmp = if format == Format::Png {
                    tmp_path(&path)
                } else {
                    let mut s = path.as_os_str().to_owned();
                    s.push(".png.tmp");
                    PathBuf::from(s)
                };
                let file = File::create(&png_tmp)
                    .map_err(|e| format!("Cannot write {}: {e}", png_tmp.display()))?;
                let mut encoder = png::Encoder::new(BufWriter::new(file), width, height);
                encoder.set_color(png::ColorType::Rgb);
                encoder.set_depth(png::BitDepth::Eight);
                let stream = encoder
                    .write_header()
                    .and_then(|w| w.into_stream_writer())
                    .map_err(|e| {
                        let _ = std::fs::remove_file(&png_tmp);
                        format!("Cannot start the PNG: {e}")
                    })?;
                (Sink::Png(Box::new(stream)), Some(png_tmp))
            }
        };
        let id = self.next.fetch_add(1, Ordering::Relaxed) + 1;
        self.jobs
            .lock()
            .map_err(|_| "export state poisoned")?
            .insert(
                id,
                Job {
                    format,
                    path,
                    png_tmp,
                    width,
                    height,
                    rows: 0,
                    sink: Some(sink),
                    dd2vtt_head,
                    quality,
                },
            );
        Ok(id)
    }

    /// Appends whole RGBA rows. Returns the number of rows received so far.
    pub fn rows(&self, id: u64, rgba: &[u8]) -> Result<u32, String> {
        let mut jobs = self.jobs.lock().map_err(|_| "export state poisoned")?;
        let job = jobs
            .get_mut(&id)
            .ok_or_else(|| format!("No running export {id}."))?;
        let row_bytes = job.width as usize * 4;
        if rgba.is_empty() || !rgba.len().is_multiple_of(row_bytes) {
            return Err(format!(
                "Export rows must be whole rows of {row_bytes} bytes, got {}.",
                rgba.len()
            ));
        }
        let count = (rgba.len() / row_bytes) as u32;
        if job.rows + count > job.height {
            return Err(format!(
                "Too many rows: {} of {}.",
                job.rows + count,
                job.height
            ));
        }
        let rgb: Vec<u8> = if job.format == Format::WebpAlpha {
            rgba.to_vec()
        } else {
            rgba.as_chunks::<4>()
                .0
                .iter()
                .flat_map(|p| [p[0], p[1], p[2]])
                .collect()
        };
        let result = match job.sink.as_mut() {
            Some(Sink::Png(w)) => w
                .write_all(&rgb)
                .map_err(|e| format!("Cannot write the PNG: {e}")),
            Some(Sink::Webp(buf)) => {
                buf.extend_from_slice(&rgb);
                Ok(())
            }
            None => Err("Export already finished.".to_string()),
        };
        if let Err(e) = result {
            if let Some(job) = jobs.remove(&id) {
                job.cleanup();
            }
            return Err(e);
        }
        job.rows += count;
        Ok(job.rows)
    }

    /// Completes the file once every row arrived. Returns the file size in bytes.
    pub fn finish(&self, id: u64) -> Result<u64, String> {
        let mut job = self
            .jobs
            .lock()
            .map_err(|_| "export state poisoned")?
            .remove(&id)
            .ok_or_else(|| format!("No running export {id}."))?;
        let result = finish_job(&mut job);
        if result.is_err() {
            job.cleanup();
        }
        result
    }

    /// Stops an export and removes its temporary files. Unknown IDs are ignored.
    pub fn cancel(&self, id: u64) {
        if let Ok(mut jobs) = self.jobs.lock() {
            if let Some(job) = jobs.remove(&id) {
                job.cleanup();
            }
        }
    }
}

/// WebP with loss. The alpha channel stays exact: floors of a scene would get fringes otherwise.
///
/// The format holds at most 512 KB of block headers, and the encoder fails beyond that. Measured on a
/// very detailed map at quality 90: the fast setting fits up to 12288 × 12288 px; the second one needs
/// fewer headers and takes longer; at the largest size the format allows, neither may fit.
fn encode_lossy(
    pixels: &[u8],
    width: u32,
    height: u32,
    alpha: bool,
    quality: u8,
) -> Result<webp::WebPMemory, String> {
    let mut config =
        webp::WebPConfig::new().map_err(|()| "Cannot start the WebP encoder.".to_string())?;
    config.quality = f32::from(quality);
    config.alpha_quality = 100;
    config.thread_level = 1;
    // Keeps thin coloured lines sharp; WebP stores colour at half the resolution.
    config.use_sharp_yuv = 1;
    let layout = if alpha {
        webp::PixelLayout::Rgba
    } else {
        webp::PixelLayout::Rgb
    };
    let mut encode = |method, partition_limit| {
        config.method = method;
        config.partition_limit = partition_limit;
        webp::Encoder::new(pixels, layout, width, height)
            .encode_advanced(&config)
            .map_err(|e| format!("{e:?}"))
    };
    encode(2, 0)
        .or_else(|e| {
            if e.contains(HEADERS_FULL) {
                encode(4, 100)
            } else {
                Err(e)
            }
        })
        .map_err(|e| webp_problem(&e, width, height))
}

/// libwebp's name for "more than 512 KB of block headers".
const HEADERS_FULL: &str = "PARTITION0_OVERFLOW";

fn webp_problem(error: &str, width: u32, height: u32) -> String {
    if error.contains(HEADERS_FULL) {
        format!("The image of {width}×{height} px has too much detail for a compressed WebP. Lower the pixels per grid cell, or export without loss.")
    } else {
        format!("Cannot encode the WebP: {error}")
    }
}

fn finish_job(job: &mut Job) -> Result<u64, String> {
    if job.rows != job.height {
        return Err(format!(
            "The export is incomplete: {} of {} rows.",
            job.rows, job.height
        ));
    }
    let tmp = tmp_path(&job.path);
    match job.sink.take() {
        Some(Sink::Png(w)) => w
            .finish()
            .map_err(|e| format!("Cannot finish the PNG: {e}"))?,
        Some(Sink::Webp(rgb)) => {
            let file =
                File::create(&tmp).map_err(|e| format!("Cannot write {}: {e}", tmp.display()))?;
            let mut out = BufWriter::new(file);
            let alpha = job.format == Format::WebpAlpha;
            match job.quality {
                Some(quality) => out
                    .write_all(&encode_lossy(&rgb, job.width, job.height, alpha, quality)?)
                    .map_err(|e| format!("Cannot write the WebP: {e}"))?,
                None => image_webp::WebPEncoder::new(&mut out)
                    .encode(
                        &rgb,
                        job.width,
                        job.height,
                        if alpha {
                            image_webp::ColorType::Rgba8
                        } else {
                            image_webp::ColorType::Rgb8
                        },
                    )
                    .map_err(|e| format!("Cannot encode the WebP: {e}"))?,
            }
            out.flush()
                .map_err(|e| format!("Cannot write the WebP: {e}"))?;
        }
        None => return Err("Export already finished.".into()),
    }
    if job.format == Format::Dd2vtt {
        let png_tmp = job.png_tmp.clone().ok_or("missing PNG")?;
        write_dd2vtt(
            &tmp,
            job.dd2vtt_head.as_deref().unwrap_or_default(),
            &png_tmp,
        )?;
        let _ = std::fs::remove_file(&png_tmp);
    }
    std::fs::rename(&tmp, &job.path)
        .map_err(|e| format!("Cannot write {}: {e}", job.path.display()))?;
    std::fs::metadata(&job.path)
        .map(|m| m.len())
        .map_err(|e| format!("{e}"))
}

/// Writes `head`, the PNG as base64 (streamed, in chunks of whole 3-byte groups), and the tail.
fn write_dd2vtt(
    out_path: &std::path::Path,
    head: &str,
    png: &std::path::Path,
) -> Result<(), String> {
    let err = |e: std::io::Error| format!("Cannot write {}: {e}", out_path.display());
    let mut out = BufWriter::new(File::create(out_path).map_err(err)?);
    out.write_all(head.as_bytes()).map_err(err)?;
    let mut input = BufReader::new(File::open(png).map_err(err)?);
    let mut chunk = vec![0u8; 3 * 256 * 1024];
    loop {
        let mut filled = 0;
        while filled < chunk.len() {
            let n = input.read(&mut chunk[filled..]).map_err(err)?;
            if n == 0 {
                break;
            }
            filled += n;
        }
        if filled == 0 {
            break;
        }
        out.write_all(
            base64::engine::general_purpose::STANDARD
                .encode(&chunk[..filled])
                .as_bytes(),
        )
        .map_err(err)?;
        if filled < chunk.len() {
            break;
        }
    }
    out.write_all(b"\"}").map_err(err)?;
    out.flush().map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dir(name: &str) -> PathBuf {
        let d =
            std::env::temp_dir().join(format!("lumencarta-export-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// 3×2 image: red, green, blue / white, black, grey.
    fn rows() -> Vec<u8> {
        [
            [255, 0, 0],
            [0, 255, 0],
            [0, 0, 255],
            [255, 255, 255],
            [0, 0, 0],
            [128, 128, 128],
        ]
        .iter()
        .flat_map(|p| [p[0], p[1], p[2], 255])
        .collect()
    }

    fn decode_png(bytes: &[u8]) -> (u32, u32, Vec<u8>) {
        let mut reader = png::Decoder::new(std::io::Cursor::new(bytes))
            .read_info()
            .unwrap();
        let mut buf = vec![0; reader.output_buffer_size().unwrap()];
        let info = reader.next_frame(&mut buf).unwrap();
        (info.width, info.height, buf[..info.buffer_size()].to_vec())
    }

    #[test]
    fn png_in_two_bands() {
        let d = dir("png");
        let path = d.join("map.png");
        let exports = Exports::default();
        let id = exports
            .begin(path.to_string_lossy().into(), Format::Png, 3, 2, None, None)
            .unwrap();
        let all = rows();
        assert_eq!(exports.rows(id, &all[..12]).unwrap(), 1);
        assert_eq!(exports.rows(id, &all[12..]).unwrap(), 2);
        assert!(exports.finish(id).unwrap() > 0);
        let (w, h, rgb) = decode_png(&std::fs::read(&path).unwrap());
        assert_eq!((w, h), (3, 2));
        assert_eq!(
            rgb,
            all.chunks(4)
                .flat_map(|p| [p[0], p[1], p[2]])
                .collect::<Vec<_>>()
        );
        assert_eq!(
            std::fs::read_dir(&d).unwrap().count(),
            1,
            "no temporary files left"
        );
    }

    #[test]
    fn dd2vtt_embeds_the_png() {
        let d = dir("dd2vtt");
        let path = d.join("map.dd2vtt");
        let exports = Exports::default();
        let json = r#"{"format":0.3,"image":""}"#.to_string();
        let id = exports
            .begin(
                path.to_string_lossy().into(),
                Format::Dd2vtt,
                3,
                2,
                Some(json),
                None,
            )
            .unwrap();
        exports.rows(id, &rows()).unwrap();
        exports.finish(id).unwrap();
        let text = std::fs::read_to_string(&path).unwrap();
        let value: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(value["format"], 0.3);
        let png = base64::engine::general_purpose::STANDARD
            .decode(value["image"].as_str().unwrap())
            .unwrap();
        assert_eq!(decode_png(&png).0, 3);
        assert_eq!(
            std::fs::read_dir(&d).unwrap().count(),
            1,
            "no temporary files left"
        );
    }

    #[test]
    fn webp_is_written() {
        let d = dir("webp");
        let path = d.join("map.webp");
        let exports = Exports::default();
        let id = exports
            .begin(
                path.to_string_lossy().into(),
                Format::Webp,
                3,
                2,
                None,
                None,
            )
            .unwrap();
        exports.rows(id, &rows()).unwrap();
        exports.finish(id).unwrap();
        let bytes = std::fs::read(&path).unwrap();
        assert_eq!(&bytes[..4], b"RIFF");
        assert_eq!(&bytes[8..12], b"WEBP");
    }

    #[test]
    fn webp_keeps_its_alpha_when_asked() {
        let d = dir("webp-alpha");
        let path = d.join("floor.webp");
        let exports = Exports::default();
        let id = exports
            .begin(
                path.to_string_lossy().into(),
                Format::WebpAlpha,
                3,
                2,
                None,
                None,
            )
            .unwrap();
        let mut rgba = rows();
        rgba[3] = 0; // the first pixel transparent
        exports.rows(id, &rgba).unwrap();
        exports.finish(id).unwrap();
        let bytes = std::fs::read(&path).unwrap();
        let mut decoder = image_webp::WebPDecoder::new(std::io::Cursor::new(bytes)).unwrap();
        assert!(decoder.has_alpha());
        let mut out = vec![0u8; 3 * 2 * 4];
        decoder.read_image(&mut out).unwrap();
        assert_eq!(out[3], 0);
        assert_eq!(out[7], rgba[7]);
    }

    #[test]
    fn refuses_bad_input_with_clear_errors_and_cleans_up() {
        let d = dir("errors");
        let p = |n: &str| d.join(n).to_string_lossy().into_owned();
        let exports = Exports::default();
        assert!(exports
            .begin(p("a.jpg"), Format::Png, 3, 2, None, None)
            .unwrap_err()
            .contains(".png"));
        assert!(exports
            .begin(p("a.webp"), Format::Webp, 20_000, 2, None, None)
            .unwrap_err()
            .contains("16383"));
        assert!(exports
            .begin(p("a.png"), Format::Png, 0, 2, None, None)
            .is_err());
        assert!(exports
            .begin(p("a.dd2vtt"), Format::Dd2vtt, 3, 2, None, None)
            .is_err());
        assert!(exports
            .begin(p("a.dd2vtt"), Format::Dd2vtt, 3, 2, Some("{}".into()), None)
            .is_err());

        let id = exports
            .begin(p("a.png"), Format::Png, 3, 2, None, None)
            .unwrap();
        assert!(exports
            .rows(id, &[0; 5])
            .unwrap_err()
            .contains("whole rows"));
        assert!(exports
            .rows(id, &[0; 36])
            .unwrap_err()
            .contains("Too many rows"));
        exports.rows(id, &rows()[..12]).unwrap();
        assert!(exports.finish(id).unwrap_err().contains("1 of 2 rows"));
        assert!(exports.finish(id).is_err(), "a failed export is gone");

        let id = exports
            .begin(p("b.png"), Format::Png, 3, 2, None, None)
            .unwrap();
        exports.cancel(id);
        exports.cancel(999);
        assert!(exports.rows(id, &rows()).is_err());
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 0, "no files left");
    }

    /// A soft gradient with fine irregular grain, like a map's textures, and a hard-edged see-through
    /// corner.
    fn picture(w: u32, h: u32) -> Vec<u8> {
        (0..h)
            .flat_map(|y| (0..w).map(move |x| (x, y)))
            .flat_map(|(x, y)| {
                let a = if x < w / 4 && y < h / 4 { 0 } else { 255 };
                let mut n = x.wrapping_mul(0x9E37_79B9) ^ y.wrapping_mul(0x85EB_CA6B);
                n = (n ^ (n >> 15)).wrapping_mul(0x2C1B_3C6D);
                let noise = ((n ^ (n >> 12)) % 13) as u8;
                [
                    (x * 200 / w) as u8 + noise,
                    (y * 200 / h) as u8 + noise,
                    90 + noise,
                    a,
                ]
            })
            .collect()
    }

    fn export(dir: &std::path::Path, name: &str, format: Format, quality: Option<u8>) -> Vec<u8> {
        let (w, h) = (256, 192);
        let path = dir.join(name);
        let exports = Exports::default();
        let id = exports
            .begin(path.to_string_lossy().into(), format, w, h, None, quality)
            .unwrap();
        exports.rows(id, &picture(w, h)).unwrap();
        exports.finish(id).unwrap();
        std::fs::read(&path).unwrap()
    }

    fn pixels(bytes: &[u8]) -> Vec<u8> {
        let mut decoder = image_webp::WebPDecoder::new(std::io::Cursor::new(bytes)).unwrap();
        let mut out = vec![0; decoder.output_buffer_size().unwrap()];
        decoder.read_image(&mut out).unwrap();
        out
    }

    #[test]
    fn webp_quality_makes_files_smaller_and_stays_close() {
        let d = dir("webp-quality");
        let exact = export(&d, "exact.webp", Format::Webp, None);
        let good = export(&d, "good.webp", Format::Webp, Some(90));
        let small = export(&d, "small.webp", Format::Webp, Some(40));
        assert!(
            good.len() * 2 < exact.len(),
            "{} vs {}",
            good.len(),
            exact.len()
        );
        assert!(small.len() < good.len());
        let source: Vec<u8> = picture(256, 192)
            .chunks(4)
            .flat_map(|p| [p[0], p[1], p[2]])
            .collect();
        assert_eq!(pixels(&exact), source, "without loss: every value the same");
        let off = |bytes: &[u8]| {
            pixels(bytes)
                .iter()
                .zip(&source)
                .map(|(a, b)| f64::from(a.abs_diff(*b)))
                .sum::<f64>()
                / source.len() as f64
        };
        assert!(off(&good) < 3.0, "mean difference {}", off(&good));
        assert!(off(&good) < off(&small));
    }

    #[test]
    fn webp_with_loss_keeps_the_alpha_exactly() {
        let d = dir("webp-quality-alpha");
        let out = pixels(&export(&d, "floor.webp", Format::WebpAlpha, Some(50)));
        let source = picture(256, 192);
        assert_eq!(out.len(), source.len());
        assert!(out
            .iter()
            .skip(3)
            .step_by(4)
            .eq(source.iter().skip(3).step_by(4)));
    }

    #[test]
    fn refuses_a_quality_outside_its_range() {
        let d = dir("webp-quality-range");
        for q in [0, 101] {
            let e = Exports::default()
                .begin(
                    d.join("a.webp").to_string_lossy().into(),
                    Format::Webp,
                    3,
                    2,
                    None,
                    Some(q),
                )
                .unwrap_err();
            assert!(e.contains("between 1 and 100"));
        }
    }

    #[test]
    fn says_what_to_do_when_the_format_is_full() {
        let full = format!(
            "{:?}",
            webp::WebPEncodingError::VP8_ENC_ERROR_PARTITION0_OVERFLOW
        );
        assert!(
            full.contains(HEADERS_FULL),
            "the crate still names it so: {full}"
        );
        assert!(webp_problem(&full, 16_383, 16_383).contains("without loss"));
        assert!(webp_problem("OUT_OF_MEMORY", 1, 1).contains("OUT_OF_MEMORY"));
    }
}
