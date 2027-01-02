use tauri::{AppHandle, Manager, WebviewWindow, WebviewWindowBuilder};

// Keep this in sync with the frontend's bounded set of local storage slots.
fn widget_slot(label: &str) -> Option<u8> {
    let id = label.strip_prefix("widget-")?;
    let slot = id.parse::<u8>().ok()?;
    ((1..=12).contains(&slot) && slot.to_string() == id).then_some(slot)
}

// Building a WebView2 window in a synchronous command can block the UI thread.
#[tauri::command]
pub async fn open_widget(app: AppHandle, label: String) -> Result<(), String> {
    let slot = widget_slot(&label).ok_or("无效的小组件编号")?;
    if app.get_webview_window(&label).is_some() {
        return Ok(());
    }
    let mut config = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .cloned()
        .ok_or("找不到主窗口配置")?;
    config.label = label;
    config.title = format!("DeskReminders · 小组件 {slot}");
    config.visible = false; // Shown after the saved position and scale are restored.
    config.focus = false;
    WebviewWindowBuilder::from_config(&app, &config)
        .and_then(|builder| builder.build())
        .map_err(|e| format!("创建小组件失败: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn set_widget_pin(window: WebviewWindow, mode: String) -> Result<(), String> {
    // Use the invoking webview, never a caller-provided target window.
    if widget_slot(window.label()).is_none()
        || !matches!(mode.as_str(), "desktop" | "normal" | "top")
    {
        return Err("无效的小组件或窗口层级".into());
    }
    apply_pin_mode(&window, &mode)
}

// CSS clips WebView content, but the acrylic backdrop belongs to the HWND.
// Only a widget using native glass needs a window region.
#[tauri::command]
pub fn set_glass_radius(window: WebviewWindow, radius: u32) -> Result<(), String> {
    if window.label() != "main" && widget_slot(window.label()).is_none() {
        return Err("此窗口不支持磨砂效果".into());
    }
    #[cfg(windows)]
    glass::apply(&window, radius.min(32))?;
    #[cfg(not(windows))]
    let _ = radius;
    Ok(())
}

#[cfg(windows)]
mod glass {
    use tauri::WebviewWindow;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
    use windows_sys::Win32::Graphics::Gdi::{CreateRoundRectRgn, DeleteObject, SetWindowRgn, HRGN};
    use windows_sys::Win32::UI::HiDpi::GetDpiForWindow;
    use windows_sys::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetWindowRect, SIZE_MINIMIZED, WM_DPICHANGED, WM_NCDESTROY, WM_SIZE,
    };

    const CLIP_ID: usize = 0xD35C_2027;

    fn region(width: i32, height: i32, radius: u32, dpi: u32) -> HRGN {
        // CSS pixels are logical. GDI expects a physical ellipse diameter.
        let diameter = (2.0 * radius as f64 * dpi as f64 / 96.0).round() as i32;
        unsafe { CreateRoundRectRgn(0, 0, width + 1, height + 1, diameter, diameter) }
    }

    unsafe fn update(hwnd: HWND, radius: u32) -> bool {
        let mut r: RECT = std::mem::zeroed();
        if GetWindowRect(hwnd, &mut r) == 0 {
            return false;
        }
        let mask = region(
            r.right - r.left,
            r.bottom - r.top,
            radius,
            GetDpiForWindow(hwnd),
        );
        if mask.is_null() {
            return false;
        }
        // On success Windows owns the region and releases the previous one.
        if SetWindowRgn(hwnd, mask, 1) == 0 {
            DeleteObject(mask);
            return false;
        }
        true
    }

    unsafe extern "system" fn clip_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        id: usize,
        radius: usize,
    ) -> LRESULT {
        if msg == WM_NCDESTROY {
            RemoveWindowSubclass(hwnd, Some(clip_proc), id);
        }
        let result = DefSubclassProc(hwnd, msg, wparam, lparam);
        if (msg == WM_SIZE && wparam != SIZE_MINIMIZED as usize) || msg == WM_DPICHANGED {
            update(hwnd, radius as u32);
        }
        result
    }

    pub fn apply(window: &WebviewWindow, radius: u32) -> Result<(), String> {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?.0 as HWND;
        // A second registration updates the per-window radius without
        // accumulating callbacks, even while dragging the radius slider.
        let ok = unsafe {
            if radius == 0 {
                RemoveWindowSubclass(hwnd, Some(clip_proc), CLIP_ID);
                SetWindowRgn(hwnd, std::ptr::null_mut(), 1) != 0
            } else {
                SetWindowSubclass(hwnd, Some(clip_proc), CLIP_ID, radius as usize) != 0
                    && update(hwnd, radius)
            }
        };
        ok.then_some(()).ok_or_else(|| "无法设置磨砂区域".into())
    }

    #[test]
    fn glass_clips_four_corners_but_keeps_straight_edges_at_multiple_scales() {
        use windows_sys::Win32::Graphics::Gdi::PtInRegion;
        for (width, height, dpi) in [(368, 540, 96), (375, 450, 120), (600, 720, 192)] {
            let mask = region(width, height, 32, dpi);
            assert!(!mask.is_null());
            unsafe {
                for x in [0, width - 1] {
                    for y in [0, height - 1] {
                        assert_eq!(PtInRegion(mask, x, y), 0);
                    }
                    assert_ne!(PtInRegion(mask, x, height / 2), 0);
                }
                for y in [0, height - 1] {
                    assert_ne!(PtInRegion(mask, width / 2, y), 0);
                }
                assert_eq!(PtInRegion(mask, 10, 10) != 0, dpi == 96);
                DeleteObject(mask);
            }
        }
    }
}

#[cfg(windows)]
mod imp {
    use tauri::WebviewWindow;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_BOTTOM, HWND_NOTOPMOST, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOSIZE, SWP_NOZORDER, WINDOWPOS, WM_ERASEBKGND, WM_EXITSIZEMOVE, WM_NCDESTROY,
        WM_WINDOWPOSCHANGING,
    };

    const SUBCLASS_ID: usize = 0xD35C_2026;

    unsafe extern "system" fn desktop_pin_subclass_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        uid_subclass: usize,
        desktop: usize,
    ) -> LRESULT {
        if msg == WM_NCDESTROY {
            RemoveWindowSubclass(hwnd, Some(desktop_pin_subclass_proc), uid_subclass);
        }
        if msg == WM_ERASEBKGND {
            // Avoid a flash of the Win32 background brush during resize.
            return 1;
        }
        if msg == WM_WINDOWPOSCHANGING && desktop != 0 {
            let wp = lparam as *mut WINDOWPOS;
            if !wp.is_null() && (*wp).hwndInsertAfter != HWND_BOTTOM {
                (*wp).flags |= SWP_NOZORDER;
            }
        }
        if msg == WM_EXITSIZEMOVE && desktop != 0 {
            SetWindowPos(
                hwnd,
                HWND_BOTTOM,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            );
        }
        DefSubclassProc(hwnd, msg, wparam, lparam)
    }

    pub fn apply_pin_mode(window: &WebviewWindow, mode: &str) -> Result<(), String> {
        let raw_hwnd = window
            .hwnd()
            .map_err(|e| format!("无法获取窗口句柄: {e}"))?;
        let hwnd = raw_hwnd.0 as HWND;
        let desktop = mode == "desktop";
        // Reinstalling the same (HWND, callback, ID) updates only that window's
        // reference data. No heap pointers or shared pin flags survive its teardown.
        let ok = unsafe {
            SetWindowSubclass(
                hwnd,
                Some(desktop_pin_subclass_proc),
                SUBCLASS_ID,
                desktop as usize,
            )
        };
        if ok == 0 {
            return Err("无法设置窗口层级监听".into());
        }
        window
            .set_always_on_top(mode == "top")
            .map_err(|e| e.to_string())?;
        window
            .set_skip_taskbar(desktop)
            .map_err(|e| e.to_string())?;
        let order = match mode {
            "desktop" => HWND_BOTTOM,
            "top" => HWND_TOPMOST,
            _ => HWND_NOTOPMOST,
        };
        let ok = unsafe {
            SetWindowPos(
                hwnd,
                order,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            )
        };
        if ok == 0 {
            return Err(format!(
                "无法切换窗口层级: {}",
                std::io::Error::last_os_error()
            ));
        }
        Ok(())
    }
}

#[cfg(not(windows))]
mod imp {
    use tauri::WebviewWindow;

    pub fn apply_pin_mode(window: &WebviewWindow, mode: &str) -> Result<(), String> {
        window
            .set_always_on_top(mode == "top")
            .map_err(|e| e.to_string())
    }
}

pub fn apply_pin_mode(window: &WebviewWindow, mode: &str) -> Result<(), String> {
    imp::apply_pin_mode(window, mode)
}

#[cfg(test)]
mod tests {
    use super::widget_slot;

    #[test]
    fn only_reserved_widget_labels_can_create_windows() {
        for id in 1..=12 {
            assert_eq!(widget_slot(&format!("widget-{id}")), Some(id));
        }
        for label in [
            "main",
            "quick-add",
            "widget-0",
            "widget-13",
            "widget-01",
            "widget-+1",
            "widget-a",
        ] {
            assert_eq!(widget_slot(label), None);
        }
    }
}
