use crate::models::StoreData;
use chrono::{Local, NaiveDate};
use serde::Serialize;
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager};

const ROLLING: &str = "reminders-data.backup.json";
const DAILY_LIMIT: usize = 14;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub name: String,
    pub modified_at: u64,
    pub task_count: usize,
    pub list_count: usize,
}

pub fn resolve_data_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建数据目录: {e}"))?;
    Ok(dir.join("reminders-data.json"))
}

fn is_daily(name: &str) -> bool {
    let Some(day) = name
        .strip_prefix("reminders-data.")
        .and_then(|s| s.strip_suffix(".json"))
    else {
        return false;
    };
    day.len() == 10
        && NaiveDate::parse_from_str(day, "%Y-%m-%d").is_ok_and(|d| d.to_string() == day)
}

fn daily_names(path: &Path) -> Result<Vec<String>, String> {
    let dir = path.parent().ok_or("找不到备份目录")?;
    let entries = fs::read_dir(dir).map_err(|e| format!("无法读取备份目录: {e}"))?;
    let mut names: Vec<_> = entries
        .flatten()
        .filter(|item| item.file_type().is_ok_and(|kind| kind.is_file()))
        .filter_map(|item| item.file_name().into_string().ok())
        .filter(|name| is_daily(name))
        .collect();
    names.sort_unstable_by(|a, b| b.cmp(a));
    Ok(names)
}

// Distinguish a missing file from an unreadable one. Never follow backup symlinks.
fn read_existing(path: &Path) -> Result<Option<Vec<u8>>, String> {
    match fs::symlink_metadata(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("检查数据文件失败: {e}")),
        Ok(meta) if !meta.is_file() => Err("数据文件必须是普通文件".into()),
        Ok(_) => fs::read(path)
            .map(Some)
            .map_err(|e| format!("读取数据文件失败: {e}")),
    }
}

pub fn read_backup(path: &Path, name: &str) -> Result<StoreData, String> {
    if name != ROLLING && !is_daily(name) {
        return Err("无效的备份名称".into());
    }
    let bytes = read_existing(&path.with_file_name(name))?.ok_or("备份已不存在")?;
    serde_json::from_slice(&bytes).map_err(|e| format!("备份数据格式无效: {e}"))
}

pub fn list_backups(path: &Path) -> Result<Vec<BackupInfo>, String> {
    let mut names = daily_names(path)?;
    names.push(ROLLING.to_owned());
    let mut backups = Vec::new();
    for name in names {
        let Ok(store) = read_backup(path, &name) else {
            continue;
        };
        let modified_at = fs::symlink_metadata(path.with_file_name(&name))
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_millis() as u64);
        backups.push(BackupInfo {
            name,
            modified_at,
            task_count: store.tasks.len(),
            list_count: store.lists.len(),
        });
    }
    backups.sort_by_key(|b| std::cmp::Reverse(b.modified_at));
    Ok(backups)
}

fn unique_suffix() -> String {
    static SERIAL: AtomicU64 = AtomicU64::new(0);
    format!(
        "{}-{}-{}",
        Local::now().format("%Y%m%d-%H%M%S-%f"),
        std::process::id(),
        SERIAL.fetch_add(1, Ordering::Relaxed)
    )
}

// Only replace the destination after the entire new file is on disk.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = path.with_file_name(format!(".reminders-{}.tmp", unique_suffix()));
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&tmp)
        .map_err(|e| format!("创建临时文件失败: {e}"))?;
    let result = file.write_all(bytes).and_then(|_| file.sync_all());
    drop(file);
    if let Err(e) = result.and_then(|_| fs::rename(&tmp, path)) {
        let _ = fs::remove_file(&tmp);
        return Err(format!("保存数据文件失败: {e}"));
    }
    Ok(())
}

fn archive_corrupt(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let name = format!("reminders-data.corrupt-{}.json", unique_suffix());
    write_atomic(&path.with_file_name(name), bytes)
}

pub fn load_from_disk(path: &Path) -> Result<StoreData, String> {
    let main = read_existing(path)?;
    if let Some(bytes) = &main {
        if let Ok(data) = serde_json::from_slice(bytes) {
            return Ok(data);
        }
    }

    let recovered = read_backup(path, ROLLING)
        .ok()
        .or_else(|| {
            daily_names(path)
                .ok()?
                .into_iter()
                .find_map(|name| read_backup(path, &name).ok())
        })
        .unwrap_or_default();

    // Never allow edits on a fallback state if the existing file was unreadable.
    save_to_disk(path, &recovered)?;
    Ok(recovered)
}

fn save_daily(path: &Path, previous: &[u8]) -> Result<(), String> {
    let name = format!("reminders-data.{}.json", Local::now().date_naive());
    let daily = path.with_file_name(&name);
    if let Some(bytes) = read_existing(&daily)? {
        if serde_json::from_slice::<StoreData>(&bytes).is_ok() {
            return Ok(());
        }
        archive_corrupt(&daily, &bytes)?;
    }
    write_atomic(&daily, previous)?;

    // Only rotate our dated snapshots. Keep corrupt files for manual recovery.
    if let Ok(names) = daily_names(path) {
        let valid = names
            .iter()
            .filter(|candidate| read_backup(path, candidate).is_ok());
        for old in valid.skip(DAILY_LIMIT) {
            if let Err(e) = fs::remove_file(path.with_file_name(old)) {
                eprintln!("无法清理旧备份 {old}: {e}");
            }
        }
    }
    Ok(())
}

pub fn save_to_disk(path: &Path, data: &StoreData) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("无法创建数据目录: {e}"))?;
    }
    let json = serde_json::to_vec_pretty(data).map_err(|e| format!("序列化失败: {e}"))?;
    // JSON converts non-finite floats to null. Reject an unreadable snapshot before rotating.
    serde_json::from_slice::<StoreData>(&json).map_err(|e| format!("保存前校验失败: {e}"))?;
    if let Some(previous) = read_existing(path)? {
        if previous == json {
            return Ok(());
        }
        if serde_json::from_slice::<StoreData>(&previous).is_ok() {
            save_daily(path, &previous)?;
            let rolling = path.with_file_name(ROLLING);
            if let Some(older) = read_existing(&rolling)? {
                if serde_json::from_slice::<StoreData>(&older).is_err() {
                    archive_corrupt(&rolling, &older)?;
                }
            }
            write_atomic(&rolling, &previous)?;
        } else {
            // Recovery must not replace a good rolling backup with the broken main file.
            archive_corrupt(path, &previous)?;
        }
    }
    write_atomic(path, &json)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Sandbox(PathBuf);

    impl Sandbox {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!("desk-reminders-test-{}", unique_suffix()));
            fs::create_dir(&dir).unwrap();
            Self(dir)
        }

        fn path(&self) -> PathBuf {
            self.0.join("reminders-data.json")
        }
    }

    impl Drop for Sandbox {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn sample(title: &str) -> StoreData {
        let mut store = StoreData::default();
        store.tasks.truncate(1);
        store.tasks[0].title = title.to_owned();
        store
    }

    #[test]
    fn unreadable_main_blocks_a_fallback_overwrite() {
        let dir = Sandbox::new();
        let path = dir.path();
        fs::create_dir(&path).unwrap();
        assert!(load_from_disk(&path).is_err());
        assert!(path.is_dir());
    }

    #[test]
    fn daily_keeps_first_version_and_rolling_keeps_previous() {
        let dir = Sandbox::new();
        let path = dir.path();
        for title in ["第一版", "第二版", "第三版"] {
            save_to_disk(&path, &sample(title)).unwrap();
        }
        assert_eq!(load_from_disk(&path).unwrap().tasks[0].title, "第三版");
        assert_eq!(
            read_backup(&path, ROLLING).unwrap().tasks[0].title,
            "第二版"
        );
        let backups = list_backups(&path).unwrap();
        let daily = backups.iter().find(|b| is_daily(&b.name)).unwrap();
        assert_eq!(
            read_backup(&path, &daily.name).unwrap().tasks[0].title,
            "第一版"
        );
        assert_eq!(daily.task_count, 1);
        assert_eq!(daily.list_count, StoreData::default().lists.len());
        assert!(backups
            .windows(2)
            .all(|pair| pair[0].modified_at >= pair[1].modified_at));
    }

    #[test]
    fn recovery_never_rotates_corrupt_or_missing_main_over_backup() {
        let dir = Sandbox::new();
        let path = dir.path();
        let rolling = dir.0.join(ROLLING);
        let good = serde_json::to_vec(&sample("找回任务")).unwrap();
        let broken = b"\xff{truncated";
        fs::write(&rolling, &good).unwrap();
        fs::write(&path, broken).unwrap();
        assert_eq!(load_from_disk(&path).unwrap().tasks[0].title, "找回任务");
        assert_eq!(fs::read(&rolling).unwrap(), good);
        let archived = fs::read_dir(&dir.0)
            .unwrap()
            .flatten()
            .find(|item| item.file_name().to_string_lossy().contains(".corrupt-"))
            .unwrap();
        assert_eq!(fs::read(archived.path()).unwrap(), broken);
        fs::remove_file(&path).unwrap();
        assert_eq!(load_from_disk(&path).unwrap().tasks[0].title, "找回任务");
        assert!(path.is_file());
        assert_eq!(fs::read(&rolling).unwrap(), good);
    }

    #[test]
    fn skips_broken_backups_and_recovers_newest_readable_date() {
        let dir = Sandbox::new();
        let path = dir.path();
        fs::write(dir.0.join(ROLLING), "broken").unwrap();
        fs::write(dir.0.join("reminders-data.2026-02-03.json"), "").unwrap();
        for day in ["2026-02-01", "2026-02-02"] {
            let name = format!("reminders-data.{day}.json");
            fs::write(dir.0.join(name), serde_json::to_vec(&sample(day)).unwrap()).unwrap();
        }
        assert_eq!(list_backups(&path).unwrap().len(), 2);
        assert_eq!(load_from_disk(&path).unwrap().tasks[0].title, "2026-02-02");
        assert_eq!(fs::read(dir.0.join(ROLLING)).unwrap(), b"broken");
    }

    #[test]
    fn rejects_wrong_names_even_when_the_content_is_valid() {
        let dir = Sandbox::new();
        let path = dir.path();
        let valid = serde_json::to_vec(&sample("无效文件名")).unwrap();
        for name in [
            "reminders-data.json",
            "reminders-data.corrupt-1.json",
            "reminders-data.2026-02-30.json",
            "other.json",
        ] {
            fs::write(dir.0.join(name), &valid).unwrap();
            assert!(read_backup(&path, name).is_err());
        }
        fs::write(dir.0.join(ROLLING), valid).unwrap();
        assert!(read_backup(&path, "./reminders-data.backup.json").is_err());
        assert!(read_backup(&path, dir.0.join(ROLLING).to_str().unwrap()).is_err());
        assert_eq!(list_backups(&path).unwrap().len(), 1);
    }

    #[test]
    fn rotation_limits_daily_snapshots_and_leaves_other_files_alone() {
        let dir = Sandbox::new();
        let path = dir.path();
        let original = serde_json::to_vec(&sample("旧版本")).unwrap();
        let today = Local::now().date_naive();
        for age in 1..=DAILY_LIMIT + 2 {
            let day = today - chrono::Duration::days(age as i64);
            fs::write(dir.0.join(format!("reminders-data.{day}.json")), &original).unwrap();
        }
        let other = dir.0.join("user-export.json");
        fs::write(&other, &original).unwrap();
        fs::write(&path, &original).unwrap();
        save_to_disk(&path, &sample("新版本")).unwrap();
        assert_eq!(daily_names(&path).unwrap().len(), DAILY_LIMIT);
        assert_eq!(fs::read(other).unwrap(), original);
        assert_eq!(fs::read(dir.0.join(ROLLING)).unwrap(), original);
    }

    #[test]
    fn failed_writes_leave_main_unchanged_and_remove_temporaries() {
        let dir = Sandbox::new();
        let path = dir.path();
        save_to_disk(&path, &sample("有效版本")).unwrap();
        let original = fs::read(&path).unwrap();
        let mut invalid = sample("无效数值");
        invalid.settings.opacity = f64::NAN;
        assert!(save_to_disk(&path, &invalid).is_err());
        let blocked = dir.0.join(ROLLING);
        fs::create_dir(&blocked).unwrap();
        assert!(save_to_disk(&path, &sample("写入失败")).is_err());
        assert_eq!(fs::read(&path).unwrap(), original);
        assert!(write_atomic(&blocked, b"test").is_err());
        assert!(fs::read_dir(&dir.0)
            .unwrap()
            .flatten()
            .all(|entry| !entry.file_name().to_string_lossy().ends_with(".tmp")));
    }
}
