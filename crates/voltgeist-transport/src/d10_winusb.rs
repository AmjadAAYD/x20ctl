// SPDX-License-Identifier: GPL-3.0-or-later
// Native Windows WinUSB Direct USB / 2.4 GHz transport for EasySMX D10.
// Protocol credit: Murphy605 / PadLab (https://github.com/Murphy605/PadLab, GPL-3.0)
// and contributor diniskss (PadLab Issue #1 unified C0/5C special-button parsing).

use serde::{Deserialize, Serialize};
use voltgeist_protocol::{
    build_d10_rumble_packet, parse_d10_wired_motion_report, parse_d10_wireless_motion_report,
    parse_d10_wireless_special_report, D10ImuRawSample, D10LinkKind, D10SpecialButtons,
    D10_EP83_REPORT_LEN, D10_RF_MOTION_REQ, D10_RF_SPECIAL_REQ, D10_WIRED_INPUT_EP,
    D10_WIRED_MOTION_EP, D10_WIRED_RUMBLE_EP, D10_WIRELESS_MOTION_LEN, D10_WIRELESS_SPECIAL_LEN,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct D10WinUsbProbeReport {
    pub has_winusb_device: bool,
    pub link_kind: D10LinkKind,
    pub instance_id: Option<String>,
    pub sample_imu: Option<D10ImuRawSample>,
    pub special_buttons: Option<D10SpecialButtons>,
    pub summary: String,
    pub credit_author: String,
    pub credit_repo_url: String,
}

#[cfg(target_os = "windows")]
mod win_d10 {
    use super::*;
    use core::ffi::c_void;
    use std::mem::size_of;
    use std::ptr::{null, null_mut};

    const GENERIC_READ: u32 = 0x8000_0000;
    const GENERIC_WRITE: u32 = 0x4000_0000;
    const FILE_SHARE_READ: u32 = 1;
    const FILE_SHARE_WRITE: u32 = 2;
    const FILE_SHARE_DELETE: u32 = 4;
    const OPEN_EXISTING: u32 = 3;
    const FILE_ATTRIBUTE_NORMAL: u32 = 0x80;
    const DIGCF_PRESENT: u32 = 0x02;
    const DIGCF_DEVICEINTERFACE: u32 = 0x10;
    const INVALID_HANDLE_VALUE: isize = -1;
    const INVALID_FILE_HANDLE: *mut c_void = -1isize as *mut c_void;
    const PIPE_TRANSFER_TIMEOUT: u32 = 3;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    // {B4A83950-1347-42CE-847E-5543B3718BC8}
    const D10_WINUSB_GUID: Guid = Guid {
        data1: 0xB4A8_3950,
        data2: 0x1347,
        data3: 0x42CE,
        data4: [0x84, 0x7E, 0x55, 0x43, 0xB3, 0x71, 0x8B, 0xC8],
    };

    #[repr(C)]
    struct SpDevinfoData {
        cb_size: u32,
        class_guid: Guid,
        dev_inst: u32,
        reserved: usize,
    }

    #[repr(C)]
    struct SpDeviceInterfaceData {
        cb_size: u32,
        interface_class_guid: Guid,
        flags: u32,
        reserved: usize,
    }

    #[repr(C, packed)]
    #[derive(Clone, Copy, Default)]
    struct UsbInterfaceDescriptor {
        b_length: u8,
        b_descriptor_type: u8,
        b_interface_number: u8,
        b_alternate_setting: u8,
        b_num_endpoints: u8,
        b_interface_class: u8,
        b_interface_subclass: u8,
        b_interface_protocol: u8,
        i_interface: u8,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct WinUsbPipeInfo {
        pipe_type: i32,
        pipe_id: u8,
        maximum_packet_size: u16,
        interval: u8,
    }

    #[repr(C, packed)]
    #[derive(Clone, Copy)]
    struct WinUsbSetupPacket {
        request_type: u8,
        request: u8,
        value: u16,
        index: u16,
        length: u16,
    }

    type FnWinUsbInit = unsafe extern "system" fn(*mut c_void, *mut *mut c_void) -> i32;
    type FnWinUsbFree = unsafe extern "system" fn(*mut c_void) -> i32;
    type FnWinUsbAssoc = unsafe extern "system" fn(*mut c_void, u8, *mut *mut c_void) -> i32;
    type FnWinUsbQueryIf =
        unsafe extern "system" fn(*mut c_void, u8, *mut UsbInterfaceDescriptor) -> i32;
    type FnWinUsbQueryPipe =
        unsafe extern "system" fn(*mut c_void, u8, u8, *mut WinUsbPipeInfo) -> i32;
    type FnWinUsbSetPolicy =
        unsafe extern "system" fn(*mut c_void, u8, u32, u32, *const c_void) -> i32;
    type FnWinUsbReadPipe =
        unsafe extern "system" fn(*mut c_void, u8, *mut u8, u32, *mut u32, *mut c_void) -> i32;
    type FnWinUsbWritePipe =
        unsafe extern "system" fn(*mut c_void, u8, *const u8, u32, *mut u32, *mut c_void) -> i32;
    type FnWinUsbCtrl = unsafe extern "system" fn(
        *mut c_void,
        WinUsbSetupPacket,
        *mut u8,
        u32,
        *mut u32,
        *mut c_void,
    ) -> i32;

    struct WinUsbApi {
        init: FnWinUsbInit,
        free: FnWinUsbFree,
        assoc: FnWinUsbAssoc,
        query_if: FnWinUsbQueryIf,
        query_pipe: FnWinUsbQueryPipe,
        set_policy: FnWinUsbSetPolicy,
        read_pipe: FnWinUsbReadPipe,
        write_pipe: FnWinUsbWritePipe,
        ctrl: FnWinUsbCtrl,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LoadLibraryA(name: *const u8) -> *mut c_void;
        fn GetProcAddress(hmod: *mut c_void, name: *const u8) -> *mut c_void;
        fn CreateFileW(
            name: *const u16,
            access: u32,
            share: u32,
            sa: *mut c_void,
            disp: u32,
            attr: u32,
            template: *mut c_void,
        ) -> *mut c_void;
        fn CloseHandle(h: *mut c_void) -> i32;
    }

    #[link(name = "setupapi")]
    extern "system" {
        fn SetupDiGetClassDevsW(
            class_guid: *const Guid,
            enumerator: *const u16,
            hwnd_parent: isize,
            flags: u32,
        ) -> isize;
        fn SetupDiEnumDeviceInterfaces(
            dev_info_set: isize,
            dev_info_data: *const SpDevinfoData,
            interface_class_guid: *const Guid,
            member_index: u32,
            device_interface_data: *mut SpDeviceInterfaceData,
        ) -> i32;
        fn SetupDiGetDeviceInterfaceDetailW(
            dev_info_set: isize,
            device_interface_data: *const SpDeviceInterfaceData,
            detail_data: *mut u8,
            detail_size: u32,
            required_size: *mut u32,
            dev_info_data: *mut SpDevinfoData,
        ) -> i32;
        fn SetupDiGetDeviceInstanceIdW(
            dev_info_set: isize,
            dev_info_data: *const SpDevinfoData,
            buf: *mut u16,
            buf_chars: u32,
            required_chars: *mut u32,
        ) -> i32;
        fn SetupDiDestroyDeviceInfoList(dev_info_set: isize) -> i32;
    }

    fn load_winusb_api() -> Option<WinUsbApi> {
        unsafe {
            let hmod = LoadLibraryA(b"winusb.dll\0".as_ptr());
            if hmod.is_null() {
                return None;
            }
            macro_rules! sym {
                ($name:literal, $ty:ty) => {{
                    let p = GetProcAddress(hmod, concat!($name, "\0").as_ptr());
                    if p.is_null() {
                        return None;
                    }
                    core::mem::transmute::<*mut c_void, $ty>(p)
                }};
            }
            Some(WinUsbApi {
                init: sym!("WinUsb_Initialize", FnWinUsbInit),
                free: sym!("WinUsb_Free", FnWinUsbFree),
                assoc: sym!("WinUsb_GetAssociatedInterface", FnWinUsbAssoc),
                query_if: sym!("WinUsb_QueryInterfaceSettings", FnWinUsbQueryIf),
                query_pipe: sym!("WinUsb_QueryPipe", FnWinUsbQueryPipe),
                set_policy: sym!("WinUsb_SetPipePolicy", FnWinUsbSetPolicy),
                read_pipe: sym!("WinUsb_ReadPipe", FnWinUsbReadPipe),
                write_pipe: sym!("WinUsb_WritePipe", FnWinUsbWritePipe),
                ctrl: sym!("WinUsb_ControlTransfer", FnWinUsbCtrl),
            })
        }
    }

    fn enumerate_d10_winusb_paths() -> Vec<(String, String)> {
        let mut out = Vec::new();
        unsafe {
            let set = SetupDiGetClassDevsW(
                &D10_WINUSB_GUID,
                null(),
                0,
                DIGCF_PRESENT | DIGCF_DEVICEINTERFACE,
            );
            if set == INVALID_HANDLE_VALUE {
                return out;
            }
            let mut idx = 0u32;
            loop {
                let mut if_data = SpDeviceInterfaceData {
                    cb_size: size_of::<SpDeviceInterfaceData>() as u32,
                    interface_class_guid: D10_WINUSB_GUID,
                    flags: 0,
                    reserved: 0,
                };
                if SetupDiEnumDeviceInterfaces(set, null(), &D10_WINUSB_GUID, idx, &mut if_data) == 0
                {
                    break;
                }
                idx += 1;

                let mut dev_info = SpDevinfoData {
                    cb_size: size_of::<SpDevinfoData>() as u32,
                    class_guid: D10_WINUSB_GUID,
                    dev_inst: 0,
                    reserved: 0,
                };
                let mut needed = 0u32;
                SetupDiGetDeviceInterfaceDetailW(
                    set,
                    &if_data,
                    null_mut(),
                    0,
                    &mut needed,
                    &mut dev_info,
                );
                if needed < 8 {
                    continue;
                }
                let mut buf = vec![0u8; needed as usize];
                let cb_detail: u32 = if size_of::<usize>() == 8 { 8 } else { 6 };
                buf[..4].copy_from_slice(&cb_detail.to_le_bytes());

                if SetupDiGetDeviceInterfaceDetailW(
                    set,
                    &if_data,
                    buf.as_mut_ptr(),
                    needed,
                    null_mut(),
                    &mut dev_info,
                ) == 0
                {
                    continue;
                }
                let u16_slice: Vec<u16> = buf[4..]
                    .chunks_exact(2)
                    .map(|c| u16::from_le_bytes([c[0], c[1]]))
                    .take_while(|&w| w != 0)
                    .collect();
                let path = String::from_utf16_lossy(&u16_slice);

                let mut id_buf = vec![0u16; 512];
                let mut id_req = 0u32;
                let instance_id = if SetupDiGetDeviceInstanceIdW(
                    set,
                    &dev_info,
                    id_buf.as_mut_ptr(),
                    id_buf.len() as u32,
                    &mut id_req,
                ) != 0
                {
                    let end = id_buf.iter().position(|&c| c == 0).unwrap_or(id_buf.len());
                    String::from_utf16_lossy(&id_buf[..end])
                } else {
                    String::new()
                };

                let path_lo = path.to_ascii_lowercase();
                let id_up = instance_id.to_ascii_uppercase();
                let is_d10 = path_lo.contains("vid_045e&pid_028e")
                    || id_up.starts_with("USB\\VID_045E&PID_028E\\")
                    || path_lo.contains("vid_2345&pid_e062")
                    || id_up.starts_with("USB\\VID_2345&PID_E062\\");
                if is_d10 {
                    out.push((path, instance_id));
                }
            }
            SetupDiDestroyDeviceInfoList(set);
        }
        out
    }

    struct OpenD10 {
        api: WinUsbApi,
        fh: *mut c_void,
        all_ifaces: Vec<*mut c_void>,
        default_if: *mut c_void,
        ep02_if: *mut c_void,
        ep83_if: *mut c_void,
        link_kind: D10LinkKind,
    }

    impl Drop for OpenD10 {
        fn drop(&mut self) {
            unsafe {
                for &h in self.all_ifaces.iter().rev() {
                    (self.api.free)(h);
                }
                CloseHandle(self.fh);
            }
        }
    }

    fn open_d10_path(path: &str) -> Option<OpenD10> {
        let api = load_winusb_api()?;
        let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let fh = CreateFileW(
                wide.as_ptr(),
                GENERIC_READ | GENERIC_WRITE,
                FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                null_mut(),
                OPEN_EXISTING,
                FILE_ATTRIBUTE_NORMAL,
                null_mut(),
            );
            if fh == INVALID_FILE_HANDLE {
                return None;
            }
            let mut def_if: *mut c_void = null_mut();
            if (api.init)(fh, &mut def_if) == 0 || def_if.is_null() {
                CloseHandle(fh);
                return None;
            }
            let mut all_ifaces = vec![def_if];
            for assoc_idx in 0..16u8 {
                let mut assoc: *mut c_void = null_mut();
                if (api.assoc)(def_if, assoc_idx, &mut assoc) != 0 && !assoc.is_null() {
                    all_ifaces.push(assoc);
                } else {
                    break;
                }
            }

            let mut ep81_if: *mut c_void = null_mut();
            let mut ep02_if: *mut c_void = null_mut();
            let mut ep83_if: *mut c_void = null_mut();
            let timeout_ms: u32 = 350;

            for &iface in &all_ifaces {
                let mut desc = UsbInterfaceDescriptor::default();
                if (api.query_if)(iface, 0, &mut desc) == 0 {
                    continue;
                }
                for p in 0..desc.b_num_endpoints {
                    let mut pipe = WinUsbPipeInfo::default();
                    if (api.query_pipe)(iface, 0, p, &mut pipe) == 0 {
                        continue;
                    }
                    let _ = (api.set_policy)(
                        iface,
                        pipe.pipe_id,
                        PIPE_TRANSFER_TIMEOUT,
                        size_of::<u32>() as u32,
                        (&timeout_ms as *const u32).cast(),
                    );
                    if desc.b_interface_number == 0 && pipe.pipe_id == D10_WIRED_INPUT_EP {
                        ep81_if = iface;
                    }
                    if desc.b_interface_number == 0 && pipe.pipe_id == D10_WIRED_RUMBLE_EP {
                        ep02_if = iface;
                    }
                    if desc.b_interface_number == 2 && pipe.pipe_id == D10_WIRED_MOTION_EP {
                        ep83_if = iface;
                    }
                }
            }

            if ep81_if.is_null() || ep02_if.is_null() {
                for &h in all_ifaces.iter().rev() {
                    (api.free)(h);
                }
                CloseHandle(fh);
                return None;
            }

            let link_kind = if !ep83_if.is_null() {
                D10LinkKind::WiredUsb
            } else {
                D10LinkKind::WirelessReceiver
            };

            Some(OpenD10 {
                api,
                fh,
                all_ifaces,
                default_if: def_if,
                ep02_if,
                ep83_if,
                link_kind,
            })
        }
    }

    impl OpenD10 {
        fn read_vendor(&self, req: u8, len: usize) -> Option<Vec<u8>> {
            let pkt = WinUsbSetupPacket {
                request_type: 0xC0,
                request: req,
                value: 0,
                index: 0,
                length: len as u16,
            };
            let mut buf = vec![0u8; len];
            let mut xfer = 0u32;
            let ok = unsafe {
                (self.api.ctrl)(
                    self.default_if,
                    pkt,
                    buf.as_mut_ptr(),
                    len as u32,
                    &mut xfer,
                    null_mut(),
                )
            };
            if ok != 0 && xfer as usize == len {
                Some(buf)
            } else {
                None
            }
        }

        fn write_rumble(&self, left: u8, right: u8) -> bool {
            let pkt = build_d10_rumble_packet(left, right);
            let mut xfer = 0u32;
            unsafe {
                (self.api.write_pipe)(
                    self.ep02_if,
                    D10_WIRED_RUMBLE_EP,
                    pkt.as_ptr(),
                    pkt.len() as u32,
                    &mut xfer,
                    null_mut(),
                ) != 0
            }
        }
    }

    pub fn probe() -> D10WinUsbProbeReport {
        let candidates = enumerate_d10_winusb_paths();
        if candidates.is_empty() {
            return D10WinUsbProbeReport {
                has_winusb_device: false,
                link_kind: D10LinkKind::Disconnected,
                instance_id: None,
                sample_imu: None,
                special_buttons: None,
                summary: "No Direct USB (WinUSB) EasySMX D10 interface active. Standard XInput works normally; install WinUSB (PadLab guide) for 6-axis IMU & M1/M2.".into(),
                credit_author: "Murphy605 (PadLab) & diniskss".into(),
                credit_repo_url: "https://github.com/Murphy605/PadLab".into(),
            };
        }

        for (path, inst_id) in &candidates {
            let Some(dev) = open_d10_path(path) else {
                continue;
            };
            if dev.link_kind == D10LinkKind::WiredUsb {
                let mut buf = vec![0u8; D10_EP83_REPORT_LEN];
                let mut xfer = 0u32;
                let ok = unsafe {
                    (dev.api.read_pipe)(
                        dev.ep83_if,
                        D10_WIRED_MOTION_EP,
                        buf.as_mut_ptr(),
                        buf.len() as u32,
                        &mut xfer,
                        null_mut(),
                    )
                };
                let parsed = (ok != 0 && xfer as usize == D10_EP83_REPORT_LEN)
                    .then(|| parse_d10_wired_motion_report(&buf))
                    .flatten();
                return D10WinUsbProbeReport {
                    has_winusb_device: true,
                    link_kind: D10LinkKind::WiredUsb,
                    instance_id: Some(inst_id.clone()),
                    sample_imu: parsed.map(|(imu, _)| imu),
                    special_buttons: parsed.map(|(_, sp)| sp),
                    summary: format!(
                        "EasySMX D10 Direct USB active (Wired EP0x83 500 Hz IMU + M1/M2 · {inst_id})"
                    ),
                    credit_author: "Murphy605 (PadLab) & diniskss".into(),
                    credit_repo_url: "https://github.com/Murphy605/PadLab".into(),
                };
            } else {
                let mot = dev
                    .read_vendor(D10_RF_MOTION_REQ, D10_WIRELESS_MOTION_LEN)
                    .and_then(|b| parse_d10_wireless_motion_report(&b));
                let sp = dev
                    .read_vendor(D10_RF_SPECIAL_REQ, D10_WIRELESS_SPECIAL_LEN)
                    .and_then(|b| parse_d10_wireless_special_report(&b))
                    .map(|(s, _)| s);
                if mot.is_some() || sp.is_some() {
                    return D10WinUsbProbeReport {
                        has_winusb_device: true,
                        link_kind: D10LinkKind::WirelessReceiver,
                        instance_id: Some(inst_id.clone()),
                        sample_imu: mot,
                        special_buttons: sp,
                        summary: format!(
                            "EasySMX D10 2.4 GHz WinUSB receiver active (C0/5A 198 Hz IMU + C0/5C 132 Hz M1/M2 · {inst_id})"
                        ),
                        credit_author: "Murphy605 (PadLab) & diniskss".into(),
                        credit_repo_url: "https://github.com/Murphy605/PadLab".into(),
                    };
                }
            }
        }

        D10WinUsbProbeReport {
            has_winusb_device: false,
            link_kind: D10LinkKind::Disconnected,
            instance_id: candidates.first().map(|(_, id)| id.clone()),
            sample_imu: None,
            special_buttons: None,
            summary: "D10 USB interface found, but WinUSB EP0x83 / C0/5A+5C motion handshake did not respond.".into(),
            credit_author: "Murphy605 (PadLab) & diniskss".into(),
            credit_repo_url: "https://github.com/Murphy605/PadLab".into(),
        }
    }

    pub fn pulse_rumble(left_pct: u8, right_pct: u8, duration_ms: u16) -> Result<String, String> {
        let left = ((u16::from(left_pct.min(100)) * 255) / 100) as u8;
        let right = ((u16::from(right_pct.min(100)) * 255) / 100) as u8;
        for (path, _) in enumerate_d10_winusb_paths() {
            if let Some(dev) = open_d10_path(&path) {
                if dev.write_rumble(left, right) {
                    std::thread::sleep(std::time::Duration::from_millis(u64::from(
                        duration_ms.clamp(60, 1200),
                    )));
                    let _ = dev.write_rumble(0, 0);
                    return Ok(format!(
                        "Dispatched D10 WinUSB EP02 rumble pulse (L {left_pct}% / R {right_pct}%)"
                    ));
                }
            }
        }
        Err("No WinUSB EasySMX D10 device active".into())
    }
}

#[cfg(not(target_os = "windows"))]
mod win_d10 {
    use super::*;

    pub fn probe() -> D10WinUsbProbeReport {
        D10WinUsbProbeReport {
            has_winusb_device: false,
            link_kind: D10LinkKind::Disconnected,
            instance_id: None,
            sample_imu: None,
            special_buttons: None,
            summary: "D10 WinUSB direct transport requires Windows host".into(),
            credit_author: "Murphy605 (PadLab) & diniskss".into(),
            credit_repo_url: "https://github.com/Murphy605/PadLab".into(),
        }
    }

    pub fn pulse_rumble(_left_pct: u8, _right_pct: u8, _duration_ms: u16) -> Result<String, String> {
        Err("D10 WinUSB requires Windows host".into())
    }
}

pub fn probe_d10_winusb() -> D10WinUsbProbeReport {
    win_d10::probe()
}

pub fn pulse_d10_winusb_rumble(
    left_pct: u8,
    right_pct: u8,
    duration_ms: u16,
) -> Result<String, String> {
    win_d10::pulse_rumble(left_pct, right_pct, duration_ms)
}
