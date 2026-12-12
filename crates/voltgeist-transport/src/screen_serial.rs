//! Pure-Rust Windows COM serial uploader for EasySMX X20 Pro White Flash Mode (`VID_EEEF&PID_268A`).
//! Ports `ScreenSerialTransport` + `ScreenStreamTransport` + `ScreenSender` byte-for-byte with zero external crates.

use voltgeist_protocol::{
    build_screen_crc_query, build_screen_data_packet, build_screen_flash_query,
    build_screen_handshake, encode_animation_screen_asset_fitting, encode_screen_metadata,
    encode_still_screen_asset, identify_screen_chip, is_supported_screen_flash, screen_crc32,
    screen_nonce_now, validate_screen_handshake, ScreenComProbeResult, ScreenUploadReport,
    SCREEN_ASSET_ADDRESS, SCREEN_HEIGHT, SCREEN_METADATA_ADDRESS, SCREEN_WIDTH,
    SCREEN_X20_PRO_MAGIC,
};

pub fn is_valid_com_port_name(name: &str) -> bool {
    let trimmed = name.trim();
    if trimmed.starts_with("/dev/ttyACM") || trimmed.starts_with("/dev/ttyUSB") {
        return trimmed.len() <= 24;
    }
    let up = trimmed.to_ascii_uppercase();
    if let Some(rest) = up.strip_prefix("COM") {
        !rest.is_empty()
            && rest.len() <= 4
            && rest.chars().all(|c| c.is_ascii_digit())
            && !rest.starts_with('0')
    } else {
        false
    }
}

#[cfg(target_os = "windows")]
mod win_com {
    use super::*;
    use std::ffi::c_void;
    use std::time::{Duration, Instant};

    type Handle = *mut c_void;
    type Hkey = *mut c_void;

    const INVALID_HANDLE_VALUE: Handle = (-1isize) as Handle;
    const GENERIC_READ: u32 = 0x8000_0000;
    const GENERIC_WRITE: u32 = 0x4000_0000;
    const OPEN_EXISTING: u32 = 3;
    const PURGE_RXCLEAR: u32 = 0x0008;
    const PURGE_TXCLEAR: u32 = 0x0004;
    const HKEY_LOCAL_MACHINE: Hkey = 0x8000_0002usize as Hkey;
    const KEY_READ: u32 = 0x20019;
    const ERROR_SUCCESS: i32 = 0;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Dcb {
        dcb_length: u32,
        baud_rate: u32,
        flags: u32,
        w_reserved: u16,
        xon_lim: u16,
        xoff_lim: u16,
        byte_size: u8,
        parity: u8,
        stop_bits: u8,
        xon_char: i8,
        xoff_char: i8,
        error_char: i8,
        eof_char: i8,
        evt_char: i8,
        w_reserved1: u16,
    }

    #[repr(C)]
    struct CommTimeouts {
        read_interval_timeout: u32,
        read_total_timeout_multiplier: u32,
        read_total_timeout_constant: u32,
        write_total_timeout_multiplier: u32,
        write_total_timeout_constant: u32,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateFileW(
            file_name: *const u16,
            desired_access: u32,
            share_mode: u32,
            security_attributes: *mut c_void,
            creation_disposition: u32,
            flags_and_attributes: u32,
            template_file: Handle,
        ) -> Handle;
        fn CloseHandle(handle: Handle) -> i32;
        fn GetCommState(handle: Handle, dcb: *mut Dcb) -> i32;
        fn SetCommState(handle: Handle, dcb: *const Dcb) -> i32;
        fn SetCommTimeouts(handle: Handle, timeouts: *const CommTimeouts) -> i32;
        fn PurgeComm(handle: Handle, flags: u32) -> i32;
        fn ReadFile(
            handle: Handle,
            buffer: *mut u8,
            bytes_to_read: u32,
            bytes_read: *mut u32,
            overlapped: *mut c_void,
        ) -> i32;
        fn WriteFile(
            handle: Handle,
            buffer: *const u8,
            bytes_to_write: u32,
            bytes_written: *mut u32,
            overlapped: *mut c_void,
        ) -> i32;
    }

    #[link(name = "advapi32")]
    extern "system" {
        fn RegOpenKeyExW(
            hkey: Hkey,
            sub_key: *const u16,
            options: u32,
            sam_desired: u32,
            phk_result: *mut Hkey,
        ) -> i32;
        fn RegEnumKeyExW(
            hkey: Hkey,
            index: u32,
            name: *mut u16,
            lpcch_name: *mut u32,
            reserved: *mut u32,
            class: *mut u16,
            lpcch_class: *mut u32,
            last_write_time: *mut c_void,
        ) -> i32;
        fn RegQueryValueExW(
            hkey: Hkey,
            value_name: *const u16,
            reserved: *mut u32,
            value_type: *mut u32,
            data: *mut u8,
            lpcb_data: *mut u32,
        ) -> i32;
        fn RegEnumValueW(
            hkey: Hkey,
            index: u32,
            value_name: *mut u16,
            lpcch_value_name: *mut u32,
            reserved: *mut u32,
            value_type: *mut u32,
            data: *mut u8,
            lpcb_data: *mut u32,
        ) -> i32;
        fn RegCloseKey(hkey: Hkey) -> i32;
    }

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn from_wide_buf(buf: &[u16]) -> String {
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        String::from_utf16_lossy(&buf[..len])
    }

    fn reg_subkeys(parent: Hkey) -> Vec<String> {
        let mut out = Vec::new();
        let mut idx = 0u32;
        loop {
            let mut buf = [0u16; 260];
            let mut len = buf.len() as u32;
            let rc = unsafe {
                RegEnumKeyExW(
                    parent,
                    idx,
                    buf.as_mut_ptr(),
                    &mut len,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                )
            };
            if rc != ERROR_SUCCESS {
                break;
            }
            out.push(String::from_utf16_lossy(&buf[..len as usize]));
            idx += 1;
        }
        out
    }

    fn active_serial_ports() -> Vec<String> {
        let mut out = Vec::new();
        let sub = to_wide("HARDWARE\\DEVICEMAP\\SERIALCOMM");
        let mut hkey: Hkey = std::ptr::null_mut();
        if unsafe { RegOpenKeyExW(HKEY_LOCAL_MACHINE, sub.as_ptr(), 0, KEY_READ, &mut hkey) }
            != ERROR_SUCCESS
        {
            return out;
        }
        let mut idx = 0u32;
        loop {
            let mut name_buf = [0u16; 260];
            let mut name_len = name_buf.len() as u32;
            let mut data_buf = [0u8; 256];
            let mut data_len = data_buf.len() as u32;
            let mut ty = 0u32;
            let rc = unsafe {
                RegEnumValueW(
                    hkey,
                    idx,
                    name_buf.as_mut_ptr(),
                    &mut name_len,
                    std::ptr::null_mut(),
                    &mut ty,
                    data_buf.as_mut_ptr(),
                    &mut data_len,
                )
            };
            if rc != ERROR_SUCCESS {
                break;
            }
            if data_len >= 2 {
                let u16s: Vec<u16> = data_buf[..data_len as usize]
                    .chunks_exact(2)
                    .map(|c| u16::from_le_bytes([c[0], c[1]]))
                    .collect();
                let port = from_wide_buf(&u16s).trim().to_ascii_uppercase();
                if is_valid_com_port_name(&port) && !out.contains(&port) {
                    out.push(port);
                }
            }
            idx += 1;
        }
        unsafe { RegCloseKey(hkey) };
        out
    }

    fn extract_com_port_from_text(text: &str) -> Option<String> {
        let up = text.to_ascii_uppercase();
        let bytes = up.as_bytes();
        let mut i = 0usize;
        while i + 4 <= bytes.len() {
            if &bytes[i..i + 3] == b"COM" && bytes[i + 3].is_ascii_digit() {
                let mut end = i + 3;
                while end < bytes.len() && bytes[end].is_ascii_digit() {
                    end += 1;
                }
                let candidate = &up[i..end];
                if is_valid_com_port_name(candidate) {
                    return Some(candidate.to_string());
                }
            }
            i += 1;
        }
        None
    }

    fn query_reg_string(hkey: Hkey, value_name: &str) -> Option<String> {
        let val_w = to_wide(value_name);
        let mut data = [0u8; 512];
        let mut data_len = data.len() as u32;
        let mut ty = 0u32;
        if unsafe {
            RegQueryValueExW(
                hkey,
                val_w.as_ptr(),
                std::ptr::null_mut(),
                &mut ty,
                data.as_mut_ptr(),
                &mut data_len,
            )
        } == ERROR_SUCCESS
            && data_len >= 2
        {
            let u16s: Vec<u16> = data[..data_len as usize]
                .chunks_exact(2)
                .map(|c| u16::from_le_bytes([c[0], c[1]]))
                .collect();
            let s = from_wide_buf(&u16s).trim().to_string();
            if !s.is_empty() {
                return Some(s);
            }
        }
        None
    }

    pub fn discover_eeef_com_ports() -> Vec<String> {
        let live_ports = active_serial_ports();
        if live_ports.is_empty() {
            return Vec::new();
        }
        let mut found = Vec::new();
        let usb_path = to_wide("SYSTEM\\CurrentControlSet\\Enum\\USB");
        let mut usb_key: Hkey = std::ptr::null_mut();
        if unsafe { RegOpenKeyExW(HKEY_LOCAL_MACHINE, usb_path.as_ptr(), 0, KEY_READ, &mut usb_key) }
            != ERROR_SUCCESS
        {
            return found;
        }
        let mut devs = reg_subkeys(usb_key);
        // Prefer exact VID_EEEF&PID_268A first
        devs.sort_by_key(|d| !d.to_ascii_uppercase().starts_with("VID_EEEF&PID_268A"));
        for dev in devs {
            if !dev.to_ascii_uppercase().starts_with("VID_EEEF&") {
                continue;
            }
            let dev_w = to_wide(&dev);
            let mut dev_key: Hkey = std::ptr::null_mut();
            if unsafe { RegOpenKeyExW(usb_key, dev_w.as_ptr(), 0, KEY_READ, &mut dev_key) }
                != ERROR_SUCCESS
            {
                continue;
            }
            for inst in reg_subkeys(dev_key) {
                let mut matched_port: Option<String> = None;
                let param_path = to_wide(&format!("{inst}\\Device Parameters"));
                let mut p_key: Hkey = std::ptr::null_mut();
                if unsafe { RegOpenKeyExW(dev_key, param_path.as_ptr(), 0, KEY_READ, &mut p_key) }
                    == ERROR_SUCCESS
                {
                    if let Some(pname) = query_reg_string(p_key, "PortName") {
                        let up = pname.trim().to_ascii_uppercase();
                        if is_valid_com_port_name(&up) {
                            matched_port = Some(up);
                        }
                    }
                    unsafe { RegCloseKey(p_key) };
                }
                if matched_port.is_none() {
                    let inst_w = to_wide(&inst);
                    let mut i_key: Hkey = std::ptr::null_mut();
                    if unsafe { RegOpenKeyExW(dev_key, inst_w.as_ptr(), 0, KEY_READ, &mut i_key) }
                        == ERROR_SUCCESS
                    {
                        if let Some(friendly) = query_reg_string(i_key, "FriendlyName") {
                            matched_port = extract_com_port_from_text(&friendly);
                        }
                        unsafe { RegCloseKey(i_key) };
                    }
                }
                if let Some(pname) = matched_port {
                    if live_ports.contains(&pname) && !found.contains(&pname) {
                        found.push(pname);
                    }
                }
            }
            unsafe { RegCloseKey(dev_key) };
        }
        unsafe { RegCloseKey(usb_key) };
        found
    }

    struct SerialPort {
        handle: Handle,
        dtr: bool,
        pending: Vec<u8>,
    }

    impl SerialPort {
        fn open(port_name: &str, baud: u32, dtr: bool) -> Result<Self, String> {
            let path = to_wide(&format!("\\\\.\\{}", port_name.trim()));
            let handle = unsafe {
                CreateFileW(
                    path.as_ptr(),
                    GENERIC_READ | GENERIC_WRITE,
                    0,
                    std::ptr::null_mut(),
                    OPEN_EXISTING,
                    0,
                    std::ptr::null_mut(),
                )
            };
            if handle == INVALID_HANDLE_VALUE || handle.is_null() {
                return Err(format!(
                    "Could not open serial port {port_name}. Close any other app using this COM port."
                ));
            }
            let mut sp = Self {
                handle,
                dtr,
                pending: Vec::with_capacity(512),
            };
            sp.set_baud(baud)?;
            let timeouts = CommTimeouts {
                read_interval_timeout: 50,
                read_total_timeout_multiplier: 0,
                read_total_timeout_constant: 100,
                write_total_timeout_multiplier: 0,
                write_total_timeout_constant: 5000,
            };
            unsafe {
                SetCommTimeouts(sp.handle, &timeouts);
                PurgeComm(sp.handle, PURGE_RXCLEAR | PURGE_TXCLEAR);
            }
            Ok(sp)
        }

        fn set_baud(&mut self, baud: u32) -> Result<(), String> {
            let mut dcb = unsafe { std::mem::zeroed::<Dcb>() };
            dcb.dcb_length = std::mem::size_of::<Dcb>() as u32;
            if unsafe { GetCommState(self.handle, &mut dcb) } == 0 {
                return Err("GetCommState failed".into());
            }
            dcb.baud_rate = baud;
            dcb.byte_size = 8;
            dcb.parity = 0; // NOPARITY
            dcb.stop_bits = 0; // ONESTOPBIT
            // fBinary (bit 0) = 1, fDtrControl (bits 4..5) = DTR_CONTROL_ENABLE (1) if dtr else 0
            dcb.flags = 0x0001 | if self.dtr { 1 << 4 } else { 0 };
            if unsafe { SetCommState(self.handle, &dcb) } == 0 {
                return Err(format!("SetCommState({baud} baud) failed"));
            }
            Ok(())
        }

        fn write_all(&mut self, data: &[u8]) -> Result<(), String> {
            let mut offset = 0usize;
            while offset < data.len() {
                let mut written = 0u32;
                let ok = unsafe {
                    WriteFile(
                        self.handle,
                        data[offset..].as_ptr(),
                        (data.len() - offset) as u32,
                        &mut written,
                        std::ptr::null_mut(),
                    )
                };
                if ok == 0 || written == 0 {
                    return Err("Serial port write failed".into());
                }
                offset += written as usize;
            }
            Ok(())
        }

        fn exchange(&mut self, request: &[u8], timeout: Duration) -> Result<[u8; 63], String> {
            self.write_all(request)?;
            let expected_head = if request[0] == 0x4B {
                0x4B
            } else {
                request[0].wrapping_add(0x10)
            };
            let deadline = Instant::now() + timeout;
            let mut progress_count = 0usize;
            let mut buf = [0u8; 512];

            loop {
                while self.pending.len() < 63 {
                    if Instant::now() >= deadline {
                        return Err("Screen device reply timed out".into());
                    }
                    let mut read_n = 0u32;
                    let ok = unsafe {
                        ReadFile(
                            self.handle,
                            buf.as_mut_ptr(),
                            buf.len() as u32,
                            &mut read_n,
                            std::ptr::null_mut(),
                        )
                    };
                    if ok == 0 {
                        return Err("Serial port closed during reply".into());
                    }
                    if read_n > 0 {
                        self.pending.extend_from_slice(&buf[..read_n as usize]);
                    }
                }
                let mut reply = [0u8; 63];
                reply.copy_from_slice(&self.pending[..63]);
                self.pending.drain(..63);
                if reply[0] != expected_head {
                    return Err(format!(
                        "Unexpected screen reply byte 0x{:02X} (expected 0x{:02X})",
                        reply[0], expected_head
                    ));
                }
                if request[0] == 0x6E && reply[1] == 0x30 {
                    progress_count += 1;
                    if progress_count > 1024 {
                        return Err("Too many CRC progress replies from screen chip".into());
                    }
                    continue;
                }
                return Ok(reply);
            }
        }
    }

    impl Drop for SerialPort {
        fn drop(&mut self) {
            if !self.handle.is_null() && self.handle != INVALID_HANDLE_VALUE {
                unsafe { CloseHandle(self.handle) };
            }
        }
    }

    fn open_and_negotiate(port_name: &str) -> Result<(SerialPort, u32), String> {
        let mut last_err = String::from("Screen handshake timed out");
        // Matches ScreenSerialTransport.cs: alternates 115200 / 1382400 and enables DTR on attempt 3..4
        for attempt in 1..=4 {
            let already_fast = attempt % 2 == 0;
            let dtr = attempt > 2;
            let init_baud = if already_fast { 1_382_400 } else { 115_200 };
            let mut port = match SerialPort::open(port_name, init_baud, dtr) {
                Ok(p) => p,
                Err(e) => {
                    last_err = e;
                    continue;
                }
            };
            let nonce = screen_nonce_now();
            if already_fast {
                let fast = build_screen_handshake(0x30, nonce, 0x7F, SCREEN_X20_PRO_MAGIC);
                match port.exchange(&fast, Duration::from_secs(3)) {
                    Ok(reply) => {
                        if let Some(chip) = identify_screen_chip(&fast, &reply) {
                            return Ok((port, chip));
                        }
                        last_err = "Unknown screen chip handshake signature".into();
                    }
                    Err(e) => last_err = e,
                }
            } else {
                let first = build_screen_handshake(0x30, nonce, 9, SCREEN_X20_PRO_MAGIC);
                match port.exchange(&first, Duration::from_secs(3)) {
                    Ok(reply) => {
                        if let Some(chip) = identify_screen_chip(&first, &reply) {
                            if let Err(e) = port.set_baud(1_382_400) {
                                last_err = e;
                                continue;
                            }
                            std::thread::sleep(Duration::from_millis(20));
                            unsafe { PurgeComm(port.handle, PURGE_RXCLEAR | PURGE_TXCLEAR) };
                            port.pending.clear();
                            let second = build_screen_handshake(0x30, screen_nonce_now(), 0x7F, chip);
                            match port.exchange(&second, Duration::from_secs(3)) {
                                Ok(r2) if validate_screen_handshake(&second, &r2, chip) => {
                                    return Ok((port, chip));
                                }
                                Ok(_) => last_err = "Fast-baud screen handshake validation failed".into(),
                                Err(e) => last_err = e,
                            }
                        } else {
                            last_err = "Unknown screen chip handshake signature".into();
                        }
                    }
                    Err(e) => last_err = e,
                }
            }
        }
        Err(last_err)
    }

    fn transfer_encoded_asset(
        asset: &[u8],
        metadata: &[u8],
        port_override: Option<&str>,
        summary_label: &str,
    ) -> Result<ScreenUploadReport, String> {
        let port_name = if let Some(p) = port_override.map(str::trim).filter(|s| !s.is_empty()) {
            if !is_valid_com_port_name(p) {
                return Err(format!("Invalid COM port name '{p}'"));
            }
            p.to_ascii_uppercase()
        } else {
            discover_eeef_com_ports().into_iter().next().ok_or_else(|| {
                "No X20 Pro White Flash Mode COM port found (VID_EEEF&PID_268A). Power off controller, hold M, and plug in USB until the white light turns on.".to_string()
            })?
        };

        let (mut port, chip_magic) = open_and_negotiate(&port_name)?;
        let mut last_flash_id = 0u32;
        let mut total_sent = 0usize;

        for (address, data) in [
            (SCREEN_ASSET_ADDRESS, asset),
            (SCREEN_METADATA_ADDRESS, metadata),
        ] {
            for cmd in [0x30u8, 0x32u8] {
                let req = build_screen_handshake(cmd, screen_nonce_now(), 0x7F, chip_magic);
                let rep = port.exchange(&req, Duration::from_secs(5))?;
                if !validate_screen_handshake(&req, &rep, chip_magic) {
                    return Err(format!("Screen handshake 0x{cmd:02X} validation failed"));
                }
            }

            let flash_rep = port.exchange(&build_screen_flash_query(), Duration::from_secs(5))?;
            if flash_rep[0] != 0x7D {
                return Err("Invalid NOR flash identity reply".into());
            }
            let flash_id = u32::from_le_bytes([flash_rep[1], flash_rep[2], flash_rep[3], flash_rep[4]]);
            if !is_supported_screen_flash(flash_id) {
                return Err(format!("Unsupported NOR flash chip 0x{flash_id:06X}"));
            }
            last_flash_id = flash_id;

            let mut offset = 0usize;
            while offset < data.len() {
                let n = (data.len() - offset).min(2048);
                let mode = if (offset % 4096) == 0 { 0 } else { 1 };
                let pkt = build_screen_data_packet(
                    address + offset as u32,
                    &data[offset..offset + n],
                    mode,
                )?;
                let ack = port.exchange(&pkt, Duration::from_secs(5))?;
                if ack[0] != 0x7C || ack[1] > 1 {
                    return Err(format!(
                        "Screen chunk rejected at 0x{:06X} (status=0x{:02X})",
                        address + offset as u32,
                        ack[1]
                    ));
                }
                offset += n;
                total_sent += n;
            }

            let crc_req = build_screen_crc_query(address, data);
            let crc_timeout = Duration::from_secs(
                (((data.len() as f64) / 1_000_000.0).ceil() as u64 * 25).max(8),
            );
            let crc_rep = port.exchange(&crc_req, crc_timeout)?;
            let observed = u32::from_le_bytes([crc_rep[2], crc_rep[3], crc_rep[4], crc_rep[5]]);
            let expected = screen_crc32(data);
            if crc_rep[0] != 0x7E || (crc_rep[1] != 0x31 && crc_rep[1] != 0x32) || observed != expected {
                return Err(format!(
                    "Screen read-back CRC mismatch at 0x{address:06X} (expected 0x{expected:08X}, got 0x{observed:08X})"
                ));
            }
        }

        Ok(ScreenUploadReport {
            ok: true,
            port_name: port_name.clone(),
            chip_magic: format!("0x{chip_magic:08X}"),
            flash_id: format!("0x{last_flash_id:06X}"),
            bytes_uploaded: total_sent,
            crc_verified: true,
            message: format!(
                "Uploaded and CRC-verified {summary_label} ({total_sent} bytes) to X20 Pro on {port_name} (chip 0x{chip_magic:08X}, flash 0x{last_flash_id:06X}). Unplug USB to reboot screen."
            ),
        })
    }

    pub fn upload_still_rgba(
        rgba: &[u8],
        port_override: Option<&str>,
    ) -> Result<ScreenUploadReport, String> {
        let asset = encode_still_screen_asset(rgba, SCREEN_WIDTH as usize, SCREEN_HEIGHT as usize)?;
        let metadata = encode_screen_metadata(&asset, false, 100)?;
        transfer_encoded_asset(&asset, &metadata, port_override, "still frame")
    }

    pub fn upload_animation_rgba(
        frames: &[Vec<u8>],
        delay_ms: u32,
        port_override: Option<&str>,
    ) -> Result<ScreenUploadReport, String> {
        if frames.len() == 1 {
            return upload_still_rgba(&frames[0], port_override);
        }
        let (asset, used, eff_delay) = encode_animation_screen_asset_fitting(
            frames,
            delay_ms,
            SCREEN_WIDTH as usize,
            SCREEN_HEIGHT as usize,
        )?;
        let metadata = encode_screen_metadata(&asset, true, eff_delay)?;
        transfer_encoded_asset(
            &asset,
            &metadata,
            port_override,
            &format!("{used}-frame animation @ {eff_delay}ms"),
        )
    }
}

pub fn probe_screen_com_ports_live() -> ScreenComProbeResult {
    #[cfg(target_os = "windows")]
    {
        let ports = win_com::discover_eeef_com_ports();
        let ready = !ports.is_empty();
        let hint = if ready {
            format!(
                "X20 Pro White Flash Mode ready on {} (VID_EEEF&PID_268A).",
                ports.join(", ")
            )
        } else {
            "Power off X20 Pro, hold M, and plug USB until white light turns on (VID_EEEF&PID_268A).".into()
        };
        ScreenComProbeResult {
            detected_ports: ports,
            white_flash_ready: ready,
            hint,
        }
    }
    #[cfg(target_os = "linux")]
    {
        let mut ports = Vec::new();
        if let Ok(entries) = std::fs::read_dir("/sys/class/tty") {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if !name.starts_with("ttyACM") && !name.starts_with("ttyUSB") {
                    continue;
                }
                let uevent = std::fs::read_to_string(entry.path().join("device/uevent"))
                    .unwrap_or_default()
                    .to_ascii_lowercase();
                let parent_vid = std::fs::read_to_string(entry.path().join("device/../idVendor"))
                    .unwrap_or_default()
                    .trim()
                    .to_ascii_lowercase();
                let parent_pid = std::fs::read_to_string(entry.path().join("device/../idProduct"))
                    .unwrap_or_default()
                    .trim()
                    .to_ascii_lowercase();
                if (parent_vid == "eeef" && parent_pid == "268a")
                    || (uevent.contains("eeef") && uevent.contains("268a"))
                {
                    ports.push(format!("/dev/{name}"));
                }
            }
        }
        ports.sort();
        let ready = !ports.is_empty();
        let hint = if ready {
            format!(
                "X20 Pro White Flash Mode ready on {} (VID_EEEF&PID_268A).",
                ports.join(", ")
            )
        } else {
            "Power off X20 Pro, hold M, and plug USB until white light turns on (VID_EEEF&PID_268A). Ensure udev rules are installed.".into()
        };
        ScreenComProbeResult {
            detected_ports: ports,
            white_flash_ready: ready,
            hint,
        }
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        ScreenComProbeResult {
            detected_ports: Vec::new(),
            white_flash_ready: false,
            hint: "White Flash Mode serial upload requires Windows or Linux.".into(),
        }
    }
}

pub fn upload_still_to_x20_pro_screen(
    rgba: &[u8],
    port_override: Option<&str>,
) -> Result<ScreenUploadReport, String> {
    #[cfg(target_os = "windows")]
    {
        win_com::upload_still_rgba(rgba, port_override)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (rgba, port_override);
        Err("Screen COM upload is only supported on Windows.".into())
    }
}

pub fn upload_animation_to_x20_pro_screen(
    frames: &[Vec<u8>],
    delay_ms: u32,
    port_override: Option<&str>,
) -> Result<ScreenUploadReport, String> {
    #[cfg(target_os = "windows")]
    {
        win_com::upload_animation_rgba(frames, delay_ms, port_override)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (frames, delay_ms, port_override);
        Err("Screen COM upload is only supported on Windows.".into())
    }
}
