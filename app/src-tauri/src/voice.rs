//! Voice input: opens Windows voice typing (Win+H), which types what you say into the focused text box.
//! Free, built into Windows 10/11, no audio leaves the app through WestCode.
#[link(name = "user32")]
extern "system" { fn keybd_event(vk: u8, scan: u8, flags: u32, extra: usize); }

#[tauri::command]
pub fn voice_typing() {
    const LWIN: u8 = 0x5B; const H: u8 = 0x48; const UP: u32 = 0x0002;
    unsafe { keybd_event(LWIN, 0, 0, 0); keybd_event(H, 0, 0, 0); keybd_event(H, 0, UP, 0); keybd_event(LWIN, 0, UP, 0); }
}
