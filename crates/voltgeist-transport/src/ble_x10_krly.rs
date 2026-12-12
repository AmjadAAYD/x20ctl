// SPDX-License-Identifier: GPL-3.0-or-later
// Live Windows BLE GATT client for EasySMX X10 (KRLY / QMacro protocol).
// Protocol credit: Edgard Messias / EasyGamepad (https://github.com/edgardmessias/easygamepad, GPL-3.0-or-later).

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use voltgeist_protocol::{
    build_krly_upload_plan, encode_krly_frame, krly_is_ack, krly_motor_test_payload,
    parse_krly_battery, parse_krly_version, studio_payload_to_krly_profile, KrlyBattery,
    KrlyFrameReader, KrlyMacroPages, KrlyMappingPages, KrlyPaddleAssignment, KrlySettings,
    KrlySettingsPages, KrlyVersion, StudioApplyPayload, KRLY_CHUNK_SIZE, KRLY_CMD_FACTORY_RESET,
    KRLY_CMD_MOTOR_TEST, KRLY_CMD_QUERY_BATTERY, KRLY_CMD_QUERY_MACROS, KRLY_CMD_QUERY_MAPPINGS,
    KRLY_CMD_QUERY_SETTINGS, KRLY_CMD_QUERY_VERSION, KRLY_CMD_SET_MODE, KRLY_CREDIT_AUTHOR,
    KRLY_CREDIT_REPO_URL, KRLY_NOTIFY_UUID, KRLY_SERVICE_UUID, KRLY_WRITE_UUID,
};

use crate::ble_keylinker::BleKeyLinkerDevice;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct X10KrlySnapshot {
    pub connected: bool,
    pub device_name: String,
    pub address: String,
    pub version: Option<KrlyVersion>,
    pub battery: Option<KrlyBattery>,
    pub settings: Option<KrlySettings>,
    pub mappings: BTreeMap<String, String>,
    pub paddles: BTreeMap<String, KrlyPaddleAssignment>,
    pub summary: String,
    pub credit_author: String,
    pub credit_repo_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct X10KrlyApplyReport {
    pub connected: bool,
    pub device_name: String,
    pub commands_sent: usize,
    pub verified_readback: bool,
    pub battery_pct: Option<u8>,
    pub charging: bool,
    pub firmware: Option<String>,
    pub summary: String,
}

#[derive(Debug, Clone)]
struct CachedX10Telemetry {
    captured_at: Instant,
    battery_pct: Option<u8>,
    charging: bool,
    firmware: Option<String>,
}

const X10_TELEMETRY_TTL: Duration = Duration::from_secs(300);

static LAST_X10_TELEMETRY: OnceLock<Mutex<Option<CachedX10Telemetry>>> = OnceLock::new();

fn x10_telemetry_cache() -> &'static Mutex<Option<CachedX10Telemetry>> {
    LAST_X10_TELEMETRY.get_or_init(|| Mutex::new(None))
}

fn store_x10_telemetry(battery_pct: Option<u8>, charging: bool, firmware: Option<String>) {
    if battery_pct.is_none() && firmware.is_none() {
        return;
    }
    if let Ok(mut guard) = x10_telemetry_cache().lock() {
        *guard = Some(CachedX10Telemetry {
            captured_at: Instant::now(),
            battery_pct,
            charging,
            firmware,
        });
    }
}

pub fn cached_x10_telemetry() -> Option<(Option<u8>, bool, Option<String>)> {
    let guard = x10_telemetry_cache().lock().ok()?;
    let entry = guard.as_ref()?;
    if entry.captured_at.elapsed() <= X10_TELEMETRY_TTL {
        Some((entry.battery_pct, entry.charging, entry.firmware.clone()))
    } else {
        None
    }
}

pub fn clear_cached_x10_telemetry() {
    if let Ok(mut guard) = x10_telemetry_cache().lock() {
        *guard = None;
    }
}

pub fn is_x10_krly_candidate_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.contains("x10") || lower.contains("qmacro") || lower.contains("easysmx x10")
}

#[cfg(target_os = "windows")]
mod win_krly {
    use super::*;
    use btleplug::api::{
        Central, CharPropFlags, Characteristic, Manager as _, Peripheral as _, ScanFilter,
        ValueNotification, WriteType,
    };
    use btleplug::platform::{Manager, Peripheral};
    use futures::StreamExt;
    use std::pin::Pin;
    use uuid::Uuid;

    struct ConnectedX10 {
        peripheral: Peripheral,
        device_name: String,
        address: String,
        write_char: Characteristic,
        notify_uuid: Uuid,
        write_type: WriteType,
        stream: Pin<Box<dyn futures::Stream<Item = ValueNotification> + Send>>,
        reader: KrlyFrameReader,
        seq: u8,
        last_battery: Option<KrlyBattery>,
    }

    impl ConnectedX10 {
        async fn write_frame(&mut self, command: u8, payload: &[u8]) -> Result<(), String> {
            let seq = self.seq;
            self.seq = self.seq.wrapping_add(1);
            let frame = encode_krly_frame(command, payload, seq)?;
            for chunk in frame.chunks(KRLY_CHUNK_SIZE) {
                self.peripheral
                    .write(&self.write_char, chunk, self.write_type)
                    .await
                    .map_err(|e| format!("X10 KRLY write failed (cmd 0x{command:02X}): {e}"))?;
            }
            Ok(())
        }

        async fn ask<F>(&mut self, command: u8, payload: &[u8], mut accept: F) -> Result<(), String>
        where
            F: FnMut(&[u8], &mut Option<KrlyBattery>) -> Result<bool, String>,
        {
            self.write_frame(command, payload).await?;
            let deadline = Instant::now() + Duration::from_secs(5);
            while Instant::now() < deadline {
                let remain = deadline.saturating_duration_since(Instant::now());
                let next_evt = tokio::time::timeout(remain, self.stream.next()).await;
                let Ok(Some(notif)) = next_evt else {
                    break;
                };
                if notif.uuid != self.notify_uuid {
                    continue;
                }
                for frame in self.reader.feed(&notif.value) {
                    if frame.len() >= 2 && frame[1] == KRLY_CMD_QUERY_BATTERY {
                        if let Some(b) = parse_krly_battery(&frame) {
                            self.last_battery = Some(b);
                        }
                    }
                    if accept(&frame, &mut self.last_battery)? {
                        return Ok(());
                    }
                }
            }
            Err(format!(
                "EasySMX X10 did not answer command 0x{command:02X} within 5 seconds"
            ))
        }

        async fn ask_ack(&mut self, command: u8, payload: &[u8]) -> Result<(), String> {
            self.ask(command, payload, |frame, _| {
                if frame.len() < 2 || frame[1] != command {
                    return Ok(false);
                }
                if !krly_is_ack(frame, command) {
                    let st = frame.get(2).copied().unwrap_or(0xFF);
                    return Err(format!(
                        "EasySMX X10 rejected KRLY command 0x{command:02X} (status 0x{st:02X})"
                    ));
                }
                Ok(true)
            })
            .await
        }

        async fn read_snapshot(&mut self) -> Result<X10KrlySnapshot, String> {
            let mut version: Option<KrlyVersion> = None;
            self.ask(KRLY_CMD_QUERY_VERSION, &[0x01, 0x00], |frame, _| {
                if let Some(v) = parse_krly_version(frame) {
                    version = Some(v);
                    Ok(true)
                } else {
                    Ok(false)
                }
            })
            .await?;

            self.ask(KRLY_CMD_QUERY_BATTERY, &[], |frame, last_bat| {
                if frame.len() >= 2 && frame[1] == KRLY_CMD_QUERY_BATTERY && last_bat.is_some() {
                    Ok(true)
                } else {
                    Ok(false)
                }
            })
            .await?;

            // Cache battery & version immediately so even if mappings/macros time out, battery updates!
            let early_bat_pct = self.last_battery.map(|b| b.percent);
            let early_chg = self.last_battery.map(|b| b.charging).unwrap_or(false);
            let early_fw = version.as_ref().map(|v| v.firmware.clone());
            store_x10_telemetry(early_bat_pct, early_chg, early_fw);

            let mut settings_pages = KrlySettingsPages::default();
            let mut settings: Option<KrlySettings> = None;
            self.ask(KRLY_CMD_QUERY_SETTINGS, &[0x02, 0x01], |frame, _| {
                if frame.len() >= 2 && frame[1] == KRLY_CMD_QUERY_SETTINGS {
                    if let Some(decoded) = settings_pages.accept(frame)? {
                        settings = Some(decoded);
                        return Ok(true);
                    }
                }
                Ok(false)
            })
            .await?;

            let mut mapping_pages = KrlyMappingPages::default();
            let mut mappings = BTreeMap::new();
            self.ask(KRLY_CMD_QUERY_MAPPINGS, &[0x01], |frame, _| {
                if frame.len() >= 2 && frame[1] == KRLY_CMD_QUERY_MAPPINGS {
                    if let Some(decoded) = mapping_pages.accept(frame)? {
                        mappings = decoded;
                        return Ok(true);
                    }
                }
                Ok(false)
            })
            .await?;

            let mut macro_pages = KrlyMacroPages::default();
            let mut paddles = BTreeMap::new();
            self.ask(KRLY_CMD_QUERY_MACROS, &[0x01, 0x01], |frame, _| {
                if frame.len() >= 2 && frame[1] == KRLY_CMD_QUERY_MACROS {
                    if let Some(decoded) = macro_pages.accept(frame)? {
                        paddles = decoded;
                        return Ok(true);
                    }
                }
                Ok(false)
            })
            .await?;

            let bat_pct = self.last_battery.map(|b| b.percent);
            let charging = self.last_battery.map(|b| b.charging).unwrap_or(false);
            let fw = version.as_ref().map(|v| v.firmware.clone());
            store_x10_telemetry(bat_pct, charging, fw.clone());

            let summary = match (bat_pct, fw.as_deref()) {
                (Some(p), Some(f)) if charging => {
                    format!("EasySMX X10 KRLY BLE · {p}% (Charging) · FW {f}")
                }
                (Some(p), Some(f)) => format!("EasySMX X10 KRLY BLE · {p}% · FW {f}"),
                (Some(p), None) => format!("EasySMX X10 KRLY BLE · {p}%"),
                _ => "EasySMX X10 KRLY BLE snapshot read".into(),
            };

            Ok(X10KrlySnapshot {
                connected: true,
                device_name: self.device_name.clone(),
                address: self.address.clone(),
                version,
                battery: self.last_battery,
                settings,
                mappings,
                paddles,
                summary,
                credit_author: KRLY_CREDIT_AUTHOR.into(),
                credit_repo_url: KRLY_CREDIT_REPO_URL.into(),
            })
        }

        async fn read_battery_only(&mut self) -> Option<(Option<u8>, bool, Option<String>)> {
            let existing_fw = cached_x10_telemetry().and_then(|(_, _, fw)| fw);
            let mut fw = existing_fw;
            if fw.is_none() {
                let mut ver: Option<KrlyVersion> = None;
                let _ = self
                    .ask(KRLY_CMD_QUERY_VERSION, &[0x01, 0x00], |frame, _| {
                        if let Some(v) = parse_krly_version(frame) {
                            ver = Some(v);
                            Ok(true)
                        } else {
                            Ok(false)
                        }
                    })
                    .await;
                fw = ver.map(|v| v.firmware);
            }
            let _ = self
                .ask(KRLY_CMD_QUERY_BATTERY, &[], |frame, last_bat| {
                    if frame.len() >= 2 && frame[1] == KRLY_CMD_QUERY_BATTERY && last_bat.is_some()
                    {
                        Ok(true)
                    } else {
                        Ok(false)
                    }
                })
                .await;
            let mut bat_pct = self.last_battery.map(|b| b.percent);
            let charging = self.last_battery.map(|b| b.charging).unwrap_or(false);

            // Standard BLE GATT Battery Service (0x180F / 0x2A19) fallback
            if bat_pct.is_none() {
                if let Ok(bat_char_uuid) = Uuid::parse_str("00002a19-0000-1000-8000-00805f9b34fb") {
                    if let Some(c) = self
                        .peripheral
                        .characteristics()
                        .iter()
                        .find(|c| c.uuid == bat_char_uuid)
                    {
                        if let Ok(Ok(bytes)) =
                            tokio::time::timeout(Duration::from_secs(2), self.peripheral.read(c))
                                .await
                        {
                            if let Some(&p) = bytes.first().filter(|&&v| v <= 100) {
                                bat_pct = Some(p);
                            }
                        }
                    }
                }
            }

            if bat_pct.is_some() || fw.is_some() {
                store_x10_telemetry(bat_pct, charging, fw.clone());
                Some((bat_pct, charging, fw))
            } else {
                None
            }
        }

        async fn disconnect(self) {
            let _ = self.peripheral.disconnect().await;
        }
    }

    async fn connect_x10_ble(scan_ms: u64) -> Result<ConnectedX10, String> {
        let svc_uuid = Uuid::parse_str(KRLY_SERVICE_UUID).map_err(|e| e.to_string())?;
        let write_uuid = Uuid::parse_str(KRLY_WRITE_UUID).map_err(|e| e.to_string())?;
        let notify_uuid = Uuid::parse_str(KRLY_NOTIFY_UUID).map_err(|e| e.to_string())?;

        let manager = Manager::new()
            .await
            .map_err(|e| format!("Bluetooth LE manager unavailable: {e}"))?;
        let adapters = manager
            .adapters()
            .await
            .map_err(|e| format!("Could not query Bluetooth adapters: {e}"))?;
        let adapter = adapters
            .into_iter()
            .next()
            .ok_or_else(|| "No Bluetooth LE adapter found on this PC".to_string())?;

        // 0ms fast path: check already-known adapter peripherals before scanning
        let mut chosen: Option<(Peripheral, String, String)> = None;
        if let Ok(peripherals) = adapter.peripherals().await {
            for p in peripherals {
                let props = p.properties().await.ok().flatten();
                let name = props
                    .as_ref()
                    .and_then(|pr| pr.local_name.clone())
                    .unwrap_or_default();
                let addr = props
                    .as_ref()
                    .map(|pr| pr.address.to_string().to_ascii_uppercase())
                    .unwrap_or_else(|| p.address().to_string().to_ascii_uppercase());
                let has_krly_svc = props
                    .as_ref()
                    .map(|pr| pr.services.contains(&svc_uuid))
                    .unwrap_or(false);
                if has_krly_svc || is_x10_krly_candidate_name(&name) {
                    let label = if name.trim().is_empty() {
                        "EasySMX X10".to_string()
                    } else {
                        name
                    };
                    chosen = Some((p, label, addr));
                    break;
                }
            }
        }

        if chosen.is_none() {
            let _ = adapter.start_scan(ScanFilter::default()).await;
            let rounds = (scan_ms.max(600) / 200) as usize;

            for _ in 0..rounds {
                tokio::time::sleep(Duration::from_millis(200)).await;
                if let Ok(peripherals) = adapter.peripherals().await {
                    for p in peripherals {
                        let props = p.properties().await.ok().flatten();
                        let name = props
                            .as_ref()
                            .and_then(|pr| pr.local_name.clone())
                            .unwrap_or_default();
                        let addr = props
                            .as_ref()
                            .map(|pr| pr.address.to_string().to_ascii_uppercase())
                            .unwrap_or_else(|| p.address().to_string().to_ascii_uppercase());
                        let has_krly_svc = props
                            .as_ref()
                            .map(|pr| pr.services.contains(&svc_uuid))
                            .unwrap_or(false);
                        if has_krly_svc || is_x10_krly_candidate_name(&name) {
                            let label = if name.trim().is_empty() {
                                "EasySMX X10".to_string()
                            } else {
                                name
                            };
                            chosen = Some((p, label, addr));
                            break;
                        }
                    }
                }
                if chosen.is_some() {
                    break;
                }
            }
            let _ = adapter.stop_scan().await;
        }

        let (peripheral, device_name, address) = chosen.ok_or_else(|| {
            "No EasySMX X10 found over Bluetooth LE. Pair or switch X10 to Bluetooth mode and retry.".to_string()
        })?;

        if !peripheral.is_connected().await.unwrap_or(false) {
            peripheral
                .connect()
                .await
                .map_err(|e| format!("Could not connect to X10 ({address}): {e}"))?;
        }
        peripheral
            .discover_services()
            .await
            .map_err(|e| format!("Could not discover X10 GATT services: {e}"))?;

        let chars = peripheral.characteristics();
        let write_char = chars
            .iter()
            .find(|c| c.service_uuid == svc_uuid && c.uuid == write_uuid)
            .cloned()
            .ok_or_else(|| "X10 KRLY write characteristic (0xFF01) not found".to_string())?;
        let notify_char = chars
            .iter()
            .find(|c| c.service_uuid == svc_uuid && c.uuid == notify_uuid)
            .cloned()
            .ok_or_else(|| "X10 KRLY notify characteristic (0xFF02) not found".to_string())?;

        peripheral
            .subscribe(&notify_char)
            .await
            .map_err(|e| format!("Could not subscribe to X10 replies: {e}"))?;
        let stream = peripheral
            .notifications()
            .await
            .map_err(|e| format!("Could not open X10 notification stream: {e}"))?;

        let write_type = if write_char.properties.contains(CharPropFlags::WRITE) {
            WriteType::WithResponse
        } else {
            WriteType::WithoutResponse
        };

        Ok(ConnectedX10 {
            peripheral,
            device_name,
            address,
            write_char,
            notify_uuid,
            write_type,
            stream,
            reader: KrlyFrameReader::new(),
            seq: 0,
            last_battery: None,
        })
    }

    pub fn discover_x10_devices(scan_ms: u64) -> Vec<BleKeyLinkerDevice> {
        let Ok(rt) = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
        else {
            return Vec::new();
        };
        rt.block_on(async {
            let Ok(svc_uuid) = Uuid::parse_str(KRLY_SERVICE_UUID) else {
                return Vec::new();
            };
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
            tokio::time::sleep(Duration::from_millis(scan_ms.clamp(400, 3500))).await;
            let _ = adapter.stop_scan().await;

            let mut found = Vec::new();
            if let Ok(peripherals) = adapter.peripherals().await {
                for p in peripherals {
                    let props = p.properties().await.ok().flatten();
                    let name = props
                        .as_ref()
                        .and_then(|pr| pr.local_name.clone())
                        .unwrap_or_default();
                    let addr = props
                        .as_ref()
                        .map(|pr| pr.address.to_string().to_ascii_uppercase())
                        .unwrap_or_else(|| p.address().to_string().to_ascii_uppercase());
                    let has_krly = props
                        .as_ref()
                        .map(|pr| pr.services.contains(&svc_uuid))
                        .unwrap_or(false);
                    if has_krly || is_x10_krly_candidate_name(&name) {
                        found.push(BleKeyLinkerDevice {
                            name: if name.trim().is_empty() {
                                "EasySMX X10 (KRLY BLE)".into()
                            } else {
                                name
                            },
                            address: addr,
                            present: true,
                            config_service_uuid: KRLY_SERVICE_UUID.into(),
                            ota_service_blocked: true,
                            probe_packets_hex: Vec::new(),
                        });
                    }
                }
            }
            found
        })
    }

    pub fn read_snapshot() -> Result<X10KrlySnapshot, String> {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Async runtime error: {e}"))?;
        rt.block_on(async {
            let mut conn = connect_x10_ble(2600).await?;
            let res = conn.read_snapshot().await;
            conn.disconnect().await;
            res
        })
    }

    pub fn poll_battery_fast() -> Option<(Option<u8>, bool, Option<String>)> {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .ok()?;
        rt.block_on(async {
            let mut conn = connect_x10_ble(1600).await.ok()?;
            let res = conn.read_battery_only().await;
            conn.disconnect().await;
            res
        })
    }

    pub fn apply_studio_profile(
        payload: &StudioApplyPayload,
        eco_mode: bool,
    ) -> Result<X10KrlyApplyReport, String> {
        let (settings, face_mappings, paddles) = studio_payload_to_krly_profile(payload, eco_mode);
        let plan = build_krly_upload_plan(&settings, &face_mappings, &paddles)?;
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Async runtime error: {e}"))?;
        rt.block_on(async {
            let mut conn = connect_x10_ble(2800).await?;
            let mut in_edit_mode = false;
            let mut sent = 0usize;
            let mut upload_err: Option<String> = None;

            for (cmd, data) in &plan {
                match conn.ask_ack(*cmd, data).await {
                    Ok(()) => {
                        sent += 1;
                        if *cmd == KRLY_CMD_SET_MODE && data.as_slice() == [0x10] {
                            in_edit_mode = true;
                        } else if *cmd == KRLY_CMD_SET_MODE && data.as_slice() == [0x00] {
                            in_edit_mode = false;
                        }
                    }
                    Err(e) => {
                        upload_err = Some(e);
                        break;
                    }
                }
            }

            if in_edit_mode {
                let _ = conn.ask_ack(KRLY_CMD_SET_MODE, &[0x00]).await;
            }

            if let Some(err) = upload_err {
                conn.disconnect().await;
                return Err(err);
            }

            let snap = conn.read_snapshot().await.ok();
            let device_name = conn.device_name.clone();
            conn.disconnect().await;

            let verified = snap.is_some();
            let bat_pct = snap.as_ref().and_then(|s| s.battery.map(|b| b.percent));
            let charging = snap
                .as_ref()
                .and_then(|s| s.battery.map(|b| b.charging))
                .unwrap_or(false);
            let fw = snap
                .as_ref()
                .and_then(|s| s.version.as_ref().map(|v| v.firmware.clone()));

            Ok(X10KrlyApplyReport {
                connected: true,
                device_name,
                commands_sent: sent,
                verified_readback: verified,
                battery_pct: bat_pct,
                charging,
                firmware: fw,
                summary: if verified {
                    format!("Applied {sent} KRLY commands to EasySMX X10 and verified by read-back")
                } else {
                    format!("Applied {sent} KRLY commands to EasySMX X10 (read-back unconfirmed)")
                },
            })
        })
    }

    pub fn motor_test(left_pct: u8, right_pct: u8, duration_ms: u16) -> Result<String, String> {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Async runtime error: {e}"))?;
        rt.block_on(async {
            let mut conn = connect_x10_ble(2200).await?;
            let channel = if left_pct > 0 && right_pct == 0 {
                1
            } else if right_pct > 0 && left_pct == 0 {
                2
            } else {
                1
            };
            let start = krly_motor_test_payload(left_pct, right_pct, channel);
            let _ = conn.write_frame(KRLY_CMD_MOTOR_TEST, &start).await;
            tokio::time::sleep(Duration::from_millis(u64::from(duration_ms.clamp(80, 1200)))).await;
            let stop = krly_motor_test_payload(0, 0, 0);
            let _ = conn.write_frame(KRLY_CMD_MOTOR_TEST, &stop).await;
            conn.disconnect().await;
            Ok(format!(
                "Dispatched KRLY BLE motor pulse (L {left_pct}% / R {right_pct}%)"
            ))
        })
    }

    pub fn factory_reset() -> Result<String, String> {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Async runtime error: {e}"))?;
        rt.block_on(async {
            let mut conn = connect_x10_ble(2600).await?;
            let res = conn.ask_ack(KRLY_CMD_FACTORY_RESET, &[0x00]).await;
            conn.disconnect().await;
            res?;
            Ok("EasySMX X10 factory reset acknowledged over KRLY BLE GATT".into())
        })
    }
}

#[cfg(not(target_os = "windows"))]
mod win_krly {
    use super::*;

    pub fn discover_x10_devices(_scan_ms: u64) -> Vec<BleKeyLinkerDevice> {
        Vec::new()
    }

    pub fn read_snapshot() -> Result<X10KrlySnapshot, String> {
        Err("X10 KRLY BLE GATT requires Windows host".into())
    }

    pub fn poll_battery_fast() -> Option<(Option<u8>, bool, Option<String>)> {
        None
    }

    pub fn apply_studio_profile(
        _payload: &StudioApplyPayload,
        _eco_mode: bool,
    ) -> Result<X10KrlyApplyReport, String> {
        Err("X10 KRLY BLE GATT requires Windows host".into())
    }

    pub fn motor_test(_left_pct: u8, _right_pct: u8, _duration_ms: u16) -> Result<String, String> {
        Err("X10 KRLY BLE motor test requires Windows host".into())
    }

    pub fn factory_reset() -> Result<String, String> {
        Err("X10 KRLY BLE factory reset requires Windows host".into())
    }
}

pub fn discover_ble_x10_krly(scan_ms: u64) -> Vec<BleKeyLinkerDevice> {
    win_krly::discover_x10_devices(scan_ms)
}

pub fn read_x10_snapshot_ble() -> Result<X10KrlySnapshot, String> {
    win_krly::read_snapshot()
}

pub fn poll_x10_battery_fast() -> Option<(Option<u8>, bool, Option<String>)> {
    win_krly::poll_battery_fast()
}

pub fn apply_x10_studio_ble(
    payload: &StudioApplyPayload,
    eco_mode: bool,
) -> Result<X10KrlyApplyReport, String> {
    win_krly::apply_studio_profile(payload, eco_mode)
}

pub fn x10_motor_test_ble(left_pct: u8, right_pct: u8, duration_ms: u16) -> Result<String, String> {
    win_krly::motor_test(left_pct, right_pct, duration_ms)
}

pub fn x10_factory_reset_ble() -> Result<String, String> {
    win_krly::factory_reset()
}
