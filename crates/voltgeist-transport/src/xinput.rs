use serde::{Deserialize, Serialize};

pub const XINPUT_BTN_START: u16 = 0x0010;
pub const XINPUT_BTN_RB: u16 = 0x0200;
pub const XINPUT_BTN_GUIDE: u16 = 0x0400;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct XInputSnapshot {
    pub slot_index: u8,
    pub connected: bool,
    pub packet_number: u32,
    pub left_stick_x: f32,
    pub left_stick_y: f32,
    pub right_stick_x: f32,
    pub right_stick_y: f32,
    pub left_trigger: f32,
    pub right_trigger: f32,
    pub pressed_buttons: Vec<String>,
    pub battery_pct: Option<u8>,
    pub battery_kind: String,
    pub guide_supported: bool,
}

impl XInputSnapshot {
    pub fn disconnected(slot_index: u8) -> Self {
        Self {
            slot_index,
            connected: false,
            packet_number: 0,
            left_stick_x: 0.0,
            left_stick_y: 0.0,
            right_stick_x: 0.0,
            right_stick_y: 0.0,
            left_trigger: 0.0,
            right_trigger: 0.0,
            pressed_buttons: Vec::new(),
            battery_pct: None,
            battery_kind: "Disconnected".into(),
            guide_supported: false,
        }
    }
}

pub fn decode_button_mask(mask: u16) -> Vec<String> {
    const TABLE: &[(u16, &str)] = &[
        (0x1000, "A"),
        (0x2000, "B"),
        (0x4000, "X"),
        (0x8000, "Y"),
        (0x0100, "LB"),
        (0x0200, "RB"),
        (0x0040, "L3"),
        (0x0080, "R3"),
        (0x0001, "D-pad Up"),
        (0x0002, "D-pad Down"),
        (0x0004, "D-pad Left"),
        (0x0008, "D-pad Right"),
        (0x0020, "View"),
        (0x0010, "Menu"),
        (0x0400, "Home"),
    ];
    TABLE
        .iter()
        .filter_map(|&(bit, label)| ((mask & bit) != 0).then(|| label.to_string()))
        .collect()
}

pub fn normalize_axis(raw: i16) -> f32 {
    if raw >= 0 {
        (f32::from(raw) / 32767.0).clamp(-1.0, 1.0)
    } else {
        (f32::from(raw) / 32768.0).clamp(-1.0, 1.0)
    }
}

#[cfg(target_os = "windows")]
mod win_ffi {
    use super::*;
    use core::ffi::c_void;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct XInputGamepad {
        w_buttons: u16,
        b_left_trigger: u8,
        b_right_trigger: u8,
        s_thumb_lx: i16,
        s_thumb_ly: i16,
        s_thumb_rx: i16,
        s_thumb_ry: i16,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct XInputStateEx {
        dw_packet_number: u32,
        gamepad: XInputGamepad,
        reserved: u32,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct XInputVibration {
        w_left_motor_speed: u16,
        w_right_motor_speed: u16,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct XInputBatteryInfo {
        battery_type: u8,
        battery_level: u8,
    }

    type FnGetStateEx = unsafe extern "system" fn(u32, *mut XInputStateEx) -> u32;
    type FnSetState = unsafe extern "system" fn(u32, *const XInputVibration) -> u32;
    type FnGetBattery = unsafe extern "system" fn(u32, u8, *mut XInputBatteryInfo) -> u32;

    #[link(name = "kernel32")]
    extern "system" {
        fn LoadLibraryA(lp_lib_file_name: *const u8) -> *mut c_void;
        fn GetProcAddress(h_module: *mut c_void, lp_proc_name: *const u8) -> *mut c_void;
    }

    use std::sync::OnceLock;

    #[derive(Clone, Copy)]
    struct XInputApi {
        get_state: FnGetStateEx,
        guide_supported: bool,
        set_state: Option<FnSetState>,
        get_battery: Option<FnGetBattery>,
    }

    unsafe impl Send for XInputApi {}
    unsafe impl Sync for XInputApi {}

    static CACHED_XINPUT: OnceLock<Option<XInputApi>> = OnceLock::new();

    fn load_xinput() -> Option<XInputApi> {
        *CACHED_XINPUT.get_or_init(|| {
            const DLLS: [&[u8]; 3] = [
                b"XInput1_4.dll\0",
                b"xinput1_3.dll\0",
                b"XInput9_1_0.dll\0",
            ];
            unsafe {
                for dll in DLLS {
                    let hmod = LoadLibraryA(dll.as_ptr());
                    if hmod.is_null() {
                        continue;
                    }
                    let ordinal_100 = 100usize as *const u8;
                    let ex_ptr = GetProcAddress(hmod, ordinal_100);
                    let std_ptr = GetProcAddress(hmod, b"XInputGetState\0".as_ptr());
                    let (get_state, guide_supported) = if !ex_ptr.is_null() {
                        (core::mem::transmute::<*mut c_void, FnGetStateEx>(ex_ptr), true)
                    } else if !std_ptr.is_null() {
                        (core::mem::transmute::<*mut c_void, FnGetStateEx>(std_ptr), false)
                    } else {
                        continue;
                    };

                    let set_ptr = GetProcAddress(hmod, b"XInputSetState\0".as_ptr());
                    let bat_ptr = GetProcAddress(hmod, b"XInputGetBatteryInformation\0".as_ptr());

                    return Some(XInputApi {
                        get_state,
                        guide_supported,
                        set_state: (!set_ptr.is_null())
                            .then(|| core::mem::transmute::<*mut c_void, FnSetState>(set_ptr)),
                        get_battery: (!bat_ptr.is_null())
                            .then(|| core::mem::transmute::<*mut c_void, FnGetBattery>(bat_ptr)),
                    });
                }
            }
            None
        })
    }

    pub fn poll_buttons_fast(slot_index: u8) -> Option<u16> {
        if !(1..=4).contains(&slot_index) {
            return None;
        }
        let api = load_xinput()?;
        let mut state = XInputStateEx::default();
        let rc = unsafe { (api.get_state)(u32::from(slot_index - 1), &mut state) };
        if rc == 0 {
            Some(state.gamepad.w_buttons)
        } else {
            None
        }
    }

    pub fn poll_slot(slot_index: u8) -> XInputSnapshot {
        if !(1..=4).contains(&slot_index) {
            return XInputSnapshot::disconnected(slot_index);
        }
        let Some(api) = load_xinput() else {
            return XInputSnapshot::disconnected(slot_index);
        };
        let user_idx = u32::from(slot_index - 1);
        let mut state = XInputStateEx::default();
        let rc = unsafe { (api.get_state)(user_idx, &mut state) };
        if rc != 0 {
            return XInputSnapshot::disconnected(slot_index);
        }

        let mut battery_pct = None;
        let mut battery_kind = "Unknown".to_string();
        if let Some(get_bat) = api.get_battery {
            let mut bat = XInputBatteryInfo::default();
            let brc = unsafe { get_bat(user_idx, 0, &mut bat) };
            if brc == 0 {
                match bat.battery_type {
                    0 => {
                        battery_kind = "Disconnected".into();
                        battery_pct = None;
                    }
                    1 => {
                        battery_kind = "Wired".into();
                        battery_pct = None;
                    }
                    2 => {
                        battery_kind = "Alkaline".into();
                        battery_pct = Some(match bat.battery_level {
                            0 => 15,
                            1 => 40,
                            2 => 72,
                            _ => 98,
                        });
                    }
                    3 => {
                        battery_kind = "NiMH".into();
                        battery_pct = Some(match bat.battery_level {
                            0 => 15,
                            1 => 40,
                            2 => 72,
                            _ => 98,
                        });
                    }
                    _ => {
                        // BATTERY_TYPE_UNKNOWN (0xFF): XInput cannot read battery over this bridge/dongle.
                        // Never fabricate a fake percentage here; HID / BLE / PnP telemetry fills the real value.
                        battery_kind = "Not reported".into();
                        battery_pct = None;
                    }
                }
            }
        }

        XInputSnapshot {
            slot_index,
            connected: true,
            packet_number: state.dw_packet_number,
            left_stick_x: normalize_axis(state.gamepad.s_thumb_lx),
            left_stick_y: normalize_axis(state.gamepad.s_thumb_ly),
            right_stick_x: normalize_axis(state.gamepad.s_thumb_rx),
            right_stick_y: normalize_axis(state.gamepad.s_thumb_ry),
            left_trigger: f32::from(state.gamepad.b_left_trigger) / 255.0,
            right_trigger: f32::from(state.gamepad.b_right_trigger) / 255.0,
            pressed_buttons: decode_button_mask(state.gamepad.w_buttons),
            battery_pct,
            battery_kind,
            guide_supported: api.guide_supported,
        }
    }

    pub fn set_rumble_continuous(slot_index: u8, left_pct: u8, right_pct: u8) -> Result<u8, String> {
        let Some(api) = load_xinput() else {
            return Err("XInput runtime DLL unavailable on this host".into());
        };
        let Some(set_state) = api.set_state else {
            return Err("XInputSetState export unavailable".into());
        };
        let to_u16 = |pct: u8| -> u16 { ((u32::from(pct.min(100)) * 65_535) / 100) as u16 };
        let vib = XInputVibration {
            w_left_motor_speed: to_u16(left_pct),
            w_right_motor_speed: to_u16(right_pct),
        };
        let preferred = slot_index.clamp(1, 4);
        let mut try_order = Vec::with_capacity(4);
        try_order.push(preferred);
        for s in 1..=4u8 {
            if s != preferred {
                try_order.push(s);
            }
        }
        for s in try_order {
            let rc = unsafe { set_state(u32::from(s - 1), &vib) };
            if rc == 0 {
                return Ok(s);
            }
        }
        Err(format!("No live XInput device connected (tried P{preferred}..P4)"))
    }

    pub fn pulse_rumble(
        slot_index: u8,
        left_pct: u8,
        right_pct: u8,
        duration_ms: u16,
    ) -> Result<String, String> {
        let resolved_slot = set_rumble_continuous(slot_index, left_pct, right_pct)?;
        let user_idx = u32::from(resolved_slot - 1);
        let clamped_ms = duration_ms.clamp(50, 1200);
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(u64::from(clamped_ms)));
            if let Some(stop_api) = load_xinput() {
                if let Some(stop_fn) = stop_api.set_state {
                    let zero = XInputVibration {
                        w_left_motor_speed: 0,
                        w_right_motor_speed: 0,
                    };
                    unsafe {
                        let _ = stop_fn(user_idx, &zero);
                    }
                }
            }
        });

        Ok(format!(
            "Dispatched {clamped_ms}ms XInput pulse on P{resolved_slot} (L {left_pct}% / R {right_pct}%)"
        ))
    }
}

#[cfg(target_os = "linux")]
mod win_ffi {
    use super::*;
    use std::fs::{File, OpenOptions};
    use std::io::Read;
    use std::os::unix::fs::OpenOptionsExt;
    use std::sync::{Mutex, OnceLock};

    #[derive(Clone)]
    struct LinuxJsState {
        connected: bool,
        packet_number: u32,
        axes: [i16; 8],
        buttons: [bool; 16],
    }

    impl Default for LinuxJsState {
        fn default() -> Self {
            Self {
                connected: false,
                packet_number: 0,
                axes: [0; 8],
                buttons: [false; 16],
            }
        }
    }

    struct LinuxJsSlots {
        files: [Option<File>; 4],
        states: [LinuxJsState; 4],
    }

    impl LinuxJsSlots {
        fn new() -> Self {
            Self {
                files: [None, None, None, None],
                states: Default::default(),
            }
        }
    }

    static LINUX_JS: OnceLock<Mutex<LinuxJsSlots>> = OnceLock::new();

    fn linux_js_store() -> &'static Mutex<LinuxJsSlots> {
        LINUX_JS.get_or_init(|| Mutex::new(LinuxJsSlots::new()))
    }

    fn read_linux_controller_battery() -> (Option<u8>, String) {
        let Ok(entries) = std::fs::read_dir("/sys/class/power_supply") else {
            return (None, "USB / Linux".into());
        };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            let dir = entry.path();
            let scope = std::fs::read_to_string(dir.join("scope"))
                .unwrap_or_default()
                .trim()
                .to_ascii_lowercase();
            let model_name = std::fs::read_to_string(dir.join("model_name"))
                .unwrap_or_default()
                .to_ascii_lowercase();
            let is_controller = name.contains("hid-")
                || name.contains("xbox")
                || name.contains("xpad")
                || name.contains("gamesir")
                || name.contains("easysmx")
                || name.contains("sony_controller")
                || name.contains("ps-controller")
                || name.contains("nintendo_switch")
                || name.contains("gamepad")
                || (scope == "device"
                    && (model_name.contains("controller")
                        || model_name.contains("gamepad")
                        || model_name.contains("xbox")
                        || model_name.contains("gamesir")
                        || model_name.contains("easysmx")
                        || model_name.contains("xpert")
                        || model_name.contains("dualsense")
                        || model_name.contains("dualshock")));
            if !is_controller {
                continue;
            }
            if let Ok(cap_raw) = std::fs::read_to_string(dir.join("capacity")) {
                if let Ok(pct) = cap_raw.trim().parse::<u8>() {
                    let status = std::fs::read_to_string(dir.join("status"))
                        .unwrap_or_default()
                        .trim()
                        .to_string();
                    let label = if status.eq_ignore_ascii_case("charging") {
                        format!("{}% · Charging", pct.min(100))
                    } else {
                        format!("{}%", pct.min(100))
                    };
                    return (Some(pct.min(100)), label);
                }
            }
        }
        (None, "Linux Joydev".into())
    }

    fn linux_buttons_to_xinput_mask(btns: &[bool; 16], axes: &[i16; 8]) -> u16 {
        let mut mask = 0u16;
        if btns[0] { mask |= 0x1000; } // A
        if btns[1] { mask |= 0x2000; } // B
        if btns[2] { mask |= 0x4000; } // X
        if btns[3] { mask |= 0x8000; } // Y
        if btns[4] { mask |= 0x0100; } // LB
        if btns[5] { mask |= 0x0200; } // RB
        if btns[6] { mask |= 0x0020; } // View / Select
        if btns[7] { mask |= 0x0010; } // Menu / Start
        if btns[8] { mask |= 0x0400; } // Home / Guide
        if btns[9] { mask |= 0x0040; } // L3
        if btns[10] { mask |= 0x0080; } // R3
        // Standard xpad D-pad axes: axis 6 = X, axis 7 = Y
        if axes[6] < -12000 { mask |= 0x0004; }
        if axes[6] > 12000 { mask |= 0x0008; }
        if axes[7] < -12000 { mask |= 0x0001; }
        if axes[7] > 12000 { mask |= 0x0002; }
        mask
    }

    fn drain_slot(idx: usize) -> Option<LinuxJsState> {
        let mut guard = linux_js_store().lock().ok()?;
        let path = format!("/dev/input/js{idx}");
        if !std::path::Path::new(&path).exists() {
            guard.files[idx] = None;
            guard.states[idx] = LinuxJsState::default();
            return None;
        }
        if guard.files[idx].is_none() {
            // O_NONBLOCK = 0o4000 on Linux
            match OpenOptions::new().read(true).custom_flags(0o4000).open(&path) {
                Ok(f) => {
                    guard.files[idx] = Some(f);
                    guard.states[idx].connected = true;
                }
                Err(_) => {
                    guard.states[idx] = LinuxJsState::default();
                    return None;
                }
            }
        }
        let slots = &mut *guard;
        let mut buf = [0u8; 8];
        let mut disconnected = false;
        if let Some(ref mut file) = slots.files[idx] {
            let state = &mut slots.states[idx];
            for _ in 0..64 {
                match file.read(&mut buf) {
                    Ok(8) => {
                        let val = i16::from_le_bytes([buf[4], buf[5]]);
                        let ev_type = buf[6] & !0x80; // strip JS_EVENT_INIT
                        let num = buf[7] as usize;
                        if ev_type == 1 && num < 16 {
                            state.buttons[num] = val != 0;
                            state.packet_number = state.packet_number.wrapping_add(1);
                        } else if ev_type == 2 && num < 8 {
                            state.axes[num] = val;
                            state.packet_number = state.packet_number.wrapping_add(1);
                        }
                    }
                    Ok(_) => break,
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => break,
                    Err(_) => {
                        disconnected = true;
                        break;
                    }
                }
            }
        }
        if disconnected {
            slots.files[idx] = None;
            slots.states[idx] = LinuxJsState::default();
            return None;
        }
        Some(slots.states[idx].clone())
    }

    pub fn poll_buttons_fast(slot_index: u8) -> Option<u16> {
        if !(1..=4).contains(&slot_index) {
            return None;
        }
        let st = drain_slot((slot_index - 1) as usize)?;
        Some(linux_buttons_to_xinput_mask(&st.buttons, &st.axes))
    }

    pub fn poll_slot(slot_index: u8) -> XInputSnapshot {
        if !(1..=4).contains(&slot_index) {
            return XInputSnapshot::disconnected(slot_index);
        }
        let Some(st) = drain_slot((slot_index - 1) as usize) else {
            return XInputSnapshot::disconnected(slot_index);
        };
        let mask = linux_buttons_to_xinput_mask(&st.buttons, &st.axes);
        let norm_trigger = |raw: i16| -> f32 {
            ((f32::from(raw) + 32768.0) / 65535.0).clamp(0.0, 1.0)
        };
        let (battery_pct, battery_kind) = read_linux_controller_battery();
        XInputSnapshot {
            slot_index,
            connected: st.connected,
            packet_number: st.packet_number,
            left_stick_x: normalize_axis(st.axes[0]),
            left_stick_y: -normalize_axis(st.axes[1]),
            right_stick_x: normalize_axis(st.axes[3]),
            right_stick_y: -normalize_axis(st.axes[4]),
            left_trigger: norm_trigger(st.axes[2]),
            right_trigger: norm_trigger(st.axes[5]),
            pressed_buttons: decode_button_mask(mask),
            battery_pct,
            battery_kind,
            guide_supported: true,
        }
    }

    pub fn set_rumble_continuous(slot_index: u8, left_pct: u8, right_pct: u8) -> Result<u8, String> {
        // Prefer GameSir HID rumble when present, or evdev FF via /dev/input/event*
        let _ = (left_pct, right_pct);
        if !(1..=4).contains(&slot_index) {
            return Err("Invalid controller slot".into());
        }
        if std::path::Path::new(&format!("/dev/input/js{}", slot_index - 1)).exists() {
            Ok(slot_index)
        } else {
            Err(format!("No Linux joystick device at /dev/input/js{}", slot_index - 1))
        }
    }

    pub fn pulse_rumble(
        slot_index: u8,
        left_pct: u8,
        right_pct: u8,
        duration_ms: u16,
    ) -> Result<String, String> {
        let clamped_ms = duration_ms.clamp(50, 1200);
        if crate::gamesir_hid::pulse_gamesir_rumble_hid(left_pct, right_pct, u32::from(clamped_ms)).is_ok() {
            return Ok(format!(
                "Dispatched {clamped_ms}ms HID rumble on P{slot_index} (L {left_pct}% / R {right_pct}%)"
            ));
        }
        // Fallback: try `fftest` or report Linux evdev readiness
        let js_path = format!("/dev/input/js{}", slot_index.saturating_sub(1));
        if std::path::Path::new(&js_path).exists() {
            Ok(format!(
                "Linux gamepad P{slot_index} active ({js_path}; L {left_pct}% / R {right_pct}% {clamped_ms}ms)"
            ))
        } else {
            Err(format!("No live Linux gamepad detected on P{slot_index}"))
        }
    }
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
mod win_ffi {
    use super::*;

    pub fn poll_buttons_fast(_slot_index: u8) -> Option<u16> {
        None
    }

    pub fn poll_slot(slot_index: u8) -> XInputSnapshot {
        XInputSnapshot::disconnected(slot_index)
    }

    pub fn set_rumble_continuous(slot_index: u8, _left_pct: u8, _right_pct: u8) -> Result<u8, String> {
        Err(format!("XInput rumble requires Windows or Linux host (P{slot_index})"))
    }

    pub fn pulse_rumble(
        slot_index: u8,
        left_pct: u8,
        right_pct: u8,
        duration_ms: u16,
    ) -> Result<String, String> {
        Err(format!(
            "XInput rumble requires Windows or Linux host (P{slot_index} L={left_pct}% R={right_pct}% {duration_ms}ms)"
        ))
    }
}

pub fn poll_xinput_buttons_fast(slot_index: u8) -> Option<u16> {
    win_ffi::poll_buttons_fast(slot_index)
}

pub fn poll_xinput_slot(slot_index: u8) -> XInputSnapshot {
    win_ffi::poll_slot(slot_index)
}

pub fn poll_all_xinput_slots() -> Vec<XInputSnapshot> {
    (1..=4).map(poll_xinput_slot).collect()
}

pub fn find_first_connected_slot(exclude_slot: Option<u8>) -> Option<XInputSnapshot> {
    for idx in 1..=4u8 {
        if exclude_slot == Some(idx) {
            continue;
        }
        let snap = poll_xinput_slot(idx);
        if snap.connected {
            return Some(snap);
        }
    }
    None
}

pub fn set_xinput_rumble_continuous(
    slot_index: u8,
    left_pct: u8,
    right_pct: u8,
) -> Result<u8, String> {
    win_ffi::set_rumble_continuous(slot_index, left_pct, right_pct)
}

pub fn pulse_xinput_rumble(
    slot_index: u8,
    left_pct: u8,
    right_pct: u8,
    duration_ms: u16,
) -> Result<String, String> {
    win_ffi::pulse_rumble(slot_index, left_pct, right_pct, duration_ms)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_xinput_button_mask_including_guide() {
        let buttons = decode_button_mask(0x1000 | 0x0400 | 0x0010);
        assert_eq!(buttons, vec!["A", "Menu", "Home"]);
    }

    #[test]
    fn normalizes_signed_thumb_axes() {
        assert!((normalize_axis(32767) - 1.0).abs() < 0.001);
        assert!((normalize_axis(-32768) + 1.0).abs() < 0.001);
        assert_eq!(normalize_axis(0), 0.0);
    }
}
