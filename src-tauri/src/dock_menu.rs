use std::sync::OnceLock;
use tauri::AppHandle;

use crate::desktop::{run_menu_action, MenuAction};

static APP: OnceLock<AppHandle> = OnceLock::new();

extern "C" {
    fn set_pet_overlay(window: *mut std::ffi::c_void, enabled: bool) -> bool;
    fn pet_is_main_thread() -> bool;
    fn install_pet_dock_menu() -> bool;
}

pub fn set_overlay(window: &tauri::WebviewWindow, enabled: bool) -> tauri::Result<()> {
    // IPC and spawn_blocking callers need explicit dispatch before touching AppKit.
    // Test the thread first so setup/menu callers never wait on the main thread itself.
    if unsafe { pet_is_main_thread() } {
        return set_overlay_on_main(window, enabled);
    }
    let owned = window.clone();
    let (send, receive) = std::sync::mpsc::sync_channel(1);
    window.run_on_main_thread(move || {
        let _ = send.send(set_overlay_on_main(&owned, enabled));
    })?;
    receive.recv().map_err(|_| std::io::Error::other("全屏窗口设置任务已中断"))?
}

fn set_overlay_on_main(window: &tauri::WebviewWindow, enabled: bool) -> tauri::Result<()> {
    let native = window.ns_window()?;
    // SAFETY: Executed on the main thread with the window handle retained above.
    if unsafe { set_pet_overlay(native, enabled) } {
        Ok(())
    } else {
        Err(std::io::Error::other("macOS 拒绝了全屏显示设置，已保留原窗口状态；详细原因见系统日志").into())
    }
}

pub fn install(app: &AppHandle) {
    let _ = APP.set(app.clone());
    // Setup runs on the AppKit main thread, after Tao installs its delegate.
    if !unsafe { install_pet_dock_menu() } {
        eprintln!("无法注册桌宠 Dock 菜单");
    }
}

fn apply(action: MenuAction) {
    if let Some(app) = APP.get() {
        if let Err(error) = run_menu_action(app, action) {
            eprintln!("Dock 菜单操作失败: {error}");
        }
    }
}

#[no_mangle]
extern "C" fn pet_dock_settings() {
    apply(MenuAction::Settings);
}

#[no_mangle]
extern "C" fn pet_dock_show() {
    apply(MenuAction::Show);
}

#[no_mangle]
extern "C" fn pet_dock_disable_pass_through() {
    apply(MenuAction::DisablePassThrough);
}

#[no_mangle]
extern "C" fn pet_dock_reset() {
    apply(MenuAction::Reset);
}
