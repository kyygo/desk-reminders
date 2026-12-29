use tauri::WebviewWindow;

#[cfg(windows)]
mod imp {
    use std::sync::atomic::{AtomicBool, Ordering};
    use tauri::WebviewWindow;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_BOTTOM, HWND_NOTOPMOST, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOSIZE, SWP_NOZORDER, WINDOWPOS, WM_ERASEBKGND, WM_EXITSIZEMOVE,
        WM_WINDOWPOSCHANGING,
    };

    const SUBCLASS_ID: usize = 0xD35C_2026;
    static DESKTOP_PIN_ACTIVE: AtomicBool = AtomicBool::new(false);
    static SUBCLASS_INSTALLED: AtomicBool = AtomicBool::new(false);

    unsafe extern "system" fn desktop_pin_subclass_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        _uid_subclass: usize,
        _ref_data: usize,
    ) -> LRESULT {
        if msg == WM_ERASEBKGND {
            // Prevent Win32 GDI from flashing a background brush during drag/resize
            return 1;
        }

        if msg == WM_WINDOWPOSCHANGING && DESKTOP_PIN_ACTIVE.load(Ordering::Relaxed) {
            let wp = lparam as *mut WINDOWPOS;
            if !wp.is_null() && ((*wp).flags & SWP_NOZORDER) == 0 {
                // Suppress attempts to raise the window during click/focus without
                // thrashing Z-order on every mouse move pixel while dragging.
                if (*wp).hwndInsertAfter != HWND_BOTTOM {
                    (*wp).flags |= SWP_NOZORDER;
                }
            }
        }

        if msg == WM_EXITSIZEMOVE && DESKTOP_PIN_ACTIVE.load(Ordering::Relaxed) {
            // Re-assert bottom Z-order once cleanly when a drag/resize finishes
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

    fn ensure_subclass(hwnd: HWND) {
        if !SUBCLASS_INSTALLED.swap(true, Ordering::SeqCst) {
            unsafe {
                SetWindowSubclass(hwnd, Some(desktop_pin_subclass_proc), SUBCLASS_ID, 0);
            }
        }
    }

    pub fn apply_pin_mode(window: &WebviewWindow, mode: &str) -> Result<(), String> {
        let raw_hwnd = window
            .hwnd()
            .map_err(|e| format!("无法获取窗口句柄: {e}"))?;
        let hwnd = raw_hwnd.0 as HWND;
        ensure_subclass(hwnd);

        match mode {
            "desktop" => {
                let _ = window.set_always_on_top(false);
                DESKTOP_PIN_ACTIVE.store(true, Ordering::SeqCst);
                let _ = window.set_skip_taskbar(true);
                unsafe {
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
            }
            "top" => {
                DESKTOP_PIN_ACTIVE.store(false, Ordering::SeqCst);
                let _ = window.set_skip_taskbar(false);
                let _ = window.set_always_on_top(true);
                unsafe {
                    SetWindowPos(
                        hwnd,
                        HWND_TOPMOST,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    );
                }
            }
            _ => {
                DESKTOP_PIN_ACTIVE.store(false, Ordering::SeqCst);
                let _ = window.set_skip_taskbar(false);
                let _ = window.set_always_on_top(false);
                unsafe {
                    SetWindowPos(
                        hwnd,
                        HWND_NOTOPMOST,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    );
                }
            }
        }

        Ok(())
    }
}

#[cfg(not(windows))]
mod imp {
    use tauri::WebviewWindow;

    pub fn apply_pin_mode(window: &WebviewWindow, mode: &str) -> Result<(), String> {
        let _ = window.set_always_on_top(mode == "top");
        Ok(())
    }
}

pub fn apply_pin_mode(window: &WebviewWindow, mode: &str) -> Result<(), String> {
    imp::apply_pin_mode(window, mode)
}
