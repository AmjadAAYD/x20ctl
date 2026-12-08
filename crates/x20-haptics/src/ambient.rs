use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct AmbientRgbSample {
    pub left_r: u8,
    pub left_g: u8,
    pub left_b: u8,
    pub right_r: u8,
    pub right_g: u8,
    pub right_b: u8,
    pub hex_left: [u8; 3],
    pub hex_right: [u8; 3],
    pub live_capture: bool,
}

/// Samples dominant left and right monitor edge colors for Ambient Screen Sync.
#[cfg(target_os = "windows")]
pub fn sample_screen_ambient_rgb() -> AmbientRgbSample {
    #[link(name = "user32")]
    extern "system" {
        fn GetDC(hwnd: *mut core::ffi::c_void) -> *mut core::ffi::c_void;
        fn ReleaseDC(hwnd: *mut core::ffi::c_void, hdc: *mut core::ffi::c_void) -> i32;
        fn GetSystemMetrics(index: i32) -> i32;
    }
    #[link(name = "gdi32")]
    extern "system" {
        fn GetPixel(hdc: *mut core::ffi::c_void, x: i32, y: i32) -> u32;
    }

    unsafe {
        let w = GetSystemMetrics(0).max(64);
        let h = GetSystemMetrics(1).max(64);
        let hdc = GetDC(core::ptr::null_mut());
        if hdc.is_null() {
            return fallback_sample();
        }

        let mut lr: u32 = 0;
        let mut lg: u32 = 0;
        let mut lb: u32 = 0;
        let mut rr: u32 = 0;
        let mut rg: u32 = 0;
        let mut rb: u32 = 0;
        let mut lcnt: u32 = 0;
        let mut rcnt: u32 = 0;

        for row in 1..=4 {
            let y = (h * row) / 5;
            for col in 1..=2 {
                let lx = (w * col) / 10;
                let rx = w - lx;
                let lc = GetPixel(hdc, lx, y);
                if lc != 0xFFFF_FFFF {
                    lr += lc & 0xFF;
                    lg += (lc >> 8) & 0xFF;
                    lb += (lc >> 16) & 0xFF;
                    lcnt += 1;
                }
                let rc = GetPixel(hdc, rx, y);
                if rc != 0xFFFF_FFFF {
                    rr += rc & 0xFF;
                    rg += (rc >> 8) & 0xFF;
                    rb += (rc >> 16) & 0xFF;
                    rcnt += 1;
                }
            }
        }
        ReleaseDC(core::ptr::null_mut(), hdc);

        if lcnt == 0 || rcnt == 0 {
            return fallback_sample();
        }
        let left = [(lr / lcnt) as u8, (lg / lcnt) as u8, (lb / lcnt) as u8];
        let right = [(rr / rcnt) as u8, (rg / rcnt) as u8, (rb / rcnt) as u8];
        AmbientRgbSample {
            left_r: left[0],
            left_g: left[1],
            left_b: left[2],
            right_r: right[0],
            right_g: right[1],
            right_b: right[2],
            hex_left: left,
            hex_right: right,
            live_capture: true,
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub fn sample_screen_ambient_rgb() -> AmbientRgbSample {
    fallback_sample()
}

fn fallback_sample() -> AmbientRgbSample {
    AmbientRgbSample {
        left_r: 61,
        left_g: 139,
        left_b: 255,
        right_r: 56,
        right_g: 189,
        right_b: 248,
        hex_left: [61, 139, 255],
        hex_right: [56, 189, 248],
        live_capture: false,
    }
}
