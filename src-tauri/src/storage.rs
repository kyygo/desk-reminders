use crate::models::StoreData;
use chrono::Local;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub fn resolve_data_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建数据目录: {e}"))?;
    Ok(dir.join("reminders-data.json"))
}

fn backup_path_for(path: &Path) -> PathBuf {
    path.with_file_name("reminders-data.backup.json")
}

pub fn load_from_disk(path: &Path) -> StoreData {
    let backup = backup_path_for(path);

    if !path.exists() {
        // Recover from backup if main file is missing
        if backup.exists() {
            if let Ok(raw) = fs::read_to_string(&backup) {
                if let Ok(parsed) = serde_json::from_str::<StoreData>(&raw) {
                    let _ = save_to_disk(path, &parsed);
                    return parsed;
                }
            }
        }
        let initial = StoreData::default();
        let _ = save_to_disk(path, &initial);
        return initial;
    }

    if let Ok(raw) = fs::read_to_string(path) {
        if let Ok(parsed) = serde_json::from_str::<StoreData>(&raw) {
            return parsed;
        }
        // Main file could not be parsed: preserve a copy before attempting backup recovery
        let corrupt_name = format!(
            "reminders-data.corrupt-{}.json",
            Local::now().format("%Y%m%d-%H%M%S")
        );
        let _ = fs::copy(path, path.with_file_name(corrupt_name));
    }

    if backup.exists() {
        if let Ok(raw) = fs::read_to_string(&backup) {
            if let Ok(parsed) = serde_json::from_str::<StoreData>(&raw) {
                let _ = save_to_disk(path, &parsed);
                return parsed;
            }
        }
    }

    let fallback = StoreData::default();
    let _ = save_to_disk(path, &fallback);
    fallback
}

pub fn save_to_disk(path: &Path, data: &StoreData) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("无法创建数据目录: {e}"))?;
    }
    let json = serde_json::to_string_pretty(data).map_err(|e| format!("序列化失败: {e}"))?;

    // Keep rolling backup of the previous valid data file
    if path.exists() {
        let _ = fs::copy(path, backup_path_for(path));
    }

    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, json).map_err(|e| format!("写入临时文件失败: {e}"))?;
    fs::rename(&tmp_path, path).map_err(|e| format!("保存数据文件失败: {e}"))?;
    Ok(())
}
