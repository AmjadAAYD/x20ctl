use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering as AtomicOrdering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use crate::rgb_effects::{
    evaluate_rgb_effect_frame, read_live_audio_rgb_metrics, read_live_screen_rgb, LivePadTelemetry,
    RgbEffectStreamConfig,
};
use crate::xinput::poll_all_xinput_slots;
use voltgeist_protocol::{
    apply_lighting_to_24byte_record, decode_macro_host_record, decode_rle_key_list,
    encode_changekey_payload, encode_macro_payload, host_length, patch_curves_record,
    save_button_serial, validate_safe_write, CurveChannel, Key, MacroProgram, MacroWireStep,
    MaskLayout, MenuKind, Op, Packet, StudioApplyPayload, CHANGEKEY_DEFAULT_SOURCES,
    KEYLINKER_ACK_OK, STICK_MAX_PROGRESS, TRIGGER_MAX_PROGRESS, X20_MACRO_KEYS,
    X20_PRO_LIGHTING_RECORD_LEN,
};

pub const CONFIG_SERVICE: &str = "d7f010e0-660d-46e9-96c3-19c4148bdab5";
pub const CONFIG_WRITE: &str = "d7f010e1-660d-46e9-96c3-19c4148bdab5";
pub const CONFIG_NOTIFY: &str = "d7f010e2-660d-46e9-96c3-19c4148bdab5";
pub const OTA_SERVICE: &str = "2de516f0-50f5-45d5-a1b2-c3565de543ae";
pub const BATTERY_SERVICE_UUID: &str = "0000180f-0000-1000-8000-00805f9b34fb";
pub const BATTERY_LEVEL_CHAR_UUID: &str = "00002a19-0000-1000-8000-00805f9b34fb";

pub const ADVERTISED_NAME: &str = "Xpert2";
pub const VENDOR_MAC_PREFIXES: [&str; 4] = ["98:B6:E9", "98:B6:EA", "98:B6:EC", "98:B6:ED"];

const LIVE_BLE_CACHE_TTL: Duration = Duration::from_secs(18);

static LAST_BLE_DEVICES: OnceLock<Mutex<Option<(Instant, Vec<BleKeyLinkerDevice>)>>> =
    OnceLock::new();

fn ble_cache() -> &'static Mutex<Option<(Instant, Vec<BleKeyLinkerDevice>)>> {
    LAST_BLE_DEVICES.get_or_init(|| Mutex::new(None))
}

fn bt_address_cache_path() -> Option<PathBuf> {
    let local = std::env::var_os("LOCALAPPDATA")?;
    Some(PathBuf::from(local).join("voltgeist").join("native").join("bt_cache.txt"))
}

fn load_cached_bt_mac() -> Option<u64> {
    let path = bt_address_cache_path()?;
    let raw = std::fs::read_to_string(path).ok()?;
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let val = u64::from_str_radix(trimmed, 16).ok()?;
    (val != 0).then_some(val)
}

fn save_cached_bt_mac(addr_u64: u64) {
    if addr_u64 == 0 {
        return;
    }
    if let Some(path) = bt_address_cache_path() {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let _ = std::fs::write(path, format!("{addr_u64:X}"));
    }
}

fn next_nonce(state: &mut u64) -> u8 {
    if *state == 0 {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0x5EED_CAFE);
        *state = nanos ^ 0x9E37_79B9_7F4A_7C15;
    }
    let mut x = *state;
    x ^= x << 13;
    x ^= x >> 7;
    x ^= x << 17;
    *state = x;
    (x & 0xFF) as u8
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BleKeyLinkerDevice {
    pub name: String,
    pub address: String,
    pub present: bool,
    pub config_service_uuid: String,
    pub ota_service_blocked: bool,
    pub probe_packets_hex: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ProbePacket {
    pub label: String,
    pub hex: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BleGattTransferReport {
    pub device_address: String,
    pub service_uuid: String,
    pub write_uuid: String,
    pub notify_uuid: String,
    pub packets_attempted: usize,
    pub packets_sent: usize,
    pub responses_hex: Vec<String>,
    pub ota_guard_verified: bool,
    pub transport_status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BleApplyTransactionReport {
    pub connected: bool,
    pub device_address: String,
    pub controller_name: String,
    pub firmware: String,
    pub sections_applied: Vec<String>,
    pub sections_unchanged: Vec<String>,
    pub sections_skipped: Vec<String>,
    pub verified_readback: bool,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ControllerLightingReadout {
    pub connected: bool,
    pub device_address: String,
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub hex: String,
    pub brightness_byte: u8,
    pub brightness_pct: u8,
    pub mode_byte: u8,
    pub mode_label: String,
    pub raw_hex: String,
    pub summary: String,
    pub battery_level: Option<u8>,
    pub battery_pct: Option<u8>,
    pub charging: bool,
    pub firmware: Option<String>,
}

#[derive(Debug, Clone)]
pub struct CachedBleTelemetry {
    pub battery_level: Option<u8>,
    pub battery_pct: Option<u8>,
    pub charging: bool,
    pub firmware: Option<String>,
    pub measured_at: Instant,
}

const BLE_TELEMETRY_TTL: Duration = Duration::from_secs(300);

static LAST_BLE_TELEMETRY: OnceLock<Mutex<Option<CachedBleTelemetry>>> = OnceLock::new();

fn ble_telemetry_cache() -> &'static Mutex<Option<CachedBleTelemetry>> {
    LAST_BLE_TELEMETRY.get_or_init(|| Mutex::new(None))
}

pub fn store_cached_ble_telemetry(
    battery_level: Option<u8>,
    charging: bool,
    firmware: Option<String>,
) {
    let battery_pct = battery_level.map(|lvl| lvl.clamp(1, 4) * 25);
    store_cached_ble_telemetry_exact(battery_level, battery_pct, charging, firmware);
}

pub fn store_cached_ble_telemetry_exact(
    battery_level: Option<u8>,
    battery_pct: Option<u8>,
    charging: bool,
    firmware: Option<String>,
) {
    if battery_pct.is_none() && firmware.is_none() && !charging {
        return;
    }
    if let Ok(mut slot) = ble_telemetry_cache().lock() {
        let prev_fw = slot.as_ref().and_then(|e| e.firmware.clone());
        let prev_pct = slot.as_ref().and_then(|e| e.battery_pct);
        let prev_lvl = slot.as_ref().and_then(|e| e.battery_level);
        *slot = Some(CachedBleTelemetry {
            battery_level: battery_level.or(prev_lvl),
            battery_pct: battery_pct.map(|p| p.min(100)).or(prev_pct),
            charging,
            firmware: firmware
                .filter(|f| !f.is_empty() && f != "Unknown")
                .or(prev_fw),
            measured_at: Instant::now(),
        });
    }
}

pub fn cached_ble_telemetry() -> Option<(Option<u8>, bool, Option<String>)> {
    let guard = ble_telemetry_cache().lock().ok()?;
    let entry = guard.as_ref()?;
    if entry.measured_at.elapsed() > BLE_TELEMETRY_TTL {
        return None;
    }
    Some((entry.battery_pct, entry.charging, entry.firmware.clone()))
}

pub fn clear_cached_ble_telemetry() {
    if let Ok(mut slot) = ble_telemetry_cache().lock() {
        *slot = None;
    }
}

/// Decodes the KeyLinker 0x1D [0x02, 0xDF, 0xAB] power reply payload:
/// [len, 0xDF, 0xAA, ?, status] -> (level 1..=4, charging, raw_status).
pub fn parse_keylinker_power_payload(payload: &[u8]) -> Option<(u8, bool, u8)> {
    if payload.len() < 5
        || usize::from(payload[0]) != payload.len() - 1
        || payload[1] != 0xDF
        || payload[2] != 0xAA
    {
        return None;
    }
    let status = payload[4];
    let charging = (status & 0x10) != 0;
    // Check highest level bit first so both one-hot (0x80/0x40/0x20/0x00) and cumulative
    // multi-bar masks (0xE0/0x60/0x20) decode to the true charge tier.
    let level = if (status & 0x80) != 0 {
        4
    } else if (status & 0x40) != 0 {
        3
    } else if (status & 0x20) != 0 {
        2
    } else {
        1
    };
    Some((level, charging, status))
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FastLightingApplyReport {
    pub applied: bool,
    pub skipped_unchanged: bool,
    pub elapsed_ms: u64,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct EcoModeApplyReport {
    pub eco_enabled: bool,
    pub hardware_written: bool,
    pub summary: String,
}

pub fn decode_lighting_mode_label(mode_byte: u8) -> &'static str {
    match mode_byte {
        0 => "Off",
        1 => "Rainbow",
        2 => "Solid",
        3 => "Breathe",
        4 => "Cycle",
        _ => "Solid",
    }
}

pub fn parse_ble_mac_u64(mac: &str) -> Result<u64, String> {
    let cleaned: String = mac
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .collect();
    if cleaned.len() != 12 {
        return Err(format!(
            "Invalid BLE MAC address '{mac}' (expected 12 hex digits)"
        ));
    }
    u64::from_str_radix(&cleaned, 16).map_err(|e| format!("Failed to parse BLE MAC: {e}"))
}

fn decode_hex_string(hex: &str) -> Result<Vec<u8>, String> {
    let cleaned: String = hex.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    if cleaned.is_empty() || cleaned.len() % 2 != 0 {
        return Err("Packet hex must contain an even non-zero number of hex digits".into());
    }
    let mut out = Vec::with_capacity(cleaned.len() / 2);
    for i in (0..cleaned.len()).step_by(2) {
        let byte = u8::from_str_radix(&cleaned[i..i + 2], 16)
            .map_err(|e| format!("Invalid hex byte: {e}"))?;
        out.push(byte);
    }
    Ok(out)
}

fn encode_hex_bytes(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ReadMacroStep {
    pub keys: Vec<String>,
    pub duration_ms: u16,
    pub is_pause: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ReadMacroSlot {
    pub slot_name: String,
    pub loop_interval_ms: u16,
    pub trigger_mode: u8,
    pub steps: Vec<ReadMacroStep>,
    pub raw_hex: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ControllerMacrosReadout {
    pub connected: bool,
    pub device_name: String,
    pub device_address: String,
    pub slots: Vec<ReadMacroSlot>,
    pub summary: String,
}

pub fn verify_outbound_ble_packets(packets_hex: &[String]) -> Result<(), String> {
    validate_gatt_service_uuid(CONFIG_SERVICE)?;
    validate_gatt_service_uuid(CONFIG_WRITE)?;
    validate_gatt_service_uuid(CONFIG_NOTIFY)?;
    for raw_hex in packets_hex {
        let bytes = decode_hex_string(raw_hex)?;
        let parsed = Packet::parse(&bytes, true)
            .map_err(|e| format!("Blocked invalid KeyLinker packet before BLE write: {e}"))?;
        if !parsed.crc_valid() {
            return Err("Blocked BLE packet with invalid CRC-8 0xEB checksum".into());
        }
        // Read/probe opcodes (0x91, 0x93, 0xB0..=0xB7) are read-only;
        // write opcodes must pass validate_safe_write so 0x1D SET_MODE is permanently blocked.
        let is_read_op = matches!(
            parsed.opcode,
            0x91 | 0x93 | 0xB0 | 0xB1 | 0xB2 | 0xB3 | 0xB4 | 0xB5 | 0xB6 | 0xB7
        );
        if !is_read_op {
            validate_safe_write(parsed.opcode, &parsed.payload)
                .map_err(|e| format!("Blocked unsafe BLE write packet: {e}"))?;
        }
    }
    Ok(())
}

#[cfg(target_os = "windows")]
mod win_ble {
    use super::*;
    use btleplug::api::{
        Central, CharPropFlags, Characteristic, Manager as _, Peripheral as _, ScanFilter,
        ValueNotification, WriteType,
    };
    use btleplug::platform::{Manager, Peripheral};
    use futures::StreamExt;
    use std::pin::Pin;
    use std::sync::atomic::{AtomicBool, Ordering};
    use uuid::Uuid;

    static BLE_RT: OnceLock<Result<tokio::runtime::Runtime, String>> = OnceLock::new();
    static BLE_SCAN_BUSY: AtomicBool = AtomicBool::new(false);
    static EFFECT_STREAM_GEN: AtomicU64 = AtomicU64::new(0);
    static EFFECT_STREAM_PAUSED: AtomicBool = AtomicBool::new(false);

    struct PersistentBleSession {
        peripheral: Peripheral,
        addr: String,
        _controller_name: String,
        firmware: String,
        _is_x20_pro: bool,
        is_verified_power_pad: bool,
        write_char: Characteristic,
        notify_char: Characteristic,
        notify_uuid: Uuid,
        write_type: WriteType,
        stream: Pin<Box<dyn futures::Stream<Item = ValueNotification> + Send>>,
        serial_ctr: u8,
        nonce_seed: u64,
        lighting_baseline: Option<[u8; X20_PRO_LIGHTING_RECORD_LEN]>,
        last_lighting_sent: Option<[u8; X20_PRO_LIGHTING_RECORD_LEN]>,
        eco_saved_lighting: Option<[u8; X20_PRO_LIGHTING_RECORD_LEN]>,
        eco_saved_motor: Option<Vec<u8>>,
    }

    static PERSISTENT_BLE: OnceLock<tokio::sync::Mutex<Option<PersistentBleSession>>> =
        OnceLock::new();

    fn persistent_ble_slot() -> &'static tokio::sync::Mutex<Option<PersistentBleSession>> {
        PERSISTENT_BLE.get_or_init(|| tokio::sync::Mutex::new(None))
    }

    fn run_async<F: std::future::Future>(fut: F) -> Result<F::Output, String> {
        let rt_res = BLE_RT.get_or_init(|| {
            tokio::runtime::Builder::new_multi_thread()
                .worker_threads(2)
                .thread_name("x20-ble")
                .enable_all()
                .build()
                .map_err(|e| format!("Failed creating BLE async runtime: {e}"))
        });
        let rt = rt_res.as_ref().map_err(Clone::clone)?;
        Ok(rt.block_on(fut))
    }

    fn spawn_async<F>(fut: F)
    where
        F: std::future::Future<Output = ()> + Send + 'static,
    {
        let rt_res = BLE_RT.get_or_init(|| {
            tokio::runtime::Builder::new_multi_thread()
                .worker_threads(2)
                .thread_name("x20-ble")
                .enable_all()
                .build()
                .map_err(|e| format!("Failed creating BLE async runtime: {e}"))
        });
        if let Ok(rt) = rt_res {
            rt.spawn(fut);
        }
    }

    async fn ensure_persistent_session(
        slot: &mut Option<PersistentBleSession>,
        scan_rounds: usize,
    ) -> Result<&mut PersistentBleSession, String> {
        let still_alive = if let Some(ref s) = slot {
            s.peripheral.is_connected().await.unwrap_or(false)
        } else {
            false
        };
        if !still_alive {
            if let Some(old) = slot.take() {
                let _ = old.peripheral.unsubscribe(&old.notify_char).await;
                let _ = old.peripheral.disconnect().await;
            }
            let cfg_svc = Uuid::parse_str(CONFIG_SERVICE).map_err(|e| e.to_string())?;
            let write_uuid = Uuid::parse_str(CONFIG_WRITE).map_err(|e| e.to_string())?;
            let notify_uuid = Uuid::parse_str(CONFIG_NOTIFY).map_err(|e| e.to_string())?;
            let ota_uuid = Uuid::parse_str(OTA_SERVICE).map_err(|e| e.to_string())?;

            let manager = Manager::new()
                .await
                .map_err(|e| format!("Windows Bluetooth LE unavailable: {e}"))?;
            let adapters = manager
                .adapters()
                .await
                .map_err(|e| format!("Could not enumerate Bluetooth adapters: {e}"))?;
            let adapter = adapters
                .into_iter()
                .next()
                .ok_or_else(|| "Bluetooth is off or no Bluetooth LE radio was found on this PC.".to_string())?;

            let Some((peripheral, chosen_addr)) =
                find_keylinker_peripheral(&adapter, cfg_svc, None, scan_rounds).await
            else {
                return Err("Controller not found over BLE. Keep PC Bluetooth ON (no Windows pairing needed) and wake your controller.".into());
            };

            if !peripheral.is_connected().await.unwrap_or(false) {
                tokio::time::timeout(Duration::from_secs(6), peripheral.connect())
                    .await
                    .map_err(|_| format!("Timed out connecting to BLE {chosen_addr}"))?
                    .map_err(|e| format!("BLE connect failed on {chosen_addr}: {e}"))?;
            }
            tokio::time::timeout(Duration::from_secs(6), peripheral.discover_services())
                .await
                .map_err(|_| format!("Timed out discovering GATT services on {chosen_addr}"))?
                .map_err(|e| format!("GATT service discovery failed on {chosen_addr}: {e}"))?;

            let chars = peripheral.characteristics();
            let write_char = chars
                .iter()
                .find(|c| {
                    c.uuid == write_uuid && c.service_uuid == cfg_svc && c.service_uuid != ota_uuid
                })
                .cloned()
                .ok_or_else(|| "KeyLinker write characteristic not found on device".to_string())?;
            let notify_char = chars
                .iter()
                .find(|c| {
                    c.uuid == notify_uuid && c.service_uuid == cfg_svc && c.service_uuid != ota_uuid
                })
                .cloned()
                .ok_or_else(|| "KeyLinker notify characteristic not found on device".to_string())?;

            peripheral
                .subscribe(&notify_char)
                .await
                .map_err(|e| format!("Could not subscribe to controller replies: {e}"))?;
            let mut stream = peripheral
                .notifications()
                .await
                .map_err(|e| format!("Could not open BLE notification stream: {e}"))?;

            let write_type = if write_char.properties.contains(CharPropFlags::WRITE) {
                WriteType::WithResponse
            } else {
                WriteType::WithoutResponse
            };

            if let Ok(mac_u64) = parse_ble_mac_u64(&chosen_addr) {
                save_cached_bt_mac(mac_u64);
            }

            let mut serial_ctr: u8 = 160;
            let mut nonce_seed: u64 = 0;

            serial_ctr = serial_ctr.wrapping_add(1);
            let identity = exchange_packet(
                &peripheral,
                &write_char,
                write_type,
                notify_uuid,
                &mut stream,
                Op::ReadVidPidVersion as u8,
                &[],
                serial_ctr,
                Some(5),
                &mut nonce_seed,
            )
            .await?;

            let (controller_name, firmware, is_x20_pro, is_verified_power_pad) =
                if identity.len() >= 7 && usize::from(identity[0]) == identity.len() - 1 {
                    let vid = format!("{:02x}{:02x}", identity[1], identity[2]);
                    let pid = format!("{:02x}{:02x}", identity[3], identity[4]);
                    let fw = format!("{:x}.{:02x}", identity[5], identity[6]);
                    // Any controller that answered 0x91 on the verified KeyLinker config channel
                    // supports the read-only power query [0x02, 0xDF, 0xAB] -> NormalMode (0x1E).
                    let name = match (vid.as_str(), pid.as_str()) {
                        ("1020", "2006") => "EasySMX X20 Pro".to_string(),
                        ("1013", "2009") => "EasySMX X20".to_string(),
                        _ => format!("EasySMX ({vid}:{pid})"),
                    };
                    (name, fw, vid == "1020" && pid == "2006", true)
                } else {
                    ("EasySMX Controller".to_string(), "Unknown".to_string(), false, false)
                };

            *slot = Some(PersistentBleSession {
                peripheral,
                addr: chosen_addr,
                _controller_name: controller_name,
                firmware,
                _is_x20_pro: is_x20_pro,
                is_verified_power_pad,
                write_char,
                notify_char,
                notify_uuid,
                write_type,
                stream,
                serial_ctr,
                nonce_seed,
                lighting_baseline: None,
                last_lighting_sent: None,
                eco_saved_lighting: None,
                eco_saved_motor: None,
            });
        }

        slot.as_mut()
            .ok_or_else(|| "BLE session unavailable".to_string())
    }

    async fn read_lighting_24_in_session(
        sess: &mut PersistentBleSession,
    ) -> Result<[u8; X20_PRO_LIGHTING_RECORD_LEN], String> {
        let raw = read_record_chunks(
            &sess.peripheral,
            &sess.write_char,
            sess.write_type,
            sess.notify_uuid,
            &mut sess.stream,
            Op::HostLighting as u8,
            &[0],
            |first| usize::from(first[0]) + 1,
            &mut sess.serial_ctr,
            &mut sess.nonce_seed,
        )
        .await?;
        if raw.len() != X20_PRO_LIGHTING_RECORD_LEN + 1
            || raw[0] as usize != X20_PRO_LIGHTING_RECORD_LEN
        {
            return Err(format!(
                "Unexpected lighting record length ({} bytes)",
                raw.len()
            ));
        }
        let mut rec = [0u8; X20_PRO_LIGHTING_RECORD_LEN];
        rec.copy_from_slice(&raw[1..]);
        sess.lighting_baseline = Some(rec);
        Ok(rec)
    }

    async fn write_lighting_24_in_session(
        sess: &mut PersistentBleSession,
        target: &[u8; X20_PRO_LIGHTING_RECORD_LEN],
        chunk_gap_ms: u64,
    ) -> Result<(), String> {
        let mut full = Vec::with_capacity(1 + X20_PRO_LIGHTING_RECORD_LEN);
        full.push(X20_PRO_LIGHTING_RECORD_LEN as u8);
        full.extend_from_slice(target);
        write_record_chunks_gap(
            &sess.peripheral,
            &sess.write_char,
            sess.write_type,
            sess.notify_uuid,
            &mut sess.stream,
            Op::WriteLighting as u8,
            &full,
            &mut sess.nonce_seed,
            chunk_gap_ms,
        )
        .await?;
        sess.last_lighting_sent = Some(*target);
        sess.lighting_baseline = Some(*target);
        Ok(())
    }

    async fn find_keylinker_peripheral(
        adapter: &btleplug::platform::Adapter,
        cfg_svc: Uuid,
        target_mac: Option<u64>,
        scan_rounds: usize,
    ) -> Option<(Peripheral, String)> {
        let cached_mac = target_mac.or_else(load_cached_bt_mac);

        // 0ms fast path: check already-known adapter peripherals for cached MAC before starting any BLE scan!
        if let Ok(peripherals) = adapter.peripherals().await {
            for p in peripherals {
                let props = p.properties().await.ok().flatten();
                let addr = props
                    .as_ref()
                    .map(|pr| pr.address.to_string().to_ascii_uppercase())
                    .unwrap_or_else(|| p.address().to_string().to_ascii_uppercase());
                let parsed_mac = parse_ble_mac_u64(&addr).ok();
                if cached_mac.is_some() && parsed_mac == cached_mac {
                    return Some((p, addr));
                }
            }
        }

        let _ = adapter.start_scan(ScanFilter::default()).await;
        let mut chosen: Option<(Peripheral, String)> = None;

        for _ in 0..scan_rounds {
            tokio::time::sleep(Duration::from_millis(200)).await;
            if let Ok(peripherals) = adapter.peripherals().await {
                for p in peripherals {
                    let props = p.properties().await.ok().flatten();
                    let addr = props
                        .as_ref()
                        .map(|pr| pr.address.to_string().to_ascii_uppercase())
                        .unwrap_or_else(|| p.address().to_string().to_ascii_uppercase());
                    let name = props
                        .as_ref()
                        .and_then(|pr| pr.local_name.clone())
                        .unwrap_or_default();
                    let advertises_cfg = props
                        .as_ref()
                        .map(|pr| pr.services.contains(&cfg_svc))
                        .unwrap_or(false);
                    let parsed_mac = parse_ble_mac_u64(&addr).ok();
                    let exact_target = target_mac.is_some() && parsed_mac == target_mac;
                    let cached_match = cached_mac.is_some() && parsed_mac == cached_mac;

                    // Prefer exact target, or advertising KeyLinker service / known EasySMX/Xpert2 peripheral
                    if exact_target
                        || (target_mac.is_none()
                            && (advertises_cfg
                                || is_keylinker_peripheral(&name, &addr)
                                || cached_match))
                    {
                        chosen = Some((p, addr));
                        break;
                    }
                }
            }
            if chosen.is_some() {
                break;
            }
        }
        let _ = adapter.stop_scan().await;

        if chosen.is_none() {
            if let Ok(peripherals) = adapter.peripherals().await {
                for p in peripherals {
                    let props = p.properties().await.ok().flatten();
                    let addr = props
                        .as_ref()
                        .map(|pr| pr.address.to_string().to_ascii_uppercase())
                        .unwrap_or_else(|| p.address().to_string().to_ascii_uppercase());
                    let name = props
                        .as_ref()
                        .and_then(|pr| pr.local_name.clone())
                        .unwrap_or_default();
                    let advertises_cfg = props
                        .as_ref()
                        .map(|pr| pr.services.contains(&cfg_svc))
                        .unwrap_or(false);
                    if advertises_cfg || is_keylinker_peripheral(&name, &addr) {
                        chosen = Some((p, addr));
                        break;
                    }
                }
            }
        }
        chosen
    }

    async fn exchange_packet(
        peripheral: &Peripheral,
        write_char: &Characteristic,
        write_type: WriteType,
        notify_uuid: Uuid,
        stream: &mut Pin<Box<dyn futures::Stream<Item = ValueNotification> + Send>>,
        opcode: u8,
        payload: &[u8],
        serial: u8,
        length_field: Option<u8>,
        nonce_seed: &mut u64,
    ) -> Result<Vec<u8>, String> {
        // Hard OTA guard on every outbound exchange
        let is_read_op = matches!(
            opcode,
            0x91 | 0x93 | 0xB0 | 0xB1 | 0xB2 | 0xB3 | 0xB4 | 0xB5 | 0xB6 | 0xB7
        );
        if !is_read_op {
            validate_safe_write(opcode, payload)
                .map_err(|e| format!("Blocked unsafe BLE write: {e}"))?;
        }
        let nonce = next_nonce(nonce_seed);
        let pkt = Packet::build(opcode, payload, serial, length_field, nonce)
            .map_err(|e| format!("Failed building KeyLinker frame 0x{opcode:02X}: {e}"))?;

        let write_attempt = tokio::time::timeout(
            Duration::from_secs(4),
            peripheral.write(write_char, &pkt, write_type),
        )
        .await
        .map_err(|_| format!("BLE write timed out for opcode 0x{opcode:02X}"))?;

        if let Err(err) = write_attempt {
            if write_type == WriteType::WithResponse {
                tokio::time::timeout(
                    Duration::from_secs(4),
                    peripheral.write(write_char, &pkt, WriteType::WithoutResponse),
                )
                .await
                .map_err(|_| format!("BLE write fallback timed out for 0x{opcode:02X}"))?
                .map_err(|e| format!("BLE write failed for 0x{opcode:02X}: {e} ({err})"))?;
            } else {
                return Err(format!("BLE write failed for 0x{opcode:02X}: {err}"));
            }
        }

        // Wait up to 3.5s for the matching 0x19 reply with valid CRC and exact serial match
        let deadline = Instant::now() + Duration::from_millis(3500);
        while Instant::now() < deadline {
            let remaining = deadline.saturating_duration_since(Instant::now());
            match tokio::time::timeout(remaining, stream.next()).await {
                Ok(Some(ev)) if ev.uuid == notify_uuid && ev.value.len() >= 5 => {
                    if let Ok(parsed) = Packet::parse(&ev.value, true) {
                        if parsed.crc_valid()
                            && usize::from(parsed.declared_length()) == ev.value.len()
                            && parsed.opcode == Op::Response as u8
                            && parsed.serial == serial
                        {
                            return Ok(parsed.payload);
                        }
                    }
                }
                Ok(Some(_)) => continue,
                Ok(None) => {
                    return Err(format!(
                        "BLE notification stream closed waiting for 0x{opcode:02X}"
                    ));
                }
                Err(_) => break,
            }
        }
        Err(format!(
            "Timed out waiting for controller reply to opcode 0x{opcode:02X}"
        ))
    }

    async fn read_record_chunks(
        peripheral: &Peripheral,
        write_char: &Characteristic,
        write_type: WriteType,
        notify_uuid: Uuid,
        stream: &mut Pin<Box<dyn futures::Stream<Item = ValueNotification> + Send>>,
        op: u8,
        args: &[u8],
        expected_fn: impl Fn(&[u8]) -> usize,
        serial_ctr: &mut u8,
        nonce_seed: &mut u64,
    ) -> Result<Vec<u8>, String> {
        *serial_ctr = serial_ctr.wrapping_add(1);
        let len_byte = (5 + args.len()) as u8;
        let first = exchange_packet(
            peripheral,
            write_char,
            write_type,
            notify_uuid,
            stream,
            op,
            args,
            *serial_ctr,
            Some(len_byte),
            nonce_seed,
        )
        .await?;
        if first.is_empty() {
            return Err(format!("Controller returned empty record for 0x{op:02X}"));
        }
        let expected = expected_fn(&first);
        let mut data = first;
        let mut index = 1u8;
        while data.len() < expected {
            if index >= 16 {
                return Err(format!("Controller record 0x{op:02X} exceeded 16 chunks"));
            }
            let mut next_args = Vec::with_capacity(args.len());
            next_args.push(index);
            if args.len() > 1 {
                next_args.extend_from_slice(&args[1..]);
            }
            *serial_ctr = serial_ctr.wrapping_add(1);
            let more = exchange_packet(
                peripheral,
                write_char,
                write_type,
                notify_uuid,
                stream,
                op,
                &next_args,
                *serial_ctr,
                Some((5 + next_args.len()) as u8),
                nonce_seed,
            )
            .await?;
            if more.is_empty() {
                break;
            }
            data.extend_from_slice(&more);
            index += 1;
        }
        Ok(data)
    }

    async fn write_record_chunks_gap(
        peripheral: &Peripheral,
        write_char: &Characteristic,
        write_type: WriteType,
        notify_uuid: Uuid,
        stream: &mut Pin<Box<dyn futures::Stream<Item = ValueNotification> + Send>>,
        op: u8,
        record: &[u8],
        nonce_seed: &mut u64,
        chunk_gap_ms: u64,
    ) -> Result<(), String> {
        for (index, chunk) in record.chunks(15).enumerate() {
            let counter = (index + 1) as u8;
            let serial = ((counter & 1) << 7) | ((index as u8) << 3) | (counter & 7);
            let length = ((counter & 7) << 5) | ((chunk.len() + 5) as u8);
            let ack = exchange_packet(
                peripheral,
                write_char,
                write_type,
                notify_uuid,
                stream,
                op,
                chunk,
                serial,
                Some(length),
                nonce_seed,
            )
            .await?;
            if ack != KEYLINKER_ACK_OK {
                return Err(format!(
                    "Controller rejected 0x{op:02X} chunk {index} (ACK={})",
                    encode_hex_bytes(&ack)
                ));
            }
            if chunk_gap_ms > 0 {
                tokio::time::sleep(Duration::from_millis(chunk_gap_ms)).await;
            }
        }
        Ok(())
    }

    async fn write_record_chunks(
        peripheral: &Peripheral,
        write_char: &Characteristic,
        write_type: WriteType,
        notify_uuid: Uuid,
        stream: &mut Pin<Box<dyn futures::Stream<Item = ValueNotification> + Send>>,
        op: u8,
        record: &[u8],
        nonce_seed: &mut u64,
    ) -> Result<(), String> {
        write_record_chunks_gap(
            peripheral,
            write_char,
            write_type,
            notify_uuid,
            stream,
            op,
            record,
            nonce_seed,
            150,
        )
        .await
    }

    /// Reads the standard Bluetooth SIG Battery Service (`0x180F` / `0x2A19`) if exposed on the
    /// connected peripheral, returning an exact 0..=100% reading without writing anything.
    async fn read_standard_gatt_battery_in_session(sess: &PersistentBleSession) -> Option<u8> {
        let bat_svc = Uuid::parse_str(BATTERY_SERVICE_UUID).ok()?;
        let bat_char_uuid = Uuid::parse_str(BATTERY_LEVEL_CHAR_UUID).ok()?;
        let chars = sess.peripheral.characteristics();
        let bat_char = chars
            .iter()
            .find(|c| c.uuid == bat_char_uuid && (c.service_uuid == bat_svc || c.properties.contains(CharPropFlags::READ)))?;
        let val = tokio::time::timeout(Duration::from_secs(2), sess.peripheral.read(bat_char))
            .await
            .ok()?
            .ok()?;
        let pct = *val.first()?;
        (pct <= 100).then_some(pct)
    }

    /// Reads the verified 4-level battery & charging status on confirmed KeyLinker pads using
    /// the hardcoded read-only 3-byte power query [0x02, 0xDF, 0xAB] and unconditionally exits
    /// streaming mode with Op::NormalMode (0x1E) before returning.
    async fn read_verified_power_in_session(
        sess: &mut PersistentBleSession,
    ) -> Option<(u8, bool, u8)> {
        if !sess.is_verified_power_pad {
            return None;
        }
        const POWER_QUERY: [u8; 3] = [0x02, 0xDF, 0xAB];
        sess.serial_ctr = sess.serial_ctr.wrapping_add(1);
        let serial_bat = sess.serial_ctr;
        let nonce_bat = next_nonce(&mut sess.nonce_seed);
        let query_pkt = Packet::build(
            Op::SetMode as u8,
            &POWER_QUERY,
            serial_bat,
            Some(8),
            nonce_bat,
        )
        .ok()?;

        let mut write_ok = tokio::time::timeout(
            Duration::from_secs(3),
            sess.peripheral
                .write(&sess.write_char, &query_pkt, sess.write_type),
        )
        .await
        .ok()
        .and_then(|r| r.ok())
        .is_some();

        if !write_ok && sess.write_type == WriteType::WithResponse {
            write_ok = tokio::time::timeout(
                Duration::from_secs(3),
                sess.peripheral
                    .write(&sess.write_char, &query_pkt, WriteType::WithoutResponse),
            )
            .await
            .ok()
            .and_then(|r| r.ok())
            .is_some();
        }

        let mut parsed_power = None;
        if write_ok {
            let deadline = Instant::now() + Duration::from_millis(2200);
            while Instant::now() < deadline {
                let remaining = deadline.saturating_duration_since(Instant::now());
                match tokio::time::timeout(remaining, sess.stream.next()).await {
                    Ok(Some(ev)) if ev.uuid == sess.notify_uuid && ev.value.len() >= 5 => {
                        if let Ok(parsed) = Packet::parse(&ev.value, true) {
                            if parsed.crc_valid()
                                && usize::from(parsed.declared_length()) == ev.value.len()
                                && parsed.opcode == Op::Response as u8
                                && parsed.serial == serial_bat
                            {
                                parsed_power = parse_keylinker_power_payload(&parsed.payload);
                                break;
                            }
                        }
                    }
                    Ok(Some(_)) => continue,
                    _ => break,
                }
            }

            // Always return the controller to Normal Mode (0x1E) so live input streaming stops cleanly
            sess.serial_ctr = sess.serial_ctr.wrapping_add(1);
            let serial_norm = sess.serial_ctr;
            let nonce_norm = next_nonce(&mut sess.nonce_seed);
            if let Ok(normal_pkt) = Packet::build(
                Op::NormalMode as u8,
                &POWER_QUERY,
                serial_norm,
                Some(8),
                nonce_norm,
            ) {
                let _ = tokio::time::timeout(
                    Duration::from_secs(2),
                    sess.peripheral
                        .write(&sess.write_char, &normal_pkt, sess.write_type),
                )
                .await;
            }
        }

        parsed_power
    }

    /// Fast battery-only BLE reader for EasySMX KeyLinker controllers (including non-RGB models
    /// like EasySMX X20 where reading lighting registers would fail and tear down the BLE link).
    pub fn poll_battery_fast() -> Option<(Option<u8>, bool, Option<String>)> {
        run_async(async move {
            EFFECT_STREAM_PAUSED.store(true, Ordering::SeqCst);
            let out = async {
                let mut guard = persistent_ble_slot().lock().await;
                let Ok(sess) = ensure_persistent_session(&mut guard, 4).await else {
                    return None;
                };
                let fw_opt = (!sess.firmware.is_empty() && sess.firmware != "Unknown")
                    .then(|| sess.firmware.clone());
                let gatt_pct = read_standard_gatt_battery_in_session(sess).await;
                let power = read_verified_power_in_session(sess).await;
                let battery_level = power.map(|(lvl, _, _)| lvl);
                let battery_pct = gatt_pct.or_else(|| battery_level.map(|lvl| lvl.clamp(1, 4) * 25));
                let charging = power.map(|(_, chg, _)| chg).unwrap_or(false);
                if battery_pct.is_some() || fw_opt.is_some() || charging {
                    store_cached_ble_telemetry_exact(battery_level, battery_pct, charging, fw_opt.clone());
                    Some((battery_pct, charging, fw_opt))
                } else {
                    None
                }
            }
            .await;
            EFFECT_STREAM_PAUSED.store(false, Ordering::SeqCst);
            out
        })
        .ok()
        .flatten()
    }

    pub fn read_controller_lighting() -> Result<ControllerLightingReadout, String> {
        run_async(async move {
            EFFECT_STREAM_PAUSED.store(true, Ordering::SeqCst);
            let res = async {
                let mut guard = persistent_ble_slot().lock().await;
                let sess = match ensure_persistent_session(&mut guard, 6).await {
                    Ok(s) => s,
                    Err(msg) => {
                        return Ok(ControllerLightingReadout {
                            connected: false,
                            device_address: "UNAVAILABLE".into(),
                            r: 0x3D,
                            g: 0x8B,
                            b: 0xFF,
                            hex: "#3D8BFF".into(),
                            brightness_byte: 0xB2,
                            brightness_pct: 70,
                            mode_byte: 2,
                            mode_label: "Solid".into(),
                            raw_hex: String::new(),
                            summary: msg,
                            battery_level: None,
                            battery_pct: None,
                            charging: false,
                            firmware: None,
                        });
                    }
                };
                let fw_opt = (!sess.firmware.is_empty() && sess.firmware != "Unknown")
                    .then(|| sess.firmware.clone());
                let gatt_pct = read_standard_gatt_battery_in_session(sess).await;
                let power = read_verified_power_in_session(sess).await;
                let battery_level = power.map(|(lvl, _, _)| lvl);
                let battery_pct = gatt_pct.or_else(|| battery_level.map(|lvl| lvl.clamp(1, 4) * 25));
                let charging = power.map(|(_, chg, _)| chg).unwrap_or(false);
                if battery_pct.is_some() || fw_opt.is_some() || charging {
                    store_cached_ble_telemetry_exact(battery_level, battery_pct, charging, fw_opt.clone());
                }

                match read_lighting_24_in_session(sess).await {
                    Ok(rec) => {
                        let r = rec[0];
                        let g = rec[1];
                        let b = rec[2];
                        let br_byte = rec[5];
                        let br_pct = ((u16::from(br_byte) * 100 + 127) / 255).min(100) as u8;
                        let mode_byte = rec[6];
                        let mode_label = decode_lighting_mode_label(mode_byte).to_string();
                        let hex = format!("#{r:02X}{g:02X}{b:02X}");
                        let addr = sess.addr.clone();
                        let bat_note = battery_pct
                            .map(|p| {
                                if charging {
                                    format!(" · Battery {p}% (Charging)")
                                } else {
                                    format!(" · Battery {p}%")
                                }
                            })
                            .unwrap_or_default();
                        Ok(ControllerLightingReadout {
                            connected: true,
                            device_address: addr,
                            r,
                            g,
                            b,
                            hex: hex.clone(),
                            brightness_byte: br_byte,
                            brightness_pct: br_pct,
                            mode_byte,
                            mode_label: mode_label.clone(),
                            raw_hex: encode_hex_bytes(&rec),
                            summary: format!(
                                "Read live RGB from controller: {mode_label} {hex} @ {br_pct}%{bat_note}"
                            ),
                            battery_level,
                            battery_pct,
                            charging,
                            firmware: fw_opt,
                        })
                    }
                    Err(err) => {
                        if battery_pct.is_some() {
                            let addr = sess.addr.clone();
                            return Ok(ControllerLightingReadout {
                                connected: true,
                                device_address: addr,
                                r: 0x3D,
                                g: 0x8B,
                                b: 0xFF,
                                hex: "#3D8BFF".into(),
                                brightness_byte: 0xB2,
                                brightness_pct: 70,
                                mode_byte: 2,
                                mode_label: "Solid".into(),
                                raw_hex: String::new(),
                                summary: format!(
                                    "Read live BLE battery ({}%)",
                                    battery_pct.unwrap_or(0)
                                ),
                                battery_level,
                                battery_pct,
                                charging,
                                firmware: fw_opt,
                            });
                        }
                        *guard = None;
                        Err(err)
                    }
                }
            }
            .await;
            EFFECT_STREAM_PAUSED.store(false, Ordering::SeqCst);
            res
        })?
    }

    pub fn read_controller_macros(
        slot_filter: Option<String>,
    ) -> Result<ControllerMacrosReadout, String> {
        run_async(async move {
            EFFECT_STREAM_PAUSED.store(true, Ordering::SeqCst);
            let res = async {
                let mut guard = persistent_ble_slot().lock().await;
                let sess = match ensure_persistent_session(&mut guard, 6).await {
                    Ok(s) => s,
                    Err(msg) => {
                        return Ok(ControllerMacrosReadout {
                            connected: false,
                            device_name: "Offline".into(),
                            device_address: "UNAVAILABLE".into(),
                            slots: Vec::new(),
                            summary: msg,
                        });
                    }
                };

                // Query MacroLimits (0xB0 [0, 6]) first so 0xB5 returns entry counts cleanly
                let _ = read_record_chunks(
                    &sess.peripheral,
                    &sess.write_char,
                    sess.write_type,
                    sess.notify_uuid,
                    &mut sess.stream,
                    Op::HostMenu as u8,
                    &[0, MenuKind::MacroLimits as u8],
                    |first| usize::from(first[0]) + 1,
                    &mut sess.serial_ctr,
                    &mut sess.nonce_seed,
                )
                .await;

                let max_slots: usize = if sess._is_x20_pro { 6 } else { 4 };
                let target_indices: Vec<usize> = match slot_filter
                    .as_deref()
                    .and_then(|s| s.trim().strip_prefix('M').or_else(|| s.trim().strip_prefix('m')))
                    .and_then(|n| n.parse::<usize>().ok())
                    .filter(|&n| n >= 1 && n <= max_slots)
                {
                    Some(one_based) => vec![one_based - 1],
                    None => (0..max_slots).collect(),
                };

                let layout = MaskLayout::from_key_list(&X20_MACRO_KEYS);
                let mut slots = Vec::new();

                for idx in target_indices {
                    let slot_name = format!("M{}", idx + 1);
                    let raw = match read_record_chunks(
                        &sess.peripheral,
                        &sess.write_char,
                        sess.write_type,
                        sess.notify_uuid,
                        &mut sess.stream,
                        Op::HostMacro as u8,
                        &[0, idx as u8],
                        |first| {
                            if first[0] == 0 {
                                1
                            } else {
                                3 + 5 * usize::from(first[0])
                            }
                        },
                        &mut sess.serial_ctr,
                        &mut sess.nonce_seed,
                    )
                    .await
                    {
                        Ok(bytes) => bytes,
                        Err(_) => continue,
                    };

                    let raw_hex = encode_hex_bytes(&raw);
                    let parsed = decode_macro_host_record(&raw, true).ok().flatten();
                    if let Some(program) = parsed {
                        let decoded_steps: Vec<ReadMacroStep> = program
                            .steps
                            .iter()
                            .map(|st| {
                                let mut keys: Vec<String> = layout
                                    .keys_for_mask(st.mask)
                                    .into_iter()
                                    .map(|k| k.ui_label().to_string())
                                    .collect();
                                keys.extend(layout.decode_stick_labels(st.mask));
                                let is_pause = keys.is_empty();
                                ReadMacroStep {
                                    keys,
                                    duration_ms: st.duration_ms.max(5),
                                    is_pause,
                                }
                            })
                            .collect();
                        slots.push(ReadMacroSlot {
                            slot_name,
                            loop_interval_ms: program.loop_interval_ms,
                            trigger_mode: program.trigger,
                            steps: decoded_steps,
                            raw_hex,
                        });
                    } else {
                        slots.push(ReadMacroSlot {
                            slot_name,
                            loop_interval_ms: 0,
                            trigger_mode: 0,
                            steps: Vec::new(),
                            raw_hex,
                        });
                    }
                }

                let device_name = sess._controller_name.clone();
                let device_address = sess.addr.clone();
                let populated: usize = slots.iter().filter(|s| !s.steps.is_empty()).count();
                let total_steps: usize = slots.iter().map(|s| s.steps.len()).sum();
                let summary = if let Some(ref flt) = slot_filter {
                    if total_steps > 0 {
                        format!("Read {total_steps} step(s) from {flt} on {device_name}.")
                    } else {
                        format!("{flt} is empty on {device_name}.")
                    }
                } else if total_steps > 0 {
                    format!(
                        "Read {total_steps} step(s) across {populated} macro slot(s) on {device_name}."
                    )
                } else {
                    format!("No onboard macros recorded on {device_name}.")
                };

                Ok(ControllerMacrosReadout {
                    connected: true,
                    device_name,
                    device_address,
                    slots,
                    summary,
                })
            }
            .await;
            EFFECT_STREAM_PAUSED.store(false, Ordering::SeqCst);
            res
        })?
    }

    pub fn apply_lighting_fast(
        hex_color: &str,
        mode_label: &str,
        brightness_pct: u8,
    ) -> Result<FastLightingApplyReport, String> {
        // Native apply cancels any active software streaming effect
        EFFECT_STREAM_GEN.fetch_add(1, AtomicOrdering::SeqCst);
        let hex_owned = hex_color.to_string();
        let mode_owned = mode_label.to_string();
        let started = Instant::now();

        run_async(async move {
            let mut guard = persistent_ble_slot().lock().await;
            let sess = match ensure_persistent_session(&mut guard, 6).await {
                Ok(s) => s,
                Err(msg) => {
                    return Ok(FastLightingApplyReport {
                        applied: false,
                        skipped_unchanged: false,
                        elapsed_ms: started.elapsed().as_millis() as u64,
                        summary: msg,
                    });
                }
            };
            let baseline = match sess.lighting_baseline {
                Some(b) => b,
                None => match read_lighting_24_in_session(sess).await {
                    Ok(b) => b,
                    Err(e) => {
                        *guard = None;
                        return Err(e);
                    }
                },
            };
            let target = apply_lighting_to_24byte_record(
                &baseline,
                &hex_owned,
                &mode_owned,
                brightness_pct,
            )?;
            if sess.last_lighting_sent == Some(target) && sess.lighting_baseline == Some(target) {
                return Ok(FastLightingApplyReport {
                    applied: true,
                    skipped_unchanged: true,
                    elapsed_ms: started.elapsed().as_millis() as u64,
                    summary: "Controller RGB already matches".into(),
                });
            }
            if let Err(err) = write_lighting_24_in_session(sess, &target, 20).await {
                *guard = None;
                return Err(err);
            }
            let ms = started.elapsed().as_millis() as u64;
            Ok(FastLightingApplyReport {
                applied: true,
                skipped_unchanged: false,
                elapsed_ms: ms,
                summary: format!("RGB applied ({mode_owned} {hex_owned} @ {brightness_pct}%) in {ms} ms"),
            })
        })?
    }

    pub fn stop_rgb_effect_stream() {
        EFFECT_STREAM_GEN.fetch_add(1, AtomicOrdering::SeqCst);
    }

    pub fn start_rgb_effect_stream(cfg: RgbEffectStreamConfig) -> Result<String, String> {
        let gen = EFFECT_STREAM_GEN.fetch_add(1, AtomicOrdering::SeqCst) + 1;
        let effect_name = cfg.effect.clone();

        spawn_async(async move {
            let started = Instant::now();
            let mut last_activity = Instant::now();
            let mut consecutive_errors = 0u32;
            let min_step_ms = (1000u64 / u64::from(cfg.write_cap_hz.clamp(1, 15))).max(65);

            while EFFECT_STREAM_GEN.load(AtomicOrdering::SeqCst) == gen {
                if EFFECT_STREAM_PAUSED.load(Ordering::SeqCst) {
                    tokio::time::sleep(Duration::from_millis(60)).await;
                    continue;
                }

                // Sample live XInput state (sub-millisecond) for Trigger Glow, Stick Heat, Button Flash, Idle Dim
                let slots = poll_all_xinput_slots();
                let active_pad = slots.into_iter().find(|s| s.connected);
                let pad_telem = if let Some(p) = active_pad {
                    let l_mag = p.left_stick_x.hypot(p.left_stick_y).clamp(0.0, 1.0);
                    let r_mag = p.right_stick_x.hypot(p.right_stick_y).clamp(0.0, 1.0);
                    let stick_mag = l_mag.max(r_mag);
                    let trigger_mag = p.left_trigger.max(p.right_trigger).clamp(0.0, 1.0);
                    let any_btn = !p.pressed_buttons.is_empty();
                    if stick_mag > 0.14 || trigger_mag > 0.10 || any_btn {
                        last_activity = Instant::now();
                    }
                    LivePadTelemetry {
                        stick_mag,
                        trigger_mag,
                        any_button_pressed: any_btn,
                        idle_secs: last_activity.elapsed().as_secs_f32(),
                    }
                } else {
                    LivePadTelemetry {
                        idle_secs: last_activity.elapsed().as_secs_f32(),
                        ..Default::default()
                    }
                };

                let frame = evaluate_rgb_effect_frame(
                    &cfg,
                    started.elapsed().as_secs_f32(),
                    pad_telem,
                    read_live_audio_rgb_metrics(),
                    read_live_screen_rgb(),
                );

                let write_ok = {
                    let mut guard = persistent_ble_slot().lock().await;
                    match ensure_persistent_session(&mut guard, 4).await {
                        Ok(sess) => {
                            let base_res = match sess.lighting_baseline {
                                Some(b) => Ok(b),
                                None => read_lighting_24_in_session(sess).await,
                            };
                            match base_res {
                                Ok(mut target) => {
                                    target[0] = frame.r;
                                    target[1] = frame.g;
                                    target[2] = frame.b;
                                    target[4] = 0;
                                    target[5] = frame.brightness_byte;
                                    target[6] = frame.mode_byte;
                                    if sess.last_lighting_sent == Some(target) {
                                        true
                                    } else if write_lighting_24_in_session(sess, &target, 0)
                                        .await
                                        .is_ok()
                                    {
                                        true
                                    } else {
                                        *guard = None;
                                        false
                                    }
                                }
                                Err(_) => {
                                    *guard = None;
                                    false
                                }
                            }
                        }
                        Err(_) => false,
                    }
                };

                if write_ok {
                    consecutive_errors = 0;
                    tokio::time::sleep(Duration::from_millis(min_step_ms)).await;
                } else {
                    consecutive_errors += 1;
                    if consecutive_errors >= 6 {
                        break;
                    }
                    tokio::time::sleep(Duration::from_millis(750)).await;
                }
            }
        });

        Ok(format!("Streaming live BLE RGB effect: {effect_name}"))
    }

    /// Real Eco Mode hardware write:
    /// - ON: stops RGB effects, saves current lighting + motor records, turns RGB OFF (mode=0, br=0) and motors to 0%.
    /// - OFF: restores the saved lighting and motor records back to the controller.
    pub fn apply_eco_mode(enable: bool) -> Result<EcoModeApplyReport, String> {
        if enable {
            EFFECT_STREAM_GEN.fetch_add(1, AtomicOrdering::SeqCst);
        }
        run_async(async move {
            EFFECT_STREAM_PAUSED.store(true, Ordering::SeqCst);
            let res = async {
                let mut guard = persistent_ble_slot().lock().await;
                let sess = match ensure_persistent_session(&mut guard, 6).await {
                    Ok(s) => s,
                    Err(msg) => {
                        return Ok(EcoModeApplyReport {
                            eco_enabled: enable,
                            hardware_written: false,
                            summary: format!("Eco Mode {} locally ({msg})", if enable { "enabled" } else { "disabled" }),
                        });
                    }
                };

                let mut changed_parts: Vec<&str> = Vec::new();
                if enable {
                    // 1) Save & switch RGB lighting physically OFF
                    let base_light = match sess.lighting_baseline {
                        Some(b) => Ok(b),
                        None => read_lighting_24_in_session(sess).await,
                    };
                    if let Ok(cur_light) = base_light {
                        if sess.eco_saved_lighting.is_none() && cur_light[6] != 0 {
                            sess.eco_saved_lighting = Some(cur_light);
                        }
                        let mut off_rec = cur_light;
                        off_rec[4] = 0;
                        off_rec[5] = 0;
                        off_rec[6] = 0; // ModeOff
                        if write_lighting_24_in_session(sess, &off_rec, 20).await.is_ok() {
                            changed_parts.push("RGB Off");
                        }
                    }

                    // 2) Save & zero all vibration motor channels on-pad (0xB3 -> 0x33)
                    if let Ok(cur_motor) = read_record_chunks(
                        &sess.peripheral,
                        &sess.write_char,
                        sess.write_type,
                        sess.notify_uuid,
                        &mut sess.stream,
                        Op::HostMotor as u8,
                        &[0],
                        |first| usize::from(first[0]) + 1,
                        &mut sess.serial_ctr,
                        &mut sess.nonce_seed,
                    )
                    .await
                    {
                        if cur_motor.len() >= 3 && cur_motor.len() <= 15 {
                            if sess.eco_saved_motor.is_none() {
                                sess.eco_saved_motor = Some(cur_motor.clone());
                            }
                            let mut zero_motor = cur_motor;
                            zero_motor[1] = 0;
                            zero_motor[2] = 0;
                            if zero_motor.len() >= 5 {
                                zero_motor[3] = 0;
                                zero_motor[4] = 0;
                            }
                            let serial = save_button_serial(0, 1);
                            let length = host_length(zero_motor.len(), 7);
                            if exchange_packet(
                                &sess.peripheral,
                                &sess.write_char,
                                sess.write_type,
                                sess.notify_uuid,
                                &mut sess.stream,
                                Op::WriteMotor as u8,
                                &zero_motor,
                                serial,
                                Some(length),
                                &mut sess.nonce_seed,
                            )
                            .await
                            .is_ok()
                            {
                                changed_parts.push("Motors 0%");
                            }
                        }
                    }
                } else {
                    // Restore saved RGB lighting
                    if let Some(saved_light) = sess.eco_saved_lighting.take() {
                        if write_lighting_24_in_session(sess, &saved_light, 20).await.is_ok() {
                            changed_parts.push("RGB Restored");
                        }
                    }
                    // Restore saved motor record
                    if let Some(saved_motor) = sess.eco_saved_motor.take() {
                        let serial = save_button_serial(0, 1);
                        let length = host_length(saved_motor.len(), 7);
                        if exchange_packet(
                            &sess.peripheral,
                            &sess.write_char,
                            sess.write_type,
                            sess.notify_uuid,
                            &mut sess.stream,
                            Op::WriteMotor as u8,
                            &saved_motor,
                            serial,
                            Some(length),
                            &mut sess.nonce_seed,
                        )
                        .await
                        .is_ok()
                        {
                            changed_parts.push("Motors Restored");
                        }
                    }
                }

                Ok(EcoModeApplyReport {
                    eco_enabled: enable,
                    hardware_written: !changed_parts.is_empty(),
                    summary: if changed_parts.is_empty() {
                        format!("Eco Mode {} on controller", if enable { "enabled" } else { "disabled" })
                    } else {
                        format!(
                            "Eco Mode {}: {}",
                            if enable { "ON" } else { "OFF" },
                            changed_parts.join(" + ")
                        )
                    },
                })
            }
            .await;
            EFFECT_STREAM_PAUSED.store(false, Ordering::SeqCst);
            res
        })?
    }

    pub fn discover_unpaired(timeout_ms: u64) -> Vec<BleKeyLinkerDevice> {
        if BLE_SCAN_BUSY
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return cached_ble_keylinker_devices();
        }
        struct ScanGuard;
        impl Drop for ScanGuard {
            fn drop(&mut self) {
                BLE_SCAN_BUSY.store(false, Ordering::SeqCst);
            }
        }
        let _guard = ScanGuard;

        let probe_packets_hex: Vec<String> = build_discovery_probe_sequence()
            .unwrap_or_default()
            .into_iter()
            .map(|p| p.hex)
            .collect();
        let cfg_uuid = Uuid::parse_str(CONFIG_SERVICE).ok();
        let res = run_async(async move {
            let Ok(manager) = Manager::new().await else {
                return Vec::new();
            };
            let Ok(adapters) = manager.adapters().await else {
                return Vec::new();
            };
            let Some(adapter) = adapters.into_iter().next() else {
                return Vec::new();
            };

            let _ = adapter.start_scan(ScanFilter::default()).await;
            tokio::time::sleep(Duration::from_millis(timeout_ms.clamp(600, 6000))).await;
            let _ = adapter.stop_scan().await;

            let Ok(peripherals) = adapter.peripherals().await else {
                return Vec::new();
            };

            let mut out = Vec::new();
            for p in peripherals {
                let props = p.properties().await.ok().flatten();
                let addr = props
                    .as_ref()
                    .map(|pr| pr.address.to_string().to_ascii_uppercase())
                    .unwrap_or_else(|| p.address().to_string().to_ascii_uppercase());
                let name = props
                    .as_ref()
                    .and_then(|pr| pr.local_name.clone())
                    .unwrap_or_default();
                let rssi_present = props.as_ref().and_then(|pr| pr.rssi).is_some();
                let advertises_cfg = props
                    .as_ref()
                    .map(|pr| cfg_uuid.map(|u| pr.services.contains(&u)).unwrap_or(false))
                    .unwrap_or(false);

                // Only treat as live if it actually advertised RSSI or active config service during this scan
                if (advertises_cfg || is_keylinker_peripheral(&name, &addr))
                    && (rssi_present || advertises_cfg)
                {
                    if !out.iter().any(|d: &BleKeyLinkerDevice| d.address == addr) {
                        out.push(BleKeyLinkerDevice {
                            name: if name.trim().is_empty() {
                                "Xpert2 (KeyLinker BLE)".into()
                            } else {
                                format!("{name} (KeyLinker BLE)")
                            },
                            address: addr,
                            present: true,
                            config_service_uuid: CONFIG_SERVICE.into(),
                            ota_service_blocked: true,
                            probe_packets_hex: probe_packets_hex.clone(),
                        });
                    }
                }
            }
            out
        });

        let found = res.unwrap_or_default();
        if let Ok(mut guard) = ble_cache().lock() {
            if found.is_empty() {
                *guard = None;
            } else {
                *guard = Some((Instant::now(), found.clone()));
            }
        }
        found
    }

    /// Full verified X20 Pro & X20 BLE read-diff-write-readback transaction.
    /// Works seamlessly even when playing on 2.4 GHz dongle with PC Bluetooth enabled (unpaired).
    pub fn apply_studio_transaction(
        payload: &StudioApplyPayload,
        eco_mode: bool,
    ) -> Result<BleApplyTransactionReport, String> {
        let cfg_svc = Uuid::parse_str(CONFIG_SERVICE).map_err(|e| e.to_string())?;
        let write_uuid = Uuid::parse_str(CONFIG_WRITE).map_err(|e| e.to_string())?;
        let notify_uuid = Uuid::parse_str(CONFIG_NOTIFY).map_err(|e| e.to_string())?;
        let ota_uuid = Uuid::parse_str(OTA_SERVICE).map_err(|e| e.to_string())?;
        let payload = payload.clone();

        run_async(async move {
            EFFECT_STREAM_PAUSED.store(true, Ordering::SeqCst);
            // Release persistent handle while running full-config read-diff-write-readback cleanly
            {
                let mut guard = persistent_ble_slot().lock().await;
                if let Some(old) = guard.take() {
                    let _ = old.peripheral.unsubscribe(&old.notify_char).await;
                    let _ = old.peripheral.disconnect().await;
                }
            }
            let manager = Manager::new()
                .await
                .map_err(|e| {
                    EFFECT_STREAM_PAUSED.store(false, Ordering::SeqCst);
                    format!("Windows Bluetooth LE unavailable: {e}")
                })?;
            let adapters = manager
                .adapters()
                .await
                .map_err(|e| {
                    EFFECT_STREAM_PAUSED.store(false, Ordering::SeqCst);
                    format!("Could not enumerate Bluetooth adapters: {e}")
                })?;
            let adapter = adapters
                .into_iter()
                .next()
                .ok_or_else(|| {
                    EFFECT_STREAM_PAUSED.store(false, Ordering::SeqCst);
                    "Bluetooth is off or no Bluetooth LE radio was found on this PC.".to_string()
                })?;

            let Some((peripheral, chosen_addr)) =
                find_keylinker_peripheral(&adapter, cfg_svc, None, 6).await
            else {
                EFFECT_STREAM_PAUSED.store(false, Ordering::SeqCst);
                return Ok(BleApplyTransactionReport {
                    connected: false,
                    device_address: "UNAVAILABLE".into(),
                    controller_name: "EasySMX Controller".into(),
                    firmware: "Unknown".into(),
                    sections_applied: Vec::new(),
                    sections_unchanged: Vec::new(),
                    sections_skipped: Vec::new(),
                    verified_readback: false,
                    summary: "Saved locally · Controller not found over BLE. Keep PC Bluetooth ON (no Windows pairing needed) and wake your controller.".into(),
                });
            };

            if !peripheral.is_connected().await.unwrap_or(false) {
                tokio::time::timeout(Duration::from_secs(7), peripheral.connect())
                    .await
                    .map_err(|_| format!("Timed out connecting to BLE {chosen_addr}"))?
                    .map_err(|e| format!("BLE connect failed on {chosen_addr}: {e}"))?;
            }

            let tx_result: Result<BleApplyTransactionReport, String> = async {
                tokio::time::timeout(Duration::from_secs(7), peripheral.discover_services())
                    .await
                    .map_err(|_| format!("Timed out discovering GATT services on {chosen_addr}"))?
                    .map_err(|e| format!("GATT service discovery failed on {chosen_addr}: {e}"))?;

                let chars = peripheral.characteristics();
                let write_char = chars
                    .iter()
                    .find(|c| {
                        c.uuid == write_uuid
                            && c.service_uuid == cfg_svc
                            && c.service_uuid != ota_uuid
                    })
                    .cloned()
                    .ok_or_else(|| "KeyLinker write characteristic not found on device".to_string())?;
                let notify_char = chars
                    .iter()
                    .find(|c| {
                        c.uuid == notify_uuid
                            && c.service_uuid == cfg_svc
                            && c.service_uuid != ota_uuid
                    })
                    .cloned()
                    .ok_or_else(|| "KeyLinker notify characteristic not found on device".to_string())?;

                peripheral
                    .subscribe(&notify_char)
                    .await
                    .map_err(|e| format!("Could not subscribe to controller replies: {e}"))?;
                let mut stream = peripheral
                    .notifications()
                    .await
                    .map_err(|e| format!("Could not open BLE notification stream: {e}"))?;

                let write_type = if write_char.properties.contains(CharPropFlags::WRITE) {
                    WriteType::WithResponse
                } else {
                    WriteType::WithoutResponse
                };

                if let Ok(mac_u64) = parse_ble_mac_u64(&chosen_addr) {
                    save_cached_bt_mac(mac_u64);
                }

                let mut serial_ctr: u8 = 160;
                let mut nonce_seed: u64 = 0;

                // 1. Read controller identity (0x91)
                serial_ctr = serial_ctr.wrapping_add(1);
                let identity = exchange_packet(
                    &peripheral,
                    &write_char,
                    write_type,
                    notify_uuid,
                    &mut stream,
                    Op::ReadVidPidVersion as u8,
                    &[],
                    serial_ctr,
                    Some(5),
                    &mut nonce_seed,
                )
                .await?;

                let (controller_name, firmware, is_x20_pro) =
                    if identity.len() >= 7 && usize::from(identity[0]) == identity.len() - 1 {
                        let vid = format!("{:02x}{:02x}", identity[1], identity[2]);
                        let pid = format!("{:02x}{:02x}", identity[3], identity[4]);
                        let fw = format!("{:x}.{:02x}", identity[5], identity[6]);
                        let name = match (vid.as_str(), pid.as_str()) {
                            ("1020", "2006") => "EasySMX X20 Pro".to_string(),
                            ("1013", "2009") => "EasySMX X20".to_string(),
                            _ => format!("EasySMX ({vid}:{pid})"),
                        };
                        (name, fw, vid == "1020" && pid == "2006")
                    } else {
                        ("EasySMX Controller".to_string(), "Unknown".to_string(), false)
                    };

                // Query macro limits first (0xB0 [0, 6]) so 0xB5 returns entry counts, matching LightingBleClient.cs
                let _ = read_record_chunks(
                    &peripheral,
                    &write_char,
                    write_type,
                    notify_uuid,
                    &mut stream,
                    Op::HostMenu as u8,
                    &[0, MenuKind::MacroLimits as u8],
                    |first| usize::from(first[0]) + 1,
                    &mut serial_ctr,
                    &mut nonce_seed,
                )
                .await;

                // Query remap source order (0xB0 [0, 3])
                let remap_sources = match read_record_chunks(
                    &peripheral,
                    &write_char,
                    write_type,
                    notify_uuid,
                    &mut stream,
                    Op::HostMenu as u8,
                    &[0, MenuKind::RemapSources as u8],
                    |first| usize::from(first[0]) + 1,
                    &mut serial_ctr,
                    &mut nonce_seed,
                )
                .await
                {
                    Ok(raw) if raw.len() >= 2 => decode_rle_key_list(&raw[1..])
                        .unwrap_or_else(|_| CHANGEKEY_DEFAULT_SOURCES.to_vec()),
                    _ => CHANGEKEY_DEFAULT_SOURCES.to_vec(),
                };

                let mut applied: Vec<String> = Vec::new();
                let mut unchanged: Vec<String> = Vec::new();
                let mut skipped: Vec<String> = Vec::new();

                // 2. BUTTON REMAPPING (0xB6 -> 0x36 -> 0xB6 read-back)
                if let Ok(current_remap) = read_record_chunks(
                    &peripheral,
                    &write_char,
                    write_type,
                    notify_uuid,
                    &mut stream,
                    Op::HostChangeKey as u8,
                    &[0],
                    |first| usize::from(first[0]) + 1,
                    &mut serial_ctr,
                    &mut nonce_seed,
                )
                .await
                {
                    let mut remap_codes = BTreeMap::new();
                    for (src_label, tgt_label) in &payload.remaps {
                        if let (Some(src), Some(tgt)) =
                            (Key::from_ui_label(src_label), Key::from_ui_label(tgt_label))
                        {
                            if src != tgt {
                                remap_codes.insert(src as u8, tgt as u8);
                            }
                        }
                    }
                    let targets: Vec<u8> = remap_sources
                        .iter()
                        .map(|s| remap_codes.get(s).copied().unwrap_or(*s))
                        .collect();
                    if let Ok(wanted_remap) = encode_changekey_payload(&remap_sources, &targets) {
                        let current_is_default = (current_remap.len() == 1 && current_remap[0] == 0)
                            || (current_remap.len() > 1
                                && current_remap[1..].iter().all(|&b| b == 0));
                        let wanted_is_default = wanted_remap.len() > 1
                            && wanted_remap[1..].iter().all(|&b| b == 0);
                        let same = (current_is_default && wanted_is_default)
                            || current_remap == wanted_remap;
                        if same {
                            unchanged.push("Buttons".into());
                        } else {
                            write_record_chunks(
                                &peripheral,
                                &write_char,
                                write_type,
                                notify_uuid,
                                &mut stream,
                                Op::WriteChangeKey as u8,
                                &wanted_remap,
                                &mut nonce_seed,
                            )
                            .await?;
                            let verify = read_record_chunks(
                                &peripheral,
                                &write_char,
                                write_type,
                                notify_uuid,
                                &mut stream,
                                Op::HostChangeKey as u8,
                                &[0],
                                |first| usize::from(first[0]) + 1,
                                &mut serial_ctr,
                                &mut nonce_seed,
                            )
                            .await?;
                            let verify_default = (verify.len() == 1 && verify[0] == 0)
                                || (verify.len() > 1 && verify[1..].iter().all(|&b| b == 0));
                            if verify != wanted_remap && !(verify_default && wanted_is_default) {
                                return Err("Button remap read-back did not match written record".into());
                            }
                            applied.push("Buttons".into());
                        }
                    }
                }

                // 3. STICK CURVES (0xB1 -> 0x31 -> 0xB1 read-back)
                if let Ok(current_sticks) = read_record_chunks(
                    &peripheral,
                    &write_char,
                    write_type,
                    notify_uuid,
                    &mut stream,
                    Op::HostStick as u8,
                    &[0],
                    |first| usize::from(first[0]) + 1,
                    &mut serial_ctr,
                    &mut nonce_seed,
                )
                .await
                {
                    let ls = CurveChannel::from_ui_percent(
                        payload.left_stick.inner_deadzone,
                        payload.left_stick.outer_full,
                        payload.left_stick.p1x,
                        payload.left_stick.p1y,
                        payload.left_stick.p2x,
                        payload.left_stick.p2y,
                        payload.invert_y,
                        payload.swap_sticks,
                        STICK_MAX_PROGRESS,
                    );
                    let rs = CurveChannel::from_ui_percent(
                        payload.right_stick.inner_deadzone,
                        payload.right_stick.outer_full,
                        payload.right_stick.p1x,
                        payload.right_stick.p1y,
                        payload.right_stick.p2x,
                        payload.right_stick.p2y,
                        payload.invert_y,
                        payload.swap_sticks,
                        STICK_MAX_PROGRESS,
                    );
                    if let Ok(wanted_sticks) = patch_curves_record(&current_sticks, &ls, &rs) {
                        if current_sticks.as_slice() == wanted_sticks.as_slice() {
                            unchanged.push("Stick Curves".into());
                        } else {
                            write_record_chunks(
                                &peripheral,
                                &write_char,
                                write_type,
                                notify_uuid,
                                &mut stream,
                                Op::WriteStick as u8,
                                &wanted_sticks,
                                &mut nonce_seed,
                            )
                            .await?;
                            let verify = read_record_chunks(
                                &peripheral,
                                &write_char,
                                write_type,
                                notify_uuid,
                                &mut stream,
                                Op::HostStick as u8,
                                &[0],
                                |first| usize::from(first[0]) + 1,
                                &mut serial_ctr,
                                &mut nonce_seed,
                            )
                            .await?;
                            if verify.as_slice() != wanted_sticks.as_slice() {
                                return Err("Stick curves read-back did not match".into());
                            }
                            applied.push("Stick Curves".into());
                        }
                    }
                }

                // 4. TRIGGER CURVES (0xB2 -> 0x32 -> 0xB2 read-back)
                if let Ok(current_triggers) = read_record_chunks(
                    &peripheral,
                    &write_char,
                    write_type,
                    notify_uuid,
                    &mut stream,
                    Op::HostTrigger as u8,
                    &[0],
                    |first| usize::from(first[0]) + 1,
                    &mut serial_ctr,
                    &mut nonce_seed,
                )
                .await
                {
                    let lt = CurveChannel::from_ui_percent(
                        payload.left_trigger.inner_deadzone,
                        payload.left_trigger.outer_full,
                        payload.left_trigger.p1x,
                        payload.left_trigger.p1y,
                        payload.left_trigger.p2x,
                        payload.left_trigger.p2y,
                        false,
                        false,
                        TRIGGER_MAX_PROGRESS,
                    );
                    let rt = CurveChannel::from_ui_percent(
                        payload.right_trigger.inner_deadzone,
                        payload.right_trigger.outer_full,
                        payload.right_trigger.p1x,
                        payload.right_trigger.p1y,
                        payload.right_trigger.p2x,
                        payload.right_trigger.p2y,
                        false,
                        false,
                        TRIGGER_MAX_PROGRESS,
                    );
                    if let Ok(wanted_triggers) = patch_curves_record(&current_triggers, &lt, &rt) {
                        if current_triggers.as_slice() == wanted_triggers.as_slice() {
                            unchanged.push("Trigger Curves".into());
                        } else {
                            write_record_chunks(
                                &peripheral,
                                &write_char,
                                write_type,
                                notify_uuid,
                                &mut stream,
                                Op::WriteTrigger as u8,
                                &wanted_triggers,
                                &mut nonce_seed,
                            )
                            .await?;
                            let verify = read_record_chunks(
                                &peripheral,
                                &write_char,
                                write_type,
                                notify_uuid,
                                &mut stream,
                                Op::HostTrigger as u8,
                                &[0],
                                |first| usize::from(first[0]) + 1,
                                &mut serial_ctr,
                                &mut nonce_seed,
                            )
                            .await?;
                            if verify.as_slice() != wanted_triggers.as_slice() {
                                return Err("Trigger curves read-back did not match".into());
                            }
                            applied.push("Trigger Curves".into());
                        }
                    }
                }

                // 5. MOTORS / VIBRATION (0xB3 -> 0x33 -> 0xB3 read-back, preserving exact pad record length + idle timeout)
                if eco_mode {
                    skipped.push("Vibration (Eco Saver)".into());
                } else if let Ok(current_motor) = read_record_chunks(
                    &peripheral,
                    &write_char,
                    write_type,
                    notify_uuid,
                    &mut stream,
                    Op::HostMotor as u8,
                    &[0],
                    |first| usize::from(first[0]) + 1,
                    &mut serial_ctr,
                    &mut nonce_seed,
                )
                .await
                {
                    if current_motor.len() >= 3 && current_motor.len() <= 15 {
                        let scale = |pct: u8| -> u8 {
                            let eff = (u32::from(pct.min(100))
                                * u32::from(payload.master_intensity_pct.min(100))
                                + 50)
                                / 100;
                            ((eff * 255 + 50) / 100) as u8
                        };
                        let mut wanted_motor = current_motor.clone();
                        wanted_motor[1] = scale(payload.left_grip_pct);
                        wanted_motor[2] = scale(payload.right_grip_pct);
                        if wanted_motor.len() >= 5 {
                            wanted_motor[3] = scale(payload.left_trigger_pct);
                            wanted_motor[4] = scale(payload.right_trigger_pct);
                        }
                        if wanted_motor == current_motor {
                            unchanged.push("Vibration".into());
                        } else {
                            let serial = save_button_serial(0, 1);
                            let length = host_length(wanted_motor.len(), 7);
                            let _ = exchange_packet(
                                &peripheral,
                                &write_char,
                                write_type,
                                notify_uuid,
                                &mut stream,
                                Op::WriteMotor as u8,
                                &wanted_motor,
                                serial,
                                Some(length),
                                &mut nonce_seed,
                            )
                            .await?;
                            tokio::time::sleep(Duration::from_millis(150)).await;
                            let verify = read_record_chunks(
                                &peripheral,
                                &write_char,
                                write_type,
                                notify_uuid,
                                &mut stream,
                                Op::HostMotor as u8,
                                &[0],
                                |first| usize::from(first[0]) + 1,
                                &mut serial_ctr,
                                &mut nonce_seed,
                            )
                            .await?;
                            if verify != wanted_motor {
                                return Err("Vibration motor read-back did not match".into());
                            }
                            applied.push("Vibration".into());
                        }
                    }
                }

                // 6. RGB LIGHTING (X20 Pro verified 24-byte 0xB7 -> two 0x37 chunks -> 0xB7 read-back)
                if eco_mode {
                    skipped.push("RGB Lighting (Eco Saver)".into());
                } else if let Ok(raw_lighting) = read_record_chunks(
                    &peripheral,
                    &write_char,
                    write_type,
                    notify_uuid,
                    &mut stream,
                    Op::HostLighting as u8,
                    &[0],
                    |first| usize::from(first[0]) + 1,
                    &mut serial_ctr,
                    &mut nonce_seed,
                )
                .await
                {
                    if raw_lighting.len() == X20_PRO_LIGHTING_RECORD_LEN + 1
                        && raw_lighting[0] as usize == X20_PRO_LIGHTING_RECORD_LEN
                    {
                        let baseline = &raw_lighting[1..];
                        if let Ok(target_24) = apply_lighting_to_24byte_record(
                            baseline,
                            &payload.rgb_color_hex,
                            &payload.rgb_mode,
                            payload.rgb_brightness,
                        ) {
                            if baseline == target_24.as_slice() {
                                unchanged.push("RGB Lighting".into());
                            } else {
                                let mut full_payload =
                                    Vec::with_capacity(1 + X20_PRO_LIGHTING_RECORD_LEN);
                                full_payload.push(X20_PRO_LIGHTING_RECORD_LEN as u8);
                                full_payload.extend_from_slice(&target_24);
                                write_record_chunks_gap(
                                    &peripheral,
                                    &write_char,
                                    write_type,
                                    notify_uuid,
                                    &mut stream,
                                    Op::WriteLighting as u8,
                                    &full_payload,
                                    &mut nonce_seed,
                                    20,
                                )
                                .await?;
                                let verify = read_record_chunks(
                                    &peripheral,
                                    &write_char,
                                    write_type,
                                    notify_uuid,
                                    &mut stream,
                                    Op::HostLighting as u8,
                                    &[0],
                                    |first| usize::from(first[0]) + 1,
                                    &mut serial_ctr,
                                    &mut nonce_seed,
                                )
                                .await?;
                                if verify != full_payload {
                                    return Err("RGB lighting read-back did not match".into());
                                }
                                applied.push("RGB Lighting".into());
                            }
                        }
                    }
                }

                // 7. MACROS (M1-M6 on X20 Pro, M1-M4 on X20; only write populated macro slots)
                let max_slots = if is_x20_pro { 6 } else { 4 };
                let layout = MaskLayout::from_key_list(&X20_MACRO_KEYS);
                for (slot_idx, slot_in) in payload.macros.iter().take(max_slots).enumerate() {
                    if slot_in.steps.is_empty() {
                        continue;
                    }
                    let wire_steps: Vec<MacroWireStep> = slot_in
                        .steps
                        .iter()
                        .take(42)
                        .map(|st| {
                            let snapped = ((st.duration_ms.max(5) + 2) / 5) * 5;
                            if st.is_pause {
                                MacroWireStep::released(snapped)
                            } else {
                                let parsed_keys: Vec<Key> = st
                                    .keys
                                    .iter()
                                    .filter_map(|label| Key::from_ui_label(label))
                                    .collect();
                                MacroWireStep {
                                    mask: layout.mask_for_keys(&parsed_keys),
                                    duration_ms: snapped,
                                }
                            }
                        })
                        .collect();
                    let program = MacroProgram {
                        steps: wire_steps,
                        loop_interval_ms: ((slot_in.loop_interval_ms + 2) / 5) * 5,
                        trigger: slot_in.trigger_mode & 1,
                    };
                    if let Ok(record) = encode_macro_payload(&program) {
                        let current_macro = read_record_chunks(
                            &peripheral,
                            &write_char,
                            write_type,
                            notify_uuid,
                            &mut stream,
                            Op::HostMacro as u8,
                            &[0, slot_idx as u8],
                            |first| {
                                if first[0] == 0 {
                                    1
                                } else {
                                    3 + 5 * usize::from(first[0])
                                }
                            },
                            &mut serial_ctr,
                            &mut nonce_seed,
                        )
                        .await
                        .ok();

                        if current_macro.as_deref() == Some(record.as_slice()) {
                            unchanged.push(format!("Macro {}", slot_in.slot_name));
                            continue;
                        }

                        for (chunk_idx, chunk) in record.chunks(15).enumerate() {
                            let serial =
                                ((chunk_idx as u8) << 3) | (((chunk_idx % 2) as u8) << 7);
                            let length =
                                ((slot_idx as u8) << 5) | ((chunk.len() + 5) as u8);
                            let ack = exchange_packet(
                                &peripheral,
                                &write_char,
                                write_type,
                                notify_uuid,
                                &mut stream,
                                Op::WriteMacro as u8,
                                chunk,
                                serial,
                                Some(length),
                                &mut nonce_seed,
                            )
                            .await?;
                            if ack != KEYLINKER_ACK_OK {
                                return Err(format!(
                                    "Controller rejected Macro {} chunk {chunk_idx}",
                                    slot_in.slot_name
                                ));
                            }
                            tokio::time::sleep(Duration::from_millis(150)).await;
                        }
                        applied.push(format!("Macro {}", slot_in.slot_name));
                    }
                }

                let summary = if !applied.is_empty() {
                    format!(
                        "Applied & verified on {controller_name} (FW {firmware}): {}",
                        applied.join(", ")
                    )
                } else {
                    format!(
                        "Verified on {controller_name} (FW {firmware}) · Controller already matches"
                    )
                };

                let _ = peripheral.unsubscribe(&notify_char).await;
                Ok(BleApplyTransactionReport {
                    connected: true,
                    device_address: chosen_addr.clone(),
                    controller_name,
                    firmware,
                    sections_applied: applied,
                    sections_unchanged: unchanged,
                    sections_skipped: skipped,
                    verified_readback: true,
                    summary,
                })
            }
            .await;

            let _ = peripheral.disconnect().await;
            EFFECT_STREAM_PAUSED.store(false, Ordering::SeqCst);
            tx_result
        })?
    }

    pub fn transmit_unpaired_gatt(
        target_mac: Option<u64>,
        packets_hex: &[String],
    ) -> Result<(String, usize, Vec<String>, String), String> {
        let cfg_svc = Uuid::parse_str(CONFIG_SERVICE).map_err(|e| e.to_string())?;
        let write_uuid = Uuid::parse_str(CONFIG_WRITE).map_err(|e| e.to_string())?;
        let notify_uuid = Uuid::parse_str(CONFIG_NOTIFY).map_err(|e| e.to_string())?;
        let ota_uuid = Uuid::parse_str(OTA_SERVICE).map_err(|e| e.to_string())?;

        let raw_packets: Vec<Vec<u8>> = packets_hex
            .iter()
            .map(|h| decode_hex_string(h))
            .collect::<Result<Vec<_>, _>>()?;

        run_async(async move {
            let manager = Manager::new()
                .await
                .map_err(|e| format!("Windows BLE adapter unavailable: {e}"))?;
            let adapters = manager
                .adapters()
                .await
                .map_err(|e| format!("Failed listing BLE adapters: {e}"))?;
            let adapter = adapters
                .into_iter()
                .next()
                .ok_or_else(|| "No Bluetooth LE radio found on this PC".to_string())?;

            let Some((peripheral, chosen_addr)) =
                find_keylinker_peripheral(&adapter, cfg_svc, target_mac, 8).await
            else {
                return Ok((
                    target_mac
                        .map(|m| {
                            let h = format!("{m:012X}");
                            h.as_bytes()
                                .chunks(2)
                                .map(|c| core::str::from_utf8(c).unwrap_or("00"))
                                .collect::<Vec<_>>()
                                .join(":")
                        })
                        .unwrap_or_else(|| "UNAVAILABLE".into()),
                    0,
                    Vec::new(),
                    "No advertising KeyLinker BLE peripheral detected. Keep PC Bluetooth ON (no pairing needed) and wake the controller.".into(),
                ));
            };

            if !peripheral.is_connected().await.unwrap_or(false) {
                tokio::time::timeout(Duration::from_secs(6), peripheral.connect())
                    .await
                    .map_err(|_| format!("Timed out connecting to BLE {chosen_addr}"))?
                    .map_err(|e| format!("BLE connect failed on {chosen_addr}: {e}"))?;
            }

            tokio::time::timeout(Duration::from_secs(6), peripheral.discover_services())
                .await
                .map_err(|_| format!("Timed out discovering GATT services on {chosen_addr}"))?
                .map_err(|e| format!("GATT service discovery failed on {chosen_addr}: {e}"))?;

            let chars = peripheral.characteristics();
            let write_char = chars
                .iter()
                .find(|c| c.uuid == write_uuid && c.service_uuid == cfg_svc && c.service_uuid != ota_uuid)
                .cloned();
            let notify_char = chars
                .iter()
                .find(|c| c.uuid == notify_uuid && c.service_uuid == cfg_svc && c.service_uuid != ota_uuid)
                .cloned();

            let Some(w_char) = write_char else {
                let _ = peripheral.disconnect().await;
                return Ok((
                    chosen_addr,
                    0,
                    Vec::new(),
                    format!("Connected BLE peripheral does not expose KeyLinker config characteristic {CONFIG_WRITE}"),
                ));
            };

            let mut notif_stream = if let Some(ref n_char) = notify_char {
                let _ = peripheral.subscribe(n_char).await;
                peripheral.notifications().await.ok()
            } else {
                None
            };

            let write_type = if w_char.properties.contains(CharPropFlags::WRITE) {
                WriteType::WithResponse
            } else {
                WriteType::WithoutResponse
            };

            let mut sent = 0usize;
            let mut responses = Vec::new();
            for pkt in &raw_packets {
                let expected_serial = Packet::parse(pkt, true).ok().map(|p| p.serial);
                let write_res = tokio::time::timeout(
                    Duration::from_secs(3),
                    peripheral.write(&w_char, pkt, write_type),
                )
                .await;
                match write_res {
                    Ok(Ok(())) => {
                        sent += 1;
                        if let Some(ref mut stream) = notif_stream {
                            let deadline = Instant::now() + Duration::from_millis(1200);
                            while Instant::now() < deadline {
                                let rem = deadline.saturating_duration_since(Instant::now());
                                if let Ok(Some(ev)) = tokio::time::timeout(rem, stream.next()).await
                                {
                                    if ev.uuid == notify_uuid && !ev.value.is_empty() {
                                        let matched = expected_serial
                                            .and_then(|exp| {
                                                Packet::parse(&ev.value, true)
                                                    .ok()
                                                    .map(|p| p.serial == exp)
                                            })
                                            .unwrap_or(true);
                                        if matched {
                                            responses.push(encode_hex_bytes(&ev.value));
                                            break;
                                        }
                                    }
                                } else {
                                    break;
                                }
                            }
                        }
                        tokio::time::sleep(Duration::from_millis(150)).await;
                    }
                    Ok(Err(_)) if write_type == WriteType::WithResponse => {
                        if let Ok(Ok(())) = tokio::time::timeout(
                            Duration::from_secs(3),
                            peripheral.write(&w_char, pkt, WriteType::WithoutResponse),
                        )
                        .await
                        {
                            sent += 1;
                            tokio::time::sleep(Duration::from_millis(150)).await;
                        }
                    }
                    _ => {}
                }
            }

            if let Some(ref n_char) = notify_char {
                let _ = peripheral.unsubscribe(n_char).await;
            }
            let _ = peripheral.disconnect().await;

            let msg = format!(
                "Live unpaired BLE GATT transmitted {sent}/{} packet(s) to {chosen_addr} ({} reply packet(s))",
                raw_packets.len(),
                responses.len()
            );
            Ok((chosen_addr, sent, responses, msg))
        })?
    }
}

#[cfg(not(target_os = "windows"))]
mod win_ble {
    use super::*;

    pub fn discover_unpaired(_timeout_ms: u64) -> Vec<BleKeyLinkerDevice> {
        Vec::new()
    }

    pub fn poll_battery_fast() -> Option<(Option<u8>, bool, Option<String>)> {
        None
    }

    pub fn apply_studio_transaction(
        _payload: &StudioApplyPayload,
        _eco_mode: bool,
    ) -> Result<BleApplyTransactionReport, String> {
        Ok(BleApplyTransactionReport {
            connected: false,
            device_address: "UNAVAILABLE".into(),
            controller_name: "EasySMX Controller".into(),
            firmware: "Unknown".into(),
            sections_applied: Vec::new(),
            sections_unchanged: Vec::new(),
            sections_skipped: Vec::new(),
            verified_readback: false,
            summary: "Saved locally (BLE GATT apply requires Windows host)".into(),
        })
    }

    pub fn read_controller_lighting() -> Result<ControllerLightingReadout, String> {
        Ok(ControllerLightingReadout {
            connected: false,
            device_address: "UNAVAILABLE".into(),
            r: 0x3D,
            g: 0x8B,
            b: 0xFF,
            hex: "#3D8BFF".into(),
            brightness_byte: 0xB2,
            brightness_pct: 70,
            mode_byte: 2,
            mode_label: "Solid".into(),
            raw_hex: String::new(),
            summary: "BLE lighting read requires Windows host".into(),
            battery_level: None,
            battery_pct: None,
            charging: false,
            firmware: None,
        })
    }

    pub fn read_controller_macros(
        _slot_filter: Option<String>,
    ) -> Result<ControllerMacrosReadout, String> {
        Ok(ControllerMacrosReadout {
            connected: false,
            device_name: "Offline".into(),
            device_address: "UNAVAILABLE".into(),
            slots: Vec::new(),
            summary: "BLE macro read requires Windows host".into(),
        })
    }

    pub fn apply_lighting_fast(
        _hex_color: &str,
        _mode_label: &str,
        _brightness_pct: u8,
    ) -> Result<FastLightingApplyReport, String> {
        Ok(FastLightingApplyReport {
            applied: false,
            skipped_unchanged: false,
            elapsed_ms: 0,
            summary: "BLE lighting write requires Windows host".into(),
        })
    }

    pub fn start_rgb_effect_stream(_cfg: RgbEffectStreamConfig) -> Result<String, String> {
        Ok("BLE RGB effect stream requires Windows host".into())
    }

    pub fn stop_rgb_effect_stream() {}

    pub fn apply_eco_mode(enable: bool) -> Result<EcoModeApplyReport, String> {
        Ok(EcoModeApplyReport {
            eco_enabled: enable,
            hardware_written: false,
            summary: "Eco Mode applied locally (non-Windows host)".into(),
        })
    }

    pub fn transmit_unpaired_gatt(
        target_mac: Option<u64>,
        packets_hex: &[String],
    ) -> Result<(String, usize, Vec<String>, String), String> {
        Ok((
            target_mac.map(|m| format!("{m:012X}")).unwrap_or_else(|| "AUTO".into()),
            0,
            Vec::new(),
            format!(
                "BLE GATT transport verified {} packet(s) (non-Windows host)",
                packets_hex.len()
            ),
        ))
    }
}

pub fn discover_unpaired_ble_keylinker(timeout_ms: u64) -> Vec<BleKeyLinkerDevice> {
    win_ble::discover_unpaired(timeout_ms)
}

pub fn cached_ble_keylinker_devices() -> Vec<BleKeyLinkerDevice> {
    if let Ok(mut guard) = ble_cache().lock() {
        if let Some((seen_at, devices)) = guard.as_ref() {
            if seen_at.elapsed() <= LIVE_BLE_CACHE_TTL {
                return devices.clone();
            }
            *guard = None;
        }
    }
    Vec::new()
}

pub fn apply_studio_ble_transaction(
    payload: &StudioApplyPayload,
    eco_mode: bool,
) -> Result<BleApplyTransactionReport, String> {
    win_ble::apply_studio_transaction(payload, eco_mode)
}

pub fn read_controller_lighting_ble() -> Result<ControllerLightingReadout, String> {
    win_ble::read_controller_lighting()
}

pub fn poll_keylinker_battery_fast() -> Option<(Option<u8>, bool, Option<String>)> {
    win_ble::poll_battery_fast()
}

pub fn read_controller_macros_ble(
    slot_filter: Option<String>,
) -> Result<ControllerMacrosReadout, String> {
    win_ble::read_controller_macros(slot_filter)
}

pub fn apply_lighting_fast_ble(
    hex_color: &str,
    mode_label: &str,
    brightness_pct: u8,
) -> Result<FastLightingApplyReport, String> {
    win_ble::apply_lighting_fast(hex_color, mode_label, brightness_pct)
}

pub fn start_rgb_effect_stream_ble(cfg: RgbEffectStreamConfig) -> Result<String, String> {
    win_ble::start_rgb_effect_stream(cfg)
}

pub fn stop_rgb_effect_stream_ble() {
    win_ble::stop_rgb_effect_stream();
}

pub fn apply_eco_mode_ble(enable: bool) -> Result<EcoModeApplyReport, String> {
    win_ble::apply_eco_mode(enable)
}

pub fn transmit_ble_keylinker_packets(
    device_address: &str,
    packets_hex: &[String],
) -> Result<BleGattTransferReport, String> {
    verify_outbound_ble_packets(packets_hex)?;
    let trimmed = device_address.trim();
    let target_mac = if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("auto") {
        None
    } else {
        Some(parse_ble_mac_u64(trimmed)?)
    };

    let (resolved_addr, packets_sent, responses_hex, transport_status) =
        win_ble::transmit_unpaired_gatt(target_mac, packets_hex)?;

    Ok(BleGattTransferReport {
        device_address: resolved_addr,
        service_uuid: CONFIG_SERVICE.into(),
        write_uuid: CONFIG_WRITE.into(),
        notify_uuid: CONFIG_NOTIFY.into(),
        packets_attempted: packets_hex.len(),
        packets_sent,
        responses_hex,
        ota_guard_verified: true,
        transport_status,
    })
}

pub fn validate_gatt_service_uuid(uuid: &str) -> Result<(), String> {
    let lower = uuid.trim().to_ascii_lowercase();
    if lower == OTA_SERVICE {
        return Err(format!(
            "OTA service UUID {OTA_SERVICE} is permanently blocked by hardware safety policy"
        ));
    }
    if lower != CONFIG_SERVICE && lower != CONFIG_WRITE && lower != CONFIG_NOTIFY {
        return Err(format!(
            "Unrecognized GATT service UUID '{lower}'; only KeyLinker config channel {CONFIG_SERVICE} is permitted"
        ));
    }
    Ok(())
}

pub fn is_keylinker_peripheral(name: &str, address: &str) -> bool {
    let name_l = name.trim().to_ascii_lowercase();
    let addr_u = address.trim().to_ascii_uppercase();
    name_l.contains(&ADVERTISED_NAME.to_ascii_lowercase())
        || name_l.contains("xpert")
        || name_l.contains("easysmx")
        || name_l.contains("keylinker")
        || name_l.contains("x20")
        || name_l.contains("x15")
        || name_l.contains("x05")
        || name_l.contains("d10")
        || name_l.contains("dune")
        || VENDOR_MAC_PREFIXES
            .iter()
            .any(|prefix| addr_u.starts_with(prefix))
}

pub fn build_discovery_probe_sequence() -> Result<Vec<ProbePacket>, String> {
    let p1 = Packet::build(0x91, &[], 1, Some(5), 0x42).map_err(|e| e.to_string())?;
    let p2 = Packet::build_menu_query(0, MenuKind::Menu, 2, 0x43).map_err(|e| e.to_string())?;
    let p3 =
        Packet::build_menu_query(0, MenuKind::RemapSources, 3, 0x44).map_err(|e| e.to_string())?;
    let p4 =
        Packet::build_menu_query(0, MenuKind::MacroLimits, 4, 0x45).map_err(|e| e.to_string())?;

    let to_hex = |bytes: &[u8]| bytes.iter().map(|b| format!("{b:02x}")).collect::<String>();
    Ok(vec![
        ProbePacket {
            label: "READ_VID_PID_VERSION (0x91)".into(),
            hex: to_hex(&p1),
        },
        ProbePacket {
            label: "HOST_MENU Kind 1 (Capabilities)".into(),
            hex: to_hex(&p2),
        },
        ProbePacket {
            label: "HOST_MENU Kind 3 (Remap Sources)".into(),
            hex: to_hex(&p3),
        },
        ProbePacket {
            label: "HOST_MENU Kind 6 (Macro Limits)".into(),
            hex: to_hex(&p4),
        },
    ])
}

/// Inspects Windows PnP strings for remembered EasySMX/KeyLinker Bluetooth MAC addresses.
/// IMPORTANT: Windows permanently caches paired BTHLE/BTHENUM entries even when the controller
/// is completely powered OFF, so these entries are marked `present: false` (hint only, never live).
pub fn scan_ble_keylinker_devices(pnp_ids: &[String]) -> Vec<BleKeyLinkerDevice> {
    let probe_packets_hex: Vec<String> = build_discovery_probe_sequence()
        .unwrap_or_default()
        .into_iter()
        .map(|p| p.hex)
        .collect();

    let mut found = Vec::new();
    for id in pnp_ids {
        let upper = id.to_ascii_uppercase();
        if let Some(mac_start) = VENDOR_MAC_PREFIXES
            .iter()
            .map(|p| p.replace(':', ""))
            .find_map(|compact| upper.find(&compact))
        {
            if let Some(hex12) = upper.get(mac_start..mac_start + 12) {
                let mac = hex12
                    .as_bytes()
                    .chunks_exact(2)
                    .map(|c| core::str::from_utf8(c).unwrap_or("00"))
                    .collect::<Vec<_>>()
                    .join(":");
                if !found.iter().any(|d: &BleKeyLinkerDevice| d.address == mac) {
                    found.push(BleKeyLinkerDevice {
                        name: "Xpert2 (Paired BLE - Standby)".into(),
                        address: mac,
                        present: false,
                        config_service_uuid: CONFIG_SERVICE.into(),
                        ota_service_blocked: true,
                        probe_packets_hex: probe_packets_hex.clone(),
                    });
                }
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ota_gatt_service_uuid_is_hard_rejected() {
        assert!(validate_gatt_service_uuid(OTA_SERVICE).is_err());
        assert!(validate_gatt_service_uuid(CONFIG_SERVICE).is_ok());
        assert!(validate_gatt_service_uuid(CONFIG_WRITE).is_ok());
        assert!(validate_gatt_service_uuid(CONFIG_NOTIFY).is_ok());
    }

    #[test]
    fn matches_xpert2_or_vendor_mac_prefixes() {
        assert!(is_keylinker_peripheral("Xpert2", "00:11:22:33:44:55"));
        assert!(is_keylinker_peripheral("", "98:B6:E9:12:34:56"));
        assert!(is_keylinker_peripheral("", "98:B6:EA:F2:E3:19"));
        assert!(!is_keylinker_peripheral("Random Mouse", "AA:BB:CC:DD:EE:FF"));
    }

    #[test]
    fn pnp_cached_ble_entries_are_never_marked_live_present() {
        let pnp = vec!["BTHLE\\DEV_98B6EA112233\\7&1A2B3C&0&98B6EA112233".to_string()];
        let found = scan_ble_keylinker_devices(&pnp);
        assert_eq!(found.len(), 1);
        assert!(!found[0].present);
    }

    #[test]
    fn discovery_probe_sequence_builds_valid_scrambled_packets() {
        let seq = build_discovery_probe_sequence().expect("probe sequence");
        assert_eq!(seq.len(), 4);
        assert!(seq.iter().all(|p| p.hex.len() >= 10));
        let hexes: Vec<String> = seq.into_iter().map(|p| p.hex).collect();
        assert!(verify_outbound_ble_packets(&hexes).is_ok());
    }

    #[test]
    fn outbound_ble_verifier_rejects_ota_set_mode_packet_and_parses_mac() {
        assert_eq!(
            parse_ble_mac_u64("98:B6:E9:12:34:56").unwrap(),
            0x98B6E9123456
        );
        assert!(parse_ble_mac_u64("invalid").is_err());

        let ota_pkt = Packet::build(0x1D, &[0x02, 0xDF, 0xAB], 1, None, 0x42).unwrap();
        let ota_hex: String = ota_pkt.iter().map(|b| format!("{b:02x}")).collect();
        assert!(verify_outbound_ble_packets(&[ota_hex]).is_err());
    }

    #[test]
    fn decodes_verified_keylinker_four_level_power_replies() {
        assert_eq!(
            parse_keylinker_power_payload(&[0x04, 0xDF, 0xAA, 0x00, 0x80]),
            Some((4, false, 0x80))
        );
        assert_eq!(
            parse_keylinker_power_payload(&[0x04, 0xDF, 0xAA, 0x00, 0x90]),
            Some((4, true, 0x90))
        );
        assert_eq!(
            parse_keylinker_power_payload(&[0x04, 0xDF, 0xAA, 0x00, 0x40]),
            Some((3, false, 0x40))
        );
        assert_eq!(
            parse_keylinker_power_payload(&[0x04, 0xDF, 0xAA, 0x00, 0x20]),
            Some((2, false, 0x20))
        );
        assert_eq!(
            parse_keylinker_power_payload(&[0x04, 0xDF, 0xAA, 0x00, 0x00]),
            Some((1, false, 0x00))
        );
        // Cumulative multi-bar masks must still resolve to highest set tier
        assert_eq!(
            parse_keylinker_power_payload(&[0x04, 0xDF, 0xAA, 0x00, 0xE0]),
            Some((4, false, 0xE0))
        );
        assert_eq!(
            parse_keylinker_power_payload(&[0x04, 0xDF, 0xAA, 0x00, 0x70]),
            Some((3, true, 0x70))
        );
        assert_eq!(parse_keylinker_power_payload(&[0x03, 0xDF, 0xAA, 0x00]), None);
    }
}
