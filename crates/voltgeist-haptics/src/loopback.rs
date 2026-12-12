use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};
use voltgeist_transport::{
    close_gamesir_rumble_stream_hid, publish_live_audio_rgb_metrics,
    set_gamesir_rumble_continuous_hid, set_xinput_rumble_continuous,
};

use crate::dsp::HapticsConfig;
use crate::neural::NeuralHapticsEngine;
use crate::wasapi::{query_active_audio_endpoint, HapticsTelemetrySnapshot};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WasapiLoopbackStatus {
    pub running: bool,
    pub wasapi_active: bool,
    pub endpoint_name: String,
    pub sample_rate_hz: u32,
    pub frames_captured: u64,
    pub last_telemetry: Option<HapticsTelemetrySnapshot>,
    pub message: String,
}

#[cfg(target_os = "windows")]
mod win_wasapi {
    use core::ffi::c_void;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct WaveFormatEx {
        w_format_tag: u16,
        n_channels: u16,
        n_samples_per_sec: u32,
        n_avg_bytes_per_sec: u32,
        n_block_align: u16,
        w_bits_per_sample: u16,
        cb_size: u16,
    }

    const CLSID_MMDEVICE_ENUMERATOR: Guid = Guid {
        data1: 0xBCDE0395,
        data2: 0xE52F,
        data3: 0x467C,
        data4: [0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E],
    };
    const IID_IMMDEVICE_ENUMERATOR: Guid = Guid {
        data1: 0xA95664D2,
        data2: 0x9614,
        data3: 0x4F35,
        data4: [0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6],
    };
    const IID_IAUDIO_CLIENT: Guid = Guid {
        data1: 0x1CB9AD4C,
        data2: 0xDBFA,
        data3: 0x4C32,
        data4: [0xB1, 0x78, 0xC2, 0xF5, 0x68, 0xA7, 0x03, 0xB2],
    };
    const IID_IAUDIO_CAPTURE_CLIENT: Guid = Guid {
        data1: 0xC8ADBD64,
        data2: 0xE71E,
        data3: 0x48A0,
        data4: [0xA4, 0xDE, 0x18, 0x5C, 0x39, 0x5C, 0xD3, 0x17],
    };

    const COINIT_MULTITHREADED: u32 = 0x0;
    const CLSCTX_ALL: u32 = 23;
    const AUDCLNT_SHAREMODE_SHARED: u32 = 0;
    const AUDCLNT_STREAMFLAGS_LOOPBACK: u32 = 0x0002_0000;
    const AUDCLNT_BUFFERFLAGS_SILENT: u32 = 0x2;

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *mut c_void, dw_co_init: u32) -> i32;
        fn CoUninitialize();
        fn CoCreateInstance(
            rclsid: *const Guid,
            p_unk_outer: *mut c_void,
            dw_cls_context: u32,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
        fn CoTaskMemFree(pv: *mut c_void);
    }

    unsafe fn vtable_fn(obj: *mut c_void, index: usize) -> *const c_void {
        let vtbl = *(obj as *const *const *const c_void);
        *vtbl.add(index)
    }

    unsafe fn com_release(obj: *mut c_void) {
        if !obj.is_null() {
            let f: extern "system" fn(*mut c_void) -> u32 =
                core::mem::transmute(vtable_fn(obj, 2));
            let _ = f(obj);
        }
    }

    pub struct LiveLoopbackSession {
        com_inited: bool,
        enumerator: *mut c_void,
        device: *mut c_void,
        audio_client: *mut c_void,
        capture_client: *mut c_void,
        pub sample_rate: u32,
        channels: usize,
        bits_per_sample: u16,
        is_float: bool,
    }

    impl LiveLoopbackSession {
        pub fn open() -> Result<Self, String> {
            unsafe {
                let hr_init = CoInitializeEx(core::ptr::null_mut(), COINIT_MULTITHREADED);
                let com_inited = hr_init >= 0;

                let mut enumerator: *mut c_void = core::ptr::null_mut();
                let hr = CoCreateInstance(
                    &CLSID_MMDEVICE_ENUMERATOR,
                    core::ptr::null_mut(),
                    CLSCTX_ALL,
                    &IID_IMMDEVICE_ENUMERATOR,
                    &mut enumerator,
                );
                if hr < 0 || enumerator.is_null() {
                    if com_inited {
                        CoUninitialize();
                    }
                    return Err(format!("IMMDeviceEnumerator creation failed (0x{hr:08x})"));
                }

                // IMMDeviceEnumerator::GetDefaultAudioEndpoint is vtable index 4
                let get_default: extern "system" fn(*mut c_void, u32, u32, *mut *mut c_void) -> i32 =
                    core::mem::transmute(vtable_fn(enumerator, 4));
                let mut device: *mut c_void = core::ptr::null_mut();
                let hr = get_default(enumerator, 0, 0, &mut device);
                if hr < 0 || device.is_null() {
                    com_release(enumerator);
                    if com_inited {
                        CoUninitialize();
                    }
                    return Err(format!("No default render endpoint (0x{hr:08x})"));
                }

                // IMMDevice::Activate is vtable index 3
                let activate: extern "system" fn(
                    *mut c_void,
                    *const Guid,
                    u32,
                    *mut c_void,
                    *mut *mut c_void,
                ) -> i32 = core::mem::transmute(vtable_fn(device, 3));
                let mut audio_client: *mut c_void = core::ptr::null_mut();
                let hr = activate(
                    device,
                    &IID_IAUDIO_CLIENT,
                    CLSCTX_ALL,
                    core::ptr::null_mut(),
                    &mut audio_client,
                );
                if hr < 0 || audio_client.is_null() {
                    com_release(device);
                    com_release(enumerator);
                    if com_inited {
                        CoUninitialize();
                    }
                    return Err(format!("IAudioClient activate failed (0x{hr:08x})"));
                }

                // IAudioClient::GetMixFormat is vtable index 8
                let get_mix_fmt: extern "system" fn(*mut c_void, *mut *mut WaveFormatEx) -> i32 =
                    core::mem::transmute(vtable_fn(audio_client, 8));
                let mut fmt_ptr: *mut WaveFormatEx = core::ptr::null_mut();
                let hr = get_mix_fmt(audio_client, &mut fmt_ptr);
                if hr < 0 || fmt_ptr.is_null() {
                    com_release(audio_client);
                    com_release(device);
                    com_release(enumerator);
                    if com_inited {
                        CoUninitialize();
                    }
                    return Err(format!("GetMixFormat failed (0x{hr:08x})"));
                }

                let fmt = *fmt_ptr;
                let sample_rate = fmt.n_samples_per_sec.max(8_000);
                let channels = usize::from(fmt.n_channels.max(1));
                let bits_per_sample = fmt.w_bits_per_sample;
                // WAVE_FORMAT_IEEE_FLOAT (3) or WAVE_FORMAT_EXTENSIBLE (0xFFFE with 32-bit float mix)
                let is_float = fmt.w_format_tag == 3 || (fmt.w_format_tag == 0xFFFE && bits_per_sample == 32);

                // IAudioClient::Initialize is vtable index 3
                let init_client: extern "system" fn(
                    *mut c_void,
                    u32,
                    u32,
                    i64,
                    i64,
                    *const WaveFormatEx,
                    *const Guid,
                ) -> i32 = core::mem::transmute(vtable_fn(audio_client, 3));
                let hr = init_client(
                    audio_client,
                    AUDCLNT_SHAREMODE_SHARED,
                    AUDCLNT_STREAMFLAGS_LOOPBACK,
                    1_000_000, // 100ms buffer
                    0,
                    fmt_ptr,
                    core::ptr::null(),
                );
                CoTaskMemFree(fmt_ptr as *mut c_void);
                if hr < 0 {
                    com_release(audio_client);
                    com_release(device);
                    com_release(enumerator);
                    if com_inited {
                        CoUninitialize();
                    }
                    return Err(format!("IAudioClient loopback init failed (0x{hr:08x})"));
                }

                // IAudioClient::GetService is vtable index 14
                let get_service: extern "system" fn(*mut c_void, *const Guid, *mut *mut c_void) -> i32 =
                    core::mem::transmute(vtable_fn(audio_client, 14));
                let mut capture_client: *mut c_void = core::ptr::null_mut();
                let hr = get_service(audio_client, &IID_IAUDIO_CAPTURE_CLIENT, &mut capture_client);
                if hr < 0 || capture_client.is_null() {
                    com_release(audio_client);
                    com_release(device);
                    com_release(enumerator);
                    if com_inited {
                        CoUninitialize();
                    }
                    return Err(format!("IAudioCaptureClient failed (0x{hr:08x})"));
                }

                // IAudioClient::Start is vtable index 10
                let start_fn: extern "system" fn(*mut c_void) -> i32 =
                    core::mem::transmute(vtable_fn(audio_client, 10));
                let hr = start_fn(audio_client);
                if hr < 0 {
                    com_release(capture_client);
                    com_release(audio_client);
                    com_release(device);
                    com_release(enumerator);
                    if com_inited {
                        CoUninitialize();
                    }
                    return Err(format!("IAudioClient Start failed (0x{hr:08x})"));
                }

                Ok(Self {
                    com_inited,
                    enumerator,
                    device,
                    audio_client,
                    capture_client,
                    sample_rate,
                    channels,
                    bits_per_sample,
                    is_float,
                })
            }
        }

        pub fn read_stereo_interleaved(&self, out: &mut Vec<f32>) -> usize {
            out.clear();
            let out_ch = self.channels.min(2).max(1);
            unsafe {
                // IAudioCaptureClient::GetNextPacketSize is index 5
                let get_next_size: extern "system" fn(*mut c_void, *mut u32) -> i32 =
                    core::mem::transmute(vtable_fn(self.capture_client, 5));
                // IAudioCaptureClient::GetBuffer is index 3
                let get_buf: extern "system" fn(
                    *mut c_void,
                    *mut *const u8,
                    *mut u32,
                    *mut u32,
                    *mut u64,
                    *mut u64,
                ) -> i32 = core::mem::transmute(vtable_fn(self.capture_client, 3));
                // IAudioCaptureClient::ReleaseBuffer is index 4
                let release_buf: extern "system" fn(*mut c_void, u32) -> i32 =
                    core::mem::transmute(vtable_fn(self.capture_client, 4));

                let mut pkt_frames = 0u32;
                while get_next_size(self.capture_client, &mut pkt_frames) >= 0 && pkt_frames > 0 {
                    let mut data_ptr: *const u8 = core::ptr::null();
                    let mut num_frames = 0u32;
                    let mut flags = 0u32;
                    let mut dev_pos = 0u64;
                    let mut qpc_pos = 0u64;
                    if get_buf(
                        self.capture_client,
                        &mut data_ptr,
                        &mut num_frames,
                        &mut flags,
                        &mut dev_pos,
                        &mut qpc_pos,
                    ) < 0
                    {
                        break;
                    }
                    let count = (num_frames as usize).min(2048);
                    if (flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0 || data_ptr.is_null() {
                        // Silent packet: do not inject fake audio
                    } else if self.is_float && self.bits_per_sample == 32 {
                        let f32_slice = core::slice::from_raw_parts(
                            data_ptr as *const f32,
                            count.saturating_mul(self.channels),
                        );
                        for frame in f32_slice.chunks_exact(self.channels) {
                            let l = frame[0].clamp(-1.0, 1.0);
                            out.push(l);
                            if out_ch >= 2 {
                                let r = if self.channels >= 2 {
                                    frame[1].clamp(-1.0, 1.0)
                                } else {
                                    l
                                };
                                out.push(r);
                            }
                        }
                    } else if self.bits_per_sample == 16 {
                        let i16_slice = core::slice::from_raw_parts(
                            data_ptr as *const i16,
                            count.saturating_mul(self.channels),
                        );
                        for frame in i16_slice.chunks_exact(self.channels) {
                            let l = (f32::from(frame[0]) / 32768.0).clamp(-1.0, 1.0);
                            out.push(l);
                            if out_ch >= 2 {
                                let r = if self.channels >= 2 {
                                    (f32::from(frame[1]) / 32768.0).clamp(-1.0, 1.0)
                                } else {
                                    l
                                };
                                out.push(r);
                            }
                        }
                    }
                    let _ = release_buf(self.capture_client, num_frames);
                    if out.len() >= 4096 {
                        break;
                    }
                }
            }
            out_ch
        }
    }

    impl Drop for LiveLoopbackSession {
        fn drop(&mut self) {
            unsafe {
                // IAudioClient::Stop is index 11
                if !self.audio_client.is_null() {
                    let stop_fn: extern "system" fn(*mut c_void) -> i32 =
                        core::mem::transmute(vtable_fn(self.audio_client, 11));
                    let _ = stop_fn(self.audio_client);
                }
                com_release(self.capture_client);
                com_release(self.audio_client);
                com_release(self.device);
                com_release(self.enumerator);
                if self.com_inited {
                    CoUninitialize();
                }
            }
        }
    }
}

#[cfg(target_os = "linux")]
mod linux_audio {
    use std::io::Read;
    use std::process::{Child, ChildStdout, Command, Stdio};

    pub struct LinuxLoopbackSession {
        child: Child,
        stdout: ChildStdout,
        pub sample_rate: u32,
    }

    impl LinuxLoopbackSession {
        pub fn open() -> Result<Self, String> {
            let mut child = Command::new("parec")
                .args([
                    "--format=float32le",
                    "--rate=48000",
                    "--channels=2",
                    "--latency-msec=20",
                    "--device=@DEFAULT_MONITOR@",
                ])
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|e| format!("PipeWire/PulseAudio parec unavailable: {e}"))?;
            let stdout = child
                .stdout
                .take()
                .ok_or_else(|| "parec stdout pipe unavailable".to_string())?;
            Ok(Self {
                child,
                stdout,
                sample_rate: 48_000,
            })
        }

        pub fn read_stereo_interleaved(&mut self, out: &mut Vec<f32>) -> usize {
            out.clear();
            // 20ms at 48kHz stereo float32 = 960 frames * 2 ch * 4 bytes = 7680 bytes
            let mut buf = [0u8; 7680];
            match self.stdout.read(&mut buf) {
                Ok(n) if n >= 8 => {
                    let count = n / 4;
                    out.reserve(count);
                    for chunk in buf[..count * 4].chunks_exact(4) {
                        out.push(f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
                    }
                }
                _ => {}
            }
            2
        }
    }

    impl Drop for LinuxLoopbackSession {
        fn drop(&mut self) {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}

pub struct WasapiHapticsRuntime {
    stop_flag: Arc<AtomicBool>,
    running: Arc<AtomicBool>,
    wasapi_active: Arc<AtomicBool>,
    trigger_rumble_owner: Arc<AtomicBool>,
    frames_captured: Arc<AtomicU64>,
    sample_rate_hz: Arc<AtomicU64>,
    shared_config: Arc<Mutex<(HapticsConfig, bool, u8)>>,
    last_telemetry: Arc<Mutex<Option<HapticsTelemetrySnapshot>>>,
    handle: Option<JoinHandle<()>>,
}

impl Default for WasapiHapticsRuntime {
    fn default() -> Self {
        Self::new()
    }
}

impl WasapiHapticsRuntime {
    pub fn new() -> Self {
        Self {
            stop_flag: Arc::new(AtomicBool::new(false)),
            running: Arc::new(AtomicBool::new(false)),
            wasapi_active: Arc::new(AtomicBool::new(false)),
            trigger_rumble_owner: Arc::new(AtomicBool::new(false)),
            frames_captured: Arc::new(AtomicU64::new(0)),
            sample_rate_hz: Arc::new(AtomicU64::new(48_000)),
            shared_config: Arc::new(Mutex::new((HapticsConfig::default(), false, 1))),
            last_telemetry: Arc::new(Mutex::new(None)),
            handle: None,
        }
    }

    pub fn update_config(
        &self,
        slot_index: u8,
        cfg: HapticsConfig,
        eco_mode: bool,
    ) -> WasapiLoopbackStatus {
        if let Ok(mut guard) = self.shared_config.lock() {
            *guard = (cfg, eco_mode, slot_index.clamp(1, 4));
        }
        self.status()
    }

    pub fn set_trigger_rumble_owner(&self, owned_by_webview: bool) {
        self.trigger_rumble_owner
            .store(owned_by_webview, Ordering::SeqCst);
    }

    pub fn start(
        &mut self,
        slot_index: u8,
        cfg: HapticsConfig,
        eco_mode: bool,
    ) -> WasapiLoopbackStatus {
        self.stop();
        if let Ok(mut guard) = self.shared_config.lock() {
            *guard = (cfg, eco_mode, slot_index.clamp(1, 4));
        }
        self.stop_flag.store(false, Ordering::SeqCst);
        self.running.store(true, Ordering::SeqCst);

        let stop_flag = Arc::clone(&self.stop_flag);
        let running = Arc::clone(&self.running);
        let wasapi_active = Arc::clone(&self.wasapi_active);
        let trigger_rumble_owner = Arc::clone(&self.trigger_rumble_owner);
        let frames_captured = Arc::clone(&self.frames_captured);
        let sample_rate_hz = Arc::clone(&self.sample_rate_hz);
        let shared_config = Arc::clone(&self.shared_config);
        let last_telemetry = Arc::clone(&self.last_telemetry);

        let handle = thread::spawn(move || {
            let endpoint_name = query_active_audio_endpoint();
            #[cfg(target_os = "windows")]
            let session = win_wasapi::LiveLoopbackSession::open().ok();
            #[cfg(target_os = "linux")]
            let mut session = linux_audio::LinuxLoopbackSession::open().ok();
            #[cfg(any(target_os = "windows", target_os = "linux"))]
            let sr = session.as_ref().map(|s| s.sample_rate).unwrap_or(48_000);
            #[cfg(not(any(target_os = "windows", target_os = "linux")))]
            let sr = 48_000u32;

            #[cfg(any(target_os = "windows", target_os = "linux"))]
            wasapi_active.store(session.is_some(), Ordering::SeqCst);
            #[cfg(not(any(target_os = "windows", target_os = "linux")))]
            wasapi_active.store(false, Ordering::SeqCst);

            sample_rate_hz.store(u64::from(sr), Ordering::Relaxed);
            let mut pcm_buf = Vec::with_capacity(4096);
            let mut neural = NeuralHapticsEngine::new();
            let mut last_tick = Instant::now();
            let mut active_slot = 1u8;

            while !stop_flag.load(Ordering::Relaxed) {
                let now = Instant::now();
                let dt = now.duration_since(last_tick).as_secs_f64().clamp(0.008, 0.12);
                last_tick = now;

                let (cfg, eco, slot) = shared_config
                    .lock()
                    .map(|g| g.clone())
                    .unwrap_or_else(|_| (HapticsConfig::default(), false, 1));
                active_slot = slot;

                let channels = {
                    #[cfg(target_os = "windows")]
                    {
                        if let Some(ref sess) = session {
                            sess.read_stereo_interleaved(&mut pcm_buf)
                        } else {
                            pcm_buf.clear();
                            2
                        }
                    }
                    #[cfg(target_os = "linux")]
                    {
                        if let Some(ref mut sess) = session {
                            sess.read_stereo_interleaved(&mut pcm_buf)
                        } else {
                            pcm_buf.clear();
                            2
                        }
                    }
                    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
                    {
                        pcm_buf.clear();
                        2
                    }
                };

                let analysis =
                    neural.process_stereo_and_evaluate(&pcm_buf, channels, sr, dt, &cfg, eco);
                frames_captured.fetch_add(1, Ordering::Relaxed);

                // Share real audio spectrum metrics with Audio-Reactive RGB engine
                let snap = neural.analyzer.snapshot();
                publish_live_audio_rgb_metrics(snap.level, snap.bass, snap.mid, snap.treble);

                // When WebView2 Gamepad API trigger-rumble owns the 4-motor path, do NOT send
                // 2-motor XInput frames that would zero out independent LT/RT trigger motors.
                if !trigger_rumble_owner.load(Ordering::Relaxed) {
                    if !eco && cfg.universal_haptics && (analysis.left_grip_out > 0 || analysis.right_grip_out > 0 || analysis.left_trig_out > 0 || analysis.right_trig_out > 0) {
                        // Blend trigger sensation cleanly into XInput so M+Back hardware trigger sync
                        // and grips feel full, crisp, and punchy over 2.4 GHz / USB.
                        let x_left = analysis
                            .left_grip_out
                            .max((f32::from(analysis.left_trig_out) * 0.65).round() as u8);
                        let x_right = analysis
                            .right_grip_out
                            .max((f32::from(analysis.right_trig_out) * 0.85).round() as u8)
                            .max((f32::from(analysis.left_trig_out) * 0.72).round() as u8);
                        if set_xinput_rumble_continuous(slot, x_left, x_right).is_err() {
                            let _ = set_gamesir_rumble_continuous_hid(x_left, x_right);
                        }
                    } else {
                        let _ = set_xinput_rumble_continuous(slot, 0, 0);
                        let _ = set_gamesir_rumble_continuous_hid(0, 0);
                    }
                }

                if let Ok(mut lt) = last_telemetry.lock() {
                    *lt = Some(HapticsTelemetrySnapshot {
                        endpoint_name: endpoint_name.clone(),
                        sample_rate_hz: sr,
                        eco_locked: eco,
                        analysis,
                    });
                }

                thread::sleep(Duration::from_millis(20));
            }
            let _ = set_xinput_rumble_continuous(active_slot, 0, 0);
            close_gamesir_rumble_stream_hid();
            wasapi_active.store(false, Ordering::SeqCst);
            running.store(false, Ordering::SeqCst);
        });

        self.handle = Some(handle);
        self.status()
    }

    pub fn stop(&mut self) -> WasapiLoopbackStatus {
        self.stop_flag.store(true, Ordering::SeqCst);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
        self.running.store(false, Ordering::SeqCst);
        self.wasapi_active.store(false, Ordering::SeqCst);
        self.status()
    }

    pub fn status(&self) -> WasapiLoopbackStatus {
        let is_running = self.running.load(Ordering::SeqCst);
        let is_wasapi = self.wasapi_active.load(Ordering::SeqCst);
        let endpoint = query_active_audio_endpoint();
        let last = self.last_telemetry.lock().ok().and_then(|g| g.clone());
        WasapiLoopbackStatus {
            running: is_running,
            wasapi_active: is_wasapi,
            endpoint_name: endpoint.clone(),
            sample_rate_hz: self.sample_rate_hz.load(Ordering::Relaxed) as u32,
            frames_captured: self.frames_captured.load(Ordering::Relaxed),
            last_telemetry: last,
            message: if is_running && is_wasapi {
                format!("Live WASAPI loopback streaming from {endpoint}")
            } else if is_running {
                format!("Haptics DSP streaming in fallback mode ({endpoint})")
            } else {
                "WASAPI loopback capture stopped".into()
            },
        }
    }
}

impl Drop for WasapiHapticsRuntime {
    fn drop(&mut self) {
        let _ = self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wasapi_loopback_runtime_starts_captures_and_stops_cleanly() {
        let mut rt = WasapiHapticsRuntime::new();
        let started = rt.start(1, HapticsConfig::default(), true);
        assert!(started.running);
        for _ in 0..25 {
            thread::sleep(Duration::from_millis(25));
            if rt.status().frames_captured >= 1 {
                break;
            }
        }
        let stopped = rt.stop();
        assert!(!stopped.running);
        assert!(stopped.frames_captured >= 1);
    }
}
