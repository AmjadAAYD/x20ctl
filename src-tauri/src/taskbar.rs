//! Native Windows `ITaskbarList3` progress/status overlay & work-area helper.
//! Displays subtle battery charging progress or red low-battery state directly on
//! the Windows taskbar icon without spamming Windows toast notifications.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TaskbarBatteryVisual {
    None,
    Normal(u64),
    WarningAmber(u64),
    CriticalRed(u64),
}

pub fn classify_taskbar_battery(
    connected: bool,
    battery_pct: Option<u8>,
    charging: bool,
) -> TaskbarBatteryVisual {
    if !connected {
        return TaskbarBatteryVisual::None;
    }
    let Some(pct) = battery_pct else {
        return TaskbarBatteryVisual::None;
    };
    let clamped = u64::from(pct.min(100));
    if charging {
        TaskbarBatteryVisual::Normal(clamped.max(8))
    } else if clamped <= 20 {
        TaskbarBatteryVisual::CriticalRed(clamped.max(12))
    } else if clamped <= 35 {
        TaskbarBatteryVisual::WarningAmber(clamped)
    } else {
        TaskbarBatteryVisual::Normal(clamped)
    }
}

#[cfg(target_os = "windows")]
pub fn apply_taskbar_progress(
    hwnd_raw: isize,
    connected: bool,
    battery_pct: Option<u8>,
    charging: bool,
) {
    use std::ffi::c_void;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        ITaskbarList3, TaskbarList, TBPF_ERROR, TBPF_NOPROGRESS, TBPF_NORMAL, TBPF_PAUSED,
    };

    if hwnd_raw == 0 {
        return;
    }
    let visual = classify_taskbar_battery(connected, battery_pct, charging);
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let Ok(taskbar): Result<ITaskbarList3, _> =
            CoCreateInstance(&TaskbarList, None, CLSCTX_INPROC_SERVER)
        else {
            return;
        };
        let _ = taskbar.HrInit();
        let hwnd = HWND(hwnd_raw as *mut c_void);
        match visual {
            TaskbarBatteryVisual::None => {
                let _ = taskbar.SetProgressState(hwnd, TBPF_NOPROGRESS);
            }
            TaskbarBatteryVisual::Normal(val) => {
                let _ = taskbar.SetProgressState(hwnd, TBPF_NORMAL);
                let _ = taskbar.SetProgressValue(hwnd, val, 100);
            }
            TaskbarBatteryVisual::WarningAmber(val) => {
                let _ = taskbar.SetProgressState(hwnd, TBPF_PAUSED);
                let _ = taskbar.SetProgressValue(hwnd, val, 100);
            }
            TaskbarBatteryVisual::CriticalRed(val) => {
                let _ = taskbar.SetProgressState(hwnd, TBPF_ERROR);
                let _ = taskbar.SetProgressValue(hwnd, val, 100);
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub fn apply_taskbar_progress(
    _hwnd_raw: isize,
    _connected: bool,
    _battery_pct: Option<u8>,
    _charging: bool,
) {
}

/// Returns `(left, top, right, bottom)` of the Windows primary monitor work area
/// (excluding the Windows taskbar) in physical pixels for Quick Tray Popover anchoring.
#[cfg(target_os = "windows")]
pub fn primary_work_area() -> Option<(i32, i32, i32, i32)> {
    use std::ffi::c_void;
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPI_GETWORKAREA, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
    };

    unsafe {
        let mut rect = RECT::default();
        if SystemParametersInfoW(
            SPI_GETWORKAREA,
            0,
            Some((&mut rect as *mut RECT).cast::<c_void>()),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
        )
        .is_ok()
        {
            return Some((rect.left, rect.top, rect.right, rect.bottom));
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
pub fn primary_work_area() -> Option<(i32, i32, i32, i32)> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_battery_states_into_taskbar_overlays() {
        assert_eq!(
            classify_taskbar_battery(false, Some(80), false),
            TaskbarBatteryVisual::None
        );
        assert_eq!(
            classify_taskbar_battery(true, None, false),
            TaskbarBatteryVisual::None
        );
        assert_eq!(
            classify_taskbar_battery(true, Some(15), false),
            TaskbarBatteryVisual::CriticalRed(15)
        );
        assert_eq!(
            classify_taskbar_battery(true, Some(5), false),
            TaskbarBatteryVisual::CriticalRed(12)
        );
        assert_eq!(
            classify_taskbar_battery(true, Some(28), false),
            TaskbarBatteryVisual::WarningAmber(28)
        );
        assert_eq!(
            classify_taskbar_battery(true, Some(82), false),
            TaskbarBatteryVisual::Normal(82)
        );
        assert_eq!(
            classify_taskbar_battery(true, Some(18), true),
            TaskbarBatteryVisual::Normal(18)
        );
    }
}
