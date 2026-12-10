//! Local crash reports (P11-04, Q-077): a daily log file in `<cache>/lumencarta/logs`, a report
//! with the last log lines when the app panics, and a marker that tells the next start whether the
//! last session ended unexpectedly. Nothing is sent anywhere.

use std::collections::VecDeque;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::packs::cache_dir;

/// How many recent log lines a crash report repeats.
const RECENT: usize = 50;
/// Log files older than this are deleted at start.
const KEEP_DAYS: u64 = 14;
const MARKER: &str = "session-running";

pub fn log_dir() -> PathBuf {
    cache_dir().join("logs")
}

/// `YYYY-MM-DD` and `YYYY-MM-DD HH:MM:SS` (UTC) of a time, without a date library.
fn stamp(time: SystemTime) -> (String, String) {
    let secs = time.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let days = (secs / 86_400) as i64;
    // Civil date from days since 1970-01-01 (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    let date = format!("{year:04}-{month:02}-{day:02}");
    let rest = secs % 86_400;
    let time = format!("{date} {:02}:{:02}:{:02}", rest / 3_600, (rest / 60) % 60, rest % 60);
    (date, time)
}

/// The log of this run: appends to today's file and keeps the last lines for a crash report.
pub struct CrashLog {
    dir: PathBuf,
    recent: Mutex<VecDeque<String>>,
}

impl CrashLog {
    pub fn new(dir: PathBuf) -> Arc<Self> {
        Arc::new(Self { dir, recent: Mutex::new(VecDeque::with_capacity(RECENT)) })
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// Writes one line (`[kind] message`) with the time; failures to write are ignored (the log
    /// must never break the app) but the line still goes to stderr.
    pub fn line(&self, kind: &str, message: &str) {
        let (date, time) = stamp(SystemTime::now());
        let text = format!("{time} [{kind}] {message}");
        if let Ok(mut recent) = self.recent.lock() {
            if recent.len() == RECENT {
                recent.pop_front();
            }
            recent.push_back(text.clone());
        }
        let _ = std::fs::create_dir_all(&self.dir);
        if let Ok(mut file) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(self.dir.join(format!("lumencarta-{date}.log")))
        {
            let _ = writeln!(file, "{text}");
        }
    }

    /// A crash report: the panic, then the recent lines.
    pub fn report(&self, panic: &str) -> String {
        let recent: Vec<String> = self.recent.lock().map(|r| r.iter().cloned().collect()).unwrap_or_default();
        format!(
            "CRASH: {panic}\nLumencarta {}\nLast log lines:\n{}\n",
            env!("CARGO_PKG_VERSION"),
            recent.join("\n")
        )
    }

    /// Writes a report into the log when the app panics (then the default hook prints it too).
    pub fn install_panic_hook(self: &Arc<Self>) {
        let log = Arc::clone(self);
        let default = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |info| {
            let report = log.report(&info.to_string());
            log.line("crash", &report);
            default(info);
        }));
    }
}

/// Starts a session: true if the previous one did not end normally (its marker is still there).
pub fn begin_session(dir: &Path) -> bool {
    let marker = dir.join(MARKER);
    let crashed = marker.exists();
    let _ = std::fs::create_dir_all(dir);
    let _ = std::fs::write(&marker, std::process::id().to_string());
    crashed
}

/// Ends the session normally.
pub fn end_session(dir: &Path) {
    let _ = std::fs::remove_file(dir.join(MARKER));
}

/// Deletes log files older than two weeks.
pub fn prune(dir: &Path, now: SystemTime) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    let limit = Duration::from_secs(KEEP_DAYS * 86_400);
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !name.starts_with("lumencarta-") || !name.ends_with(".log") {
            continue;
        }
        let old = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|m| now.duration_since(m).ok())
            .is_some_and(|age| age > limit);
        if old {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lumencarta-crashlog-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn stamps_dates_in_utc() {
        assert_eq!(stamp(UNIX_EPOCH).1, "1970-01-01 00:00:00");
        let t = UNIX_EPOCH + Duration::from_secs(1_796_895_766);
        assert_eq!(stamp(t).0, "2026-12-10");
        let leap = UNIX_EPOCH + Duration::from_secs(951_782_400); // 2000-02-29
        assert_eq!(stamp(leap).0, "2000-02-29");
    }

    #[test]
    fn writes_lines_and_reports_the_recent_ones() {
        let dir = temp("lines");
        let log = CrashLog::new(dir.clone());
        for i in 0..60 {
            log.line("info", &format!("line {i}"));
        }
        let files: Vec<_> = std::fs::read_dir(&dir).unwrap().flatten().collect();
        assert_eq!(files.len(), 1);
        let text = std::fs::read_to_string(files[0].path()).unwrap();
        assert_eq!(text.lines().count(), 60);
        let report = log.report("index out of bounds");
        assert!(report.starts_with("CRASH: index out of bounds\nLumencarta "));
        assert!(report.contains("[info] line 59"));
        assert!(!report.contains("[info] line 9\n"));
        assert_eq!(report.matches("[info] line").count(), RECENT);
    }

    #[test]
    fn a_session_that_did_not_end_is_noticed_once() {
        let dir = temp("session");
        assert!(!begin_session(&dir));
        assert!(begin_session(&dir)); // the first one never ended
        end_session(&dir);
        assert!(!begin_session(&dir));
        end_session(&dir);
    }

    #[test]
    fn prunes_old_logs_only() {
        let dir = temp("prune");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("lumencarta-2026-01-01.log"), "x").unwrap();
        std::fs::write(dir.join("other.txt"), "x").unwrap();
        prune(&dir, SystemTime::now() + Duration::from_secs(20 * 86_400));
        assert!(!dir.join("lumencarta-2026-01-01.log").exists());
        assert!(dir.join("other.txt").exists());
        std::fs::write(dir.join("lumencarta-2026-01-02.log"), "x").unwrap();
        prune(&dir, SystemTime::now());
        assert!(dir.join("lumencarta-2026-01-02.log").exists());
    }
}
