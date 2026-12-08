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
                    let desc = x20_protocol::gamesir_device_from_vid_pid(0x3537, pid_num);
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
}
