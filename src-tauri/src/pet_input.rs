use serde::Serialize;
use tauri::{AppHandle, Emitter, EventTarget};

#[cfg(target_os = "macos")]
pub mod macos;
#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use self::windows::PetInput;
#[cfg(target_os = "linux")]
pub mod linux;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
enum MouseButton {
    Left,
    Right,
    Middle,
}

#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum PetAction {
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    Key {
        code: String,
        down: bool,
    },
    #[cfg(windows)]
    BackgroundKey {
        code: String,
        down: bool,
    },
    Mouse {
        dx: f64,
        dy: f64,
    },
    MouseButton {
        button: MouseButton,
        down: bool,
    },
    Activity,
    Reset,
}

#[cfg(any(windows, target_os = "macos"))]
const TOTALS_INTERVAL_MS: u32 = 1_000;

#[cfg(any(windows, target_os = "macos"))]
#[derive(Clone, Default, Serialize)]
struct InputTotals {
    keys: u32,
    movement: f64,
}

#[cfg(any(windows, target_os = "macos"))]
impl InputTotals {
    fn press(&mut self) {
        self.keys += 1;
    }

    fn move_by(&mut self, dx: f64, dy: f64) {
        // Sum segment lengths; motion in opposite directions must not cancel.
        self.movement += dx.hypot(dy);
    }

    fn emit(self, app: &AppHandle) {
        let _ = app.emit_to(EventTarget::window("main"), "pet-input-totals", self);
    }
}

impl PetAction {
    fn emit(&self, app: &AppHandle) {
        let _ = app.emit_to(EventTarget::window("main"), "pet-input", self);
    }
}
