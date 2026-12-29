use crate::models::StoreData;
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

pub fn load_from_disk(path: &Path) -> StoreData {
    if !path.exists() {
        let initial = StoreData::default();
        let _ = save_to_disk(path, &initial);
        return initial;
    }

    match fs::read_to_string(path) {
        Ok(raw) => serde_json::from_str::<StoreData>(&raw).unwrap_or_else(|_| {
            let fallback = StoreData::default();
            let _ = save_to_disk(path, &fallback);
            fallback
        }),
        Err(_) => StoreData::default(),
    }
}

pub fn save_to_disk(path: &Path, data: &StoreData) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("无法创建数据目录: {e}"))?;
    }
    let json = serde_json::to_string_pretty(data).map_err(|e| format!("序列化失败: {e}"))?;
    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, json).map_err(|e| format!("写入临时文件失败: {e}"))?;
    fs::rename(&tmp_path, path).map_err(|e| format!("保存数据文件失败: {e}"))?;
    Ok(())
}
