use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum UsbLinkKind {
    UsbOrDongle24G,
    OtherDongle,
    BluetoothBrEdr,
    BluetoothBle,
    Absent,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DetectedUsbLink {
    pub kind: UsbLinkKind,
    pub label: String,
    pub detail: String,
    pub instance_id: String,
}

pub fn extract_vid_pid(instance_id: &str) -> Option<(String, String)> {
    let upper = instance_id.to_ascii_uppercase();
    let vid_pos = upper.find("VID_")?;
    let vid = upper.get(vid_pos + 4..vid_pos + 8)?;
    let pid_pos = upper.find("PID_")?;
    let pid = upper.get(pid_pos + 4..pid_pos + 8)?;
    Some((vid.to_string(), pid.to_string()))
}

pub fn classify_pnp_instances(instance_ids: &[String]) -> Vec<DetectedUsbLink> {
    let mut links = Vec::new();
    let mut seen_vid_pid = std::collections::HashSet::new();

    for entry in instance_ids {
        let upper = entry.to_ascii_uppercase();

        // Never treat virtual ViGEmBus / Nefarius / vJoy / HidHide bus devices as physical hardware
        if upper.contains("VIGEM")
            || upper.contains("NEFARIUS")
            || upper.contains("VJOY")
            || upper.contains("HIDHIDE")
            || upper.starts_with("ROOT\\")
        {
            continue;
        }

        // GameSir VID 3537 USB / 2.4 GHz 8K / GIP transports (G7 Pro 8K, G7 Pro, Cyclone 2, Tarantula Pro 8K, G7 SE)
        if upper.contains("VID_3537") && (upper.starts_with("USB\\") || upper.starts_with("HID\\")) {
            if let Some((vid, pid)) = extract_vid_pid(&upper) {
                let key = format!("GAMESIR:{vid}:{pid}");
                if seen_vid_pid.insert(key) {
                    let pid_num = u16::from_str_radix(&pid, 16).unwrap_or(0);
                    let desc = voltgeist_protocol::gamesir_device_from_vid_pid(0x3537, pid_num);
                    let label = desc
                        .as_ref()
                        .map(|d| d.name.clone())
                        .unwrap_or_else(|| "GameSir Controller / 2.4 GHz Dongle".into());
                    let detail = desc
                        .as_ref()
                        .map(|d| format!("{} · {} Hz · VID 3537 PID {pid}", d.name, d.max_polling_hz))
                        .unwrap_or_else(|| format!("GameSir HID · VID 3537 PID {pid}"));
                    links.push(DetectedUsbLink {
                        kind: UsbLinkKind::UsbOrDongle24G,
                        label,
                        detail,
                        instance_id: entry.clone(),
                    });
                }
                continue;
            }
        }

        // EasySMX X20 Pro 2.4 GHz receiver (VID 413D PID 2131)
        if upper.contains("VID_413D&PID_2131")
            && (upper.contains("MI_00") || upper.contains("IG_") || upper.starts_with("USB\\VID_413D&PID_2131\\"))
        {
            if seen_vid_pid.insert("413D:2131".to_string()) {
                links.push(DetectedUsbLink {
                    kind: UsbLinkKind::UsbOrDongle24G,
                    label: "EasySMX 2.4 GHz Receiver".into(),
                    detail: "EasySMX X20 Pro 2.4 GHz Dongle (VID 413D PID 2131)".into(),
                    instance_id: entry.clone(),
                });
            }
            continue;
        }

        // EasySMX D10 wired / 2.4 GHz WinUSB or composite transport (PadLab: VID 2345 PID E062 receiver)
        if upper.starts_with("USB\\")
            && (upper.contains("D10")
                || upper.contains("VID_2345&PID_E062")
                || upper.contains("VID_413D&PID_2133")
                || upper.contains("VID_2DC8&PID_3109"))
        {
            let key = extract_vid_pid(&upper)
                .map(|(v, p)| format!("D10:{v}:{p}"))
                .unwrap_or_else(|| "D10:USB".to_string());
            if seen_vid_pid.insert(key) {
                links.push(DetectedUsbLink {
                    kind: UsbLinkKind::UsbOrDongle24G,
                    label: "EasySMX D10 USB / 2.4 GHz".into(),
                    detail: "EasySMX D10 direct transport (PadLab · EP83 wired / 2345:E062 C0/5A+5C 2.4 GHz)".into(),
                    instance_id: entry.clone(),
                });
            }
            continue;
        }

        if upper.contains("USB\\VID_045E&PID_028E") {
            if seen_vid_pid.insert("045E:028E".to_string()) {
                links.push(DetectedUsbLink {
                    kind: UsbLinkKind::OtherDongle,
                    label: "Xbox 360 / XInput Controller".into(),
                    detail: "Standard Xbox 360 / XInput USB transport (VID 045E PID 028E)".into(),
                    instance_id: entry.clone(),
                });
            }
            continue;
        }

        let is_gamepad = upper.contains("IG_")
            || upper.contains("XUSB")
            || upper.contains("XNACOMPOSITE")
            || upper.contains("XBOX");
        if is_gamepad && (upper.starts_with("USB\\") || upper.starts_with("HID\\")) {
            if let Some((vid, pid)) = extract_vid_pid(&upper) {
                let key = format!("{vid}:{pid}");
                if seen_vid_pid.insert(key) {
                    links.push(DetectedUsbLink {
                        kind: UsbLinkKind::OtherDongle,
                        label: "2.4 GHz / Wired Gamepad".into(),
                        detail: format!("VID {vid} PID {pid}"),
                        instance_id: entry.clone(),
                    });
                }
                continue;
            }
        }

        let has_easysmx_mac = upper.contains("98B6E9")
            || upper.contains("98B6EA")
            || upper.contains("98B6EC")
            || upper.contains("98B6ED");

        if upper.contains("BTHLE") && has_easysmx_mac {
            if seen_vid_pid.insert(format!("BLE:{upper}")) {
                links.push(DetectedUsbLink {
                    kind: UsbLinkKind::BluetoothBle,
                    label: "BLE KeyLinker Peripheral".into(),
                    detail: "GATT configuration channel active".into(),
                    instance_id: entry.clone(),
                });
            }
            continue;
        }

        if upper.starts_with("BTHENUM\\")
            && (upper.contains("VID&0002045E") || has_easysmx_mac)
        {
            if seen_vid_pid.insert("BTHENUM:GAMEPAD".to_string()) {
                links.push(DetectedUsbLink {
                    kind: UsbLinkKind::BluetoothBrEdr,
                    label: "Bluetooth BR/EDR".into(),
                    detail: "Standard wireless HID link".into(),
                    instance_id: entry.clone(),
                });
            }
        }
    }
    links
}

/// Zero-overhead native Win32 Configuration Manager enumeration (< 1 ms, 0 subprocesses).
/// Replaces legacy powershell.exe Get-PnpDevice calls that previously caused 1+ second UI stalls.
#[cfg(target_os = "windows")]
pub fn enumerate_pnp_instance_ids() -> Vec<String> {
    const CR_SUCCESS: u32 = 0;
    const CM_GETIDLIST_FILTER_PRESENT: u32 = 0x0000_0100;

    #[link(name = "cfgmgr32")]
    extern "system" {
        fn CM_Get_Device_ID_List_SizeW(
            pul_len: *mut u32,
            psz_filter: *const u16,
            ul_flags: u32,
        ) -> u32;
        fn CM_Get_Device_ID_ListW(
            psz_filter: *const u16,
            buffer: *mut u16,
            buffer_len: u32,
            ul_flags: u32,
        ) -> u32;
    }

    let mut needed: u32 = 0;
    let size_rc = unsafe {
        CM_Get_Device_ID_List_SizeW(&mut needed, std::ptr::null(), CM_GETIDLIST_FILTER_PRESENT)
    };
    if size_rc != CR_SUCCESS || needed == 0 {
        return Vec::new();
    }

    // Add modest headroom in case a device arrives between size query and read
    let cap = (needed as usize).saturating_add(256);
    let mut buf: Vec<u16> = vec![0u16; cap];
    let list_rc = unsafe {
        CM_Get_Device_ID_ListW(
            std::ptr::null(),
            buf.as_mut_ptr(),
            buf.len() as u32,
            CM_GETIDLIST_FILTER_PRESENT,
        )
    };
    if list_rc != CR_SUCCESS {
        return Vec::new();
    }

    let mut out = Vec::new();
    for slice in buf.split(|&ch| ch == 0) {
        if slice.is_empty() {
            if !out.is_empty() {
                break;
            }
            continue;
        }
        let s = String::from_utf16_lossy(slice);
        let trimmed = s.trim();
        if !trimmed.is_empty() {
            out.push(trimmed.to_string());
        }
    }
    out
}

#[cfg(target_os = "linux")]
pub fn enumerate_pnp_instance_ids() -> Vec<String> {
    let mut out = Vec::new();
    // 1. Scan /sys/bus/usb/devices for VID/PID and product tags
    if let Ok(entries) = std::fs::read_dir("/sys/bus/usb/devices") {
        for entry in entries.flatten() {
            let dir = entry.path();
            let vid = match std::fs::read_to_string(dir.join("idVendor")) {
                Ok(v) => v.trim().to_ascii_uppercase(),
                Err(_) => continue,
            };
            let pid = match std::fs::read_to_string(dir.join("idProduct")) {
                Ok(p) => p.trim().to_ascii_uppercase(),
                Err(_) => continue,
            };
            if vid.len() != 4 || pid.len() != 4 {
                continue;
            }
            let dev_name = entry.file_name().to_string_lossy().to_string();
            let prod = std::fs::read_to_string(dir.join("product"))
                .unwrap_or_default()
                .trim()
                .to_ascii_uppercase();
            let suffix = if prod.contains("XBOX") || prod.contains("GAMEPAD") || prod.contains("CONTROLLER") {
                format!("{dev_name}_XBOX")
            } else if prod.contains("D10") {
                format!("{dev_name}_D10")
            } else {
                dev_name
            };
            out.push(format!("USB\\VID_{vid}&PID_{pid}\\{suffix}"));
        }
    }
    // 2. Scan /sys/bus/hid/devices (covers Bluetooth BR/EDR & HID-over-GATT gamepads)
    if let Ok(entries) = std::fs::read_dir("/sys/bus/hid/devices") {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_ascii_uppercase();
            // Format: BBBB:VVVV:PPPP.IIII (bus 0003=USB, 0005=Bluetooth)
            let parts: Vec<&str> = name.split([':', '.']).collect();
            if parts.len() >= 3 && parts[1].len() == 4 && parts[2].len() == 4 {
                let bus = parts[0];
                let vid = parts[1];
                let pid = parts[2];
                let uevent = std::fs::read_to_string(entry.path().join("uevent"))
                    .unwrap_or_default()
                    .to_ascii_uppercase();
                let is_pad = uevent.contains("GAMESIR")
                    || uevent.contains("EASYSMX")
                    || uevent.contains("XBOX")
                    || uevent.contains("GAMEPAD")
                    || uevent.contains("CONTROLLER")
                    || vid == "3537"
                    || vid == "413D"
                    || vid == "2345"
                    || vid == "045E";
                if is_pad {
                    if bus == "0005" {
                        out.push(format!("BTHENUM\\VID&0002{vid}_PID_{pid}\\{name}"));
                    } else {
                        out.push(format!("HID\\VID_{vid}&PID_{pid}&IG_00\\{name}"));
                    }
                }
            }
        }
    }
    out
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn enumerate_pnp_instance_ids() -> Vec<String> {
    Vec::new()
}

pub fn enumerate_windows_links() -> Vec<DetectedUsbLink> {
    let ids = enumerate_pnp_instance_ids();
    classify_pnp_instances(&ids)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct OsBluetoothBatteryReading {
    pub instance_id: String,
    pub friendly_name: String,
    pub battery_pct: u8,
    pub charging: bool,
}

fn looks_like_gamepad_bt_device(instance_id: &str, friendly_name: &str) -> bool {
    let id_u = instance_id.to_ascii_uppercase();
    let name_l = friendly_name.to_ascii_lowercase();
    let is_bt = id_u.starts_with("BTHENUM\\")
        || id_u.starts_with("BTHLE\\")
        || id_u.starts_with("BTHLEDEVICE\\");
    if !is_bt {
        return false;
    }
    // Exclude audio headsets, mice, keyboards, phones, speakers
    if name_l.contains("mouse")
        || name_l.contains("keyboard")
        || name_l.contains("airpods")
        || name_l.contains("buds")
        || name_l.contains("headset")
        || name_l.contains("headphone")
        || name_l.contains("speaker")
        || name_l.contains("watch")
        || name_l.contains("pencil")
        || name_l.contains("trackpad")
    {
        return false;
    }
    name_l.contains("controller")
        || name_l.contains("gamepad")
        || name_l.contains("xbox")
        || name_l.contains("gamesir")
        || name_l.contains("cyclone")
        || name_l.contains("tarantula")
        || name_l.contains("easysmx")
        || name_l.contains("xpert")
        || name_l.contains("x20")
        || name_l.contains("x10")
        || name_l.contains("x15")
        || name_l.contains("x05")
        || name_l.contains("d10")
        || name_l.contains("dune")
        || name_l.contains("pro controller")
        || name_l.contains("wireless controller")
        || name_l.contains("dualsense")
        || name_l.contains("dualshock")
        || name_l.contains("8bitdo")
        || id_u.contains("VID&0002045E")
        || id_u.contains("VID_045E")
        || id_u.contains("VID&00023537")
        || id_u.contains("VID_3537")
        || id_u.contains("VID&0002413D")
        || id_u.contains("VID_413D")
        || id_u.contains("VID&0002054C")
        || id_u.contains("VID&0002057E")
        || id_u.contains("98B6E9")
        || id_u.contains("98B6EA")
        || id_u.contains("98B6EC")
        || id_u.contains("98B6ED")
}

/// Zero-subprocess native Win32 Configuration Manager Bluetooth battery reader (< 2 ms).
/// Queries `DEVPKEY_Bluetooth_Battery` (`{104EA319-6EE2-4701-BD47-8DDBF425BBE5}`, pid 2) on every
/// currently PRESENT Bluetooth gamepad devnode (EasySMX, GameSir, Xbox Series X, DualSense, Switch Pro).
#[cfg(target_os = "windows")]
pub fn read_os_bluetooth_controller_batteries() -> Vec<OsBluetoothBatteryReading> {
    const CR_SUCCESS: u32 = 0;
    const CM_LOCATE_DEVNODE_NORMAL: u32 = 0x0000_0000;
    const DEVPROP_TYPE_BYTE: u32 = 0x0000_0003;
    const DEVPROP_TYPE_UINT32: u32 = 0x0000_0007;
    const DEVPROP_TYPE_STRING: u32 = 0x0000_0012;
    const DEVPROP_TYPE_BOOLEAN: u32 = 0x0000_0011;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct DevPropKey {
        fmtid: [u8; 16],
        pid: u32,
    }

    // {104EA319-6EE2-4701-BD47-8DDBF425BBE5} pid 2 -> DEVPKEY_Bluetooth_Battery (u8, 0..=100)
    const DEVPKEY_BLUETOOTH_BATTERY: DevPropKey = DevPropKey {
        fmtid: [
            0x19, 0xA3, 0x4E, 0x10, 0xE2, 0x6E, 0x01, 0x47, 0xBD, 0x47, 0x8D, 0xDB, 0xF4, 0x25,
            0xBB, 0xE5,
        ],
        pid: 2,
    };
    // {83DA6326-97A6-4088-9453-A1923F573B29} pid 15 -> DEVPKEY_Aep_IsConnected (DEVPROP_BOOLEAN)
    const DEVPKEY_AEP_IS_CONNECTED: DevPropKey = DevPropKey {
        fmtid: [
            0x26, 0x63, 0xDA, 0x83, 0xA6, 0x97, 0x88, 0x40, 0x94, 0x53, 0xA1, 0x92, 0x3F, 0x57,
            0x3B, 0x29,
        ],
        pid: 15,
    };
    // {A45C254E-DF1C-4EFD-8020-67D146A850E0} pid 14 -> DEVPKEY_Device_FriendlyName
    const DEVPKEY_DEVICE_FRIENDLY_NAME: DevPropKey = DevPropKey {
        fmtid: [
            0x4E, 0x25, 0x5C, 0xA4, 0x1C, 0xDF, 0xFD, 0x4E, 0x80, 0x20, 0x67, 0xD1, 0x46, 0xA8,
            0x50, 0xE0,
        ],
        pid: 14,
    };
    // {B725F130-47EF-101A-A5F1-02608C9EEBAC} pid 10 -> DEVPKEY_NAME
    const DEVPKEY_NAME: DevPropKey = DevPropKey {
        fmtid: [
            0x30, 0xF1, 0x25, 0xB7, 0xEF, 0x47, 0x1A, 0x10, 0xA5, 0xF1, 0x02, 0x60, 0x8C, 0x9E,
            0xEB, 0xAC,
        ],
        pid: 10,
    };

    #[link(name = "cfgmgr32")]
    extern "system" {
        fn CM_Locate_DevNodeW(
            pdn_dev_inst: *mut u32,
            p_device_id: *const u16,
            ul_flags: u32,
        ) -> u32;
        fn CM_Get_DevNode_PropertyW(
            dn_dev_inst: u32,
            property_key: *const DevPropKey,
            property_type: *mut u32,
            property_buffer: *mut u8,
            property_buffer_size: *mut u32,
            ul_flags: u32,
        ) -> u32;
    }

    fn read_prop_string(dev_inst: u32, key: &DevPropKey) -> Option<String> {
        let mut ptype = 0u32;
        let mut size = 0u32;
        unsafe {
            CM_Get_DevNode_PropertyW(dev_inst, key, &mut ptype, std::ptr::null_mut(), &mut size, 0);
        }
        if size < 2 || size > 4096 {
            return None;
        }
        let mut buf = vec![0u8; size as usize];
        let rc = unsafe {
            CM_Get_DevNode_PropertyW(dev_inst, key, &mut ptype, buf.as_mut_ptr(), &mut size, 0)
        };
        if rc != CR_SUCCESS || ptype != DEVPROP_TYPE_STRING {
            return None;
        }
        let u16s: Vec<u16> = buf
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .take_while(|&w| w != 0)
            .collect();
        let s = String::from_utf16_lossy(&u16s).trim().to_string();
        (!s.is_empty()).then_some(s)
    }

    fn read_prop_u8(dev_inst: u32, key: &DevPropKey) -> Option<u8> {
        let mut ptype = 0u32;
        let mut buf = [0u8; 4];
        let mut size = buf.len() as u32;
        let rc = unsafe {
            CM_Get_DevNode_PropertyW(dev_inst, key, &mut ptype, buf.as_mut_ptr(), &mut size, 0)
        };
        if rc != CR_SUCCESS || size == 0 {
            return None;
        }
        if ptype == DEVPROP_TYPE_BYTE {
            Some(buf[0])
        } else if ptype == DEVPROP_TYPE_UINT32 && size >= 4 {
            let v = u32::from_le_bytes(buf);
            (v <= 100).then_some(v as u8)
        } else {
            None
        }
    }

    fn is_explicitly_disconnected(dev_inst: u32) -> bool {
        let mut ptype = 0u32;
        let mut val = 0u8;
        let mut size = 1u32;
        let rc = unsafe {
            CM_Get_DevNode_PropertyW(
                dev_inst,
                &DEVPKEY_AEP_IS_CONNECTED,
                &mut ptype,
                &mut val,
                &mut size,
                0,
            )
        };
        // DEVPROP_FALSE == 0; DEVPROP_TRUE == 0xFF (-1i8)
        rc == CR_SUCCESS && ptype == DEVPROP_TYPE_BOOLEAN && val == 0
    }

    let mut out = Vec::new();
    let ids = enumerate_pnp_instance_ids();
    for id in ids {
        let upper = id.to_ascii_uppercase();
        if !upper.starts_with("BTHENUM\\")
            && !upper.starts_with("BTHLE\\")
            && !upper.starts_with("BTHLEDEVICE\\")
        {
            continue;
        }
        let wide: Vec<u16> = id.encode_utf16().chain(std::iter::once(0)).collect();
        let mut dev_inst = 0u32;
        let rc = unsafe { CM_Locate_DevNodeW(&mut dev_inst, wide.as_ptr(), CM_LOCATE_DEVNODE_NORMAL) };
        if rc != CR_SUCCESS || dev_inst == 0 {
            continue;
        }
        if is_explicitly_disconnected(dev_inst) {
            continue;
        }
        let Some(pct) = read_prop_u8(dev_inst, &DEVPKEY_BLUETOOTH_BATTERY) else {
            continue;
        };
        if pct > 100 {
            continue;
        }
        let friendly = read_prop_string(dev_inst, &DEVPKEY_DEVICE_FRIENDLY_NAME)
            .or_else(|| read_prop_string(dev_inst, &DEVPKEY_NAME))
            .unwrap_or_default();
        if !looks_like_gamepad_bt_device(&id, &friendly) {
            continue;
        }
        out.push(OsBluetoothBatteryReading {
            instance_id: id,
            friendly_name: friendly,
            battery_pct: pct,
            charging: false,
        });
    }
    out
}

#[cfg(target_os = "linux")]
pub fn read_os_bluetooth_controller_batteries() -> Vec<OsBluetoothBatteryReading> {
    let mut out = Vec::new();
    let Ok(entries) = std::fs::read_dir("/sys/class/power_supply") else {
        return out;
    };
    for entry in entries.flatten() {
        let dir = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let scope = std::fs::read_to_string(dir.join("scope"))
            .unwrap_or_default()
            .trim()
            .to_ascii_lowercase();
        let model = std::fs::read_to_string(dir.join("model_name"))
            .unwrap_or_default()
            .trim()
            .to_string();
        let lower_name = name.to_ascii_lowercase();
        let lower_model = model.to_ascii_lowercase();
        let is_pad = lower_name.contains("hid-")
            || lower_name.contains("xbox")
            || lower_name.contains("xpad")
            || lower_name.contains("gamesir")
            || lower_name.contains("easysmx")
            || lower_name.contains("sony_controller")
            || lower_name.contains("ps-controller")
            || lower_name.contains("nintendo_switch")
            || (scope == "device"
                && (lower_model.contains("controller")
                    || lower_model.contains("gamepad")
                    || lower_model.contains("gamesir")
                    || lower_model.contains("easysmx")
                    || lower_model.contains("xbox")));
        if !is_pad {
            continue;
        }
        if let Ok(cap_raw) = std::fs::read_to_string(dir.join("capacity")) {
            if let Ok(pct) = cap_raw.trim().parse::<u8>() {
                let status = std::fs::read_to_string(dir.join("status"))
                    .unwrap_or_default()
                    .trim()
                    .to_ascii_lowercase();
                out.push(OsBluetoothBatteryReading {
                    instance_id: name.clone(),
                    friendly_name: if model.is_empty() { name } else { model },
                    battery_pct: pct.min(100),
                    charging: status == "charging",
                });
            }
        }
    }
    out
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn read_os_bluetooth_controller_batteries() -> Vec<OsBluetoothBatteryReading> {
    Vec::new()
}

/// Picks the best matching OS Bluetooth / HID power-supply battery reading for a controller model.
pub fn match_os_battery_for_model(
    readings: &[OsBluetoothBatteryReading],
    model: voltgeist_protocol::ControllerModelId,
) -> Option<(u8, bool)> {
    if readings.is_empty() {
        return None;
    }
    let want_tokens: &[&str] = match model {
        voltgeist_protocol::ControllerModelId::GamesirCyclone2 => &["cyclone", "gamesir", "3537"],
        voltgeist_protocol::ControllerModelId::GamesirG7Pro
        | voltgeist_protocol::ControllerModelId::GamesirG7Pro8k => &["g7", "gamesir", "3537"],
        voltgeist_protocol::ControllerModelId::GamesirTarantulaPro8k => &["tarantula", "gamesir", "3537"],
        voltgeist_protocol::ControllerModelId::GamesirG7Se => return None,
        voltgeist_protocol::ControllerModelId::X20Pro => &["x20 pro", "xpert2", "easysmx", "98b6e"],
        voltgeist_protocol::ControllerModelId::X20 => &["x20", "xpert", "easysmx", "98b6e"],
        voltgeist_protocol::ControllerModelId::X10 => &["x10", "easysmx", "qmacro"],
        voltgeist_protocol::ControllerModelId::X15 => &["x15", "easysmx"],
        voltgeist_protocol::ControllerModelId::X05Pro => &["x05", "easysmx"],
        voltgeist_protocol::ControllerModelId::D10 => &["d10", "easysmx"],
        voltgeist_protocol::ControllerModelId::Dune => &["dune", "easysmx"],
        voltgeist_protocol::ControllerModelId::GenericKeylinker => &["xpert", "easysmx", "keylinker", "98b6e"],
        voltgeist_protocol::ControllerModelId::GenericXinput => &["xbox", "wireless controller", "gamepad", "controller"],
    };
    if let Some(hit) = readings.iter().find(|r| {
        let hay = format!("{} {}", r.friendly_name, r.instance_id).to_ascii_lowercase();
        want_tokens.iter().any(|t| hay.contains(t))
    }) {
        return Some((hit.battery_pct, hit.charging));
    }
    // Single-controller fallback: if exactly one Bluetooth gamepad battery is active on the OS,
    // use it (many wireless gamepads expose "Xbox Wireless Controller" over Bluetooth regardless of brand).
    if readings.len() == 1 {
        return Some((readings[0].battery_pct, readings[0].charging));
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_x20_usb_dongle_and_ble_links() {
        let sample = vec![
            r"USB\VID_045E&PID_028E\123456".to_string(),
            r"BTHENUM\DEV_98B6E9001122\7&1234&0&BluetoothDevice_98B6E9001122".to_string(),
            r"BTHLE\Dev_98b6ec00aabb\7&11&0&0000".to_string(),
        ];
        let links = classify_pnp_instances(&sample);
        assert_eq!(links.len(), 3);
        assert_eq!(links[0].kind, UsbLinkKind::OtherDongle);
        assert_eq!(links[1].kind, UsbLinkKind::BluetoothBrEdr);
        assert_eq!(links[2].kind, UsbLinkKind::BluetoothBle);
    }

    #[test]
    fn ignores_vigembus_virtual_devices_in_pnp_classification() {
        let sample = vec![
            r"ROOT\SYSTEM\0002".to_string(),
            r"USB\VID_045E&PID_028E&IG_00\NEFARIUS_VIGEM_X360".to_string(),
            r"HID\VIGEMBUS_VIRTUAL_XBOX\0001".to_string(),
        ];
        let links = classify_pnp_instances(&sample);
        assert!(links.is_empty());
    }

    #[test]
    fn classifies_d10_and_x20_pro_links() {
        let sample = vec![
            r"USB\VID_413D&PID_2131\0001".to_string(),
            r"USB\VID_413D&PID_2133\D10_RF".to_string(),
        ];
        let links = classify_pnp_instances(&sample);
        assert_eq!(links.len(), 2);
        assert!(links.iter().any(|l| l.detail.contains("X20 Pro")));
        assert!(links.iter().any(|l| l.detail.contains("D10")));
    }

    #[test]
    fn native_pnp_enumeration_runs_without_panic() {
        let ids = enumerate_pnp_instance_ids();
        #[cfg(target_os = "windows")]
        assert!(!ids.is_empty(), "Expected live Windows PnP device IDs via cfgmgr32");
        let _ = ids;
    }

    #[test]
    fn matches_os_bluetooth_battery_to_gamesir_easysmx_and_xbox_models() {
        let samples = vec![
            OsBluetoothBatteryReading {
                instance_id: r"BTHLE\Dev_98B6E9112233\0001".into(),
                friendly_name: "EasySMX X15 Controller".into(),
                battery_pct: 78,
                charging: false,
            },
            OsBluetoothBatteryReading {
                instance_id: r"BTHENUM\DEV_AABBCCDDEEFF\0001".into(),
                friendly_name: "GameSir-Cyclone 2".into(),
                battery_pct: 64,
                charging: true,
            },
        ];
        assert_eq!(
            match_os_battery_for_model(&samples, voltgeist_protocol::ControllerModelId::X15),
            Some((78, false))
        );
        assert_eq!(
            match_os_battery_for_model(&samples, voltgeist_protocol::ControllerModelId::GamesirCyclone2),
            Some((64, true))
        );
        assert_eq!(
            match_os_battery_for_model(&samples, voltgeist_protocol::ControllerModelId::GamesirG7Se),
            None
        );
    }
}
