pub mod ble_keylinker;
pub mod ble_x10_krly;
pub mod d10_winusb;
pub mod diagnostics;
pub mod gamesir_hid;
pub mod rgb_effects;
pub mod screen_serial;
pub mod usb_pnp;
pub mod xinput;

use serde::{Deserialize, Serialize};

pub use ble_keylinker::{
    apply_eco_mode_ble, apply_lighting_fast_ble, apply_studio_ble_transaction,
    build_discovery_probe_sequence, cached_ble_keylinker_devices, cached_ble_telemetry,
    clear_cached_ble_telemetry, decode_lighting_mode_label, discover_unpaired_ble_keylinker,
    is_keylinker_peripheral, parse_ble_mac_u64, parse_keylinker_power_payload,
    poll_keylinker_battery_fast, read_controller_lighting_ble, read_controller_macros_ble,
    scan_ble_keylinker_devices, start_rgb_effect_stream_ble, stop_rgb_effect_stream_ble,
    store_cached_ble_telemetry, store_cached_ble_telemetry_exact, transmit_ble_keylinker_packets,
    validate_gatt_service_uuid, verify_outbound_ble_packets, BleApplyTransactionReport,
    BleGattTransferReport, BleKeyLinkerDevice, ControllerLightingReadout, ControllerMacrosReadout,
    EcoModeApplyReport, FastLightingApplyReport, ProbePacket, ReadMacroSlot, ReadMacroStep,
    BATTERY_LEVEL_CHAR_UUID, BATTERY_SERVICE_UUID, CONFIG_NOTIFY, CONFIG_SERVICE, CONFIG_WRITE,
    OTA_SERVICE,
};
pub use ble_x10_krly::{
    apply_x10_studio_ble, cached_x10_telemetry, clear_cached_x10_telemetry, discover_ble_x10_krly,
    is_x10_krly_candidate_name, poll_x10_battery_fast, read_x10_snapshot_ble,
    x10_factory_reset_ble, x10_motor_test_ble, X10KrlyApplyReport, X10KrlySnapshot,
};
pub use d10_winusb::{probe_d10_winusb, pulse_d10_winusb_rumble, D10WinUsbProbeReport};
pub use gamesir_hid::{
    apply_eco_mode_gamesir_hid, apply_gamesir_advanced_hid, apply_gamesir_full_hid,
    apply_gamesir_rgb_fast_hid, apply_gamesir_studio_hid, cached_gamesir_telemetry,
    clear_cached_gamesir_telemetry, close_gamesir_rumble_stream_hid, gamesir_calibration_hid,
    gamesir_rumble_test_hid, gamesir_switch_profile_hid, poll_gamesir_telemetry_fast,
    probe_gamesir_hid, pulse_gamesir_rumble_hid, read_gamesir_bank_hid, read_gamesir_home_ring_hid,
    read_gamesir_lighting_hid, set_gamesir_rumble_continuous_hid, write_gamesir_bank_hid,
    write_gamesir_home_ring_hid, write_gamesir_lighting_hid, GameSirHidApplyReport,
    GameSirHidProbeReport,
};
pub use rgb_effects::{
    evaluate_rgb_effect_frame, publish_live_audio_rgb_metrics, publish_live_screen_rgb,
    read_live_audio_rgb_metrics, read_live_screen_rgb, LiveAudioRgbMetrics, LivePadTelemetry,
    LiveRgbFrame, RgbEffectStreamConfig,
};
pub use screen_serial::{
    is_valid_com_port_name, probe_screen_com_ports_live, upload_animation_to_x20_pro_screen,
    upload_still_to_x20_pro_screen,
};
pub use diagnostics::{
    CalibrationStatus, PollingHistogramBucket, TesterDiagnosticsEngine, TesterMetricsReport,
};
pub use usb_pnp::{
    classify_pnp_instances, enumerate_pnp_instance_ids, enumerate_windows_links,
    match_os_battery_for_model, read_os_bluetooth_controller_batteries, DetectedUsbLink,
    OsBluetoothBatteryReading, UsbLinkKind,
};
pub use xinput::{
    find_first_connected_slot, poll_all_xinput_slots, poll_xinput_buttons_fast, poll_xinput_slot,
    pulse_xinput_rumble, set_xinput_rumble_continuous, XInputSnapshot, XINPUT_BTN_GUIDE,
    XINPUT_BTN_RB, XINPUT_BTN_START,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveHardwareReport {
    pub xinput_slots: Vec<XInputSnapshot>,
    pub usb_links: Vec<DetectedUsbLink>,
    pub ble_devices: Vec<BleKeyLinkerDevice>,
    pub active_transport_summary: String,
    pub ota_service_blocked: bool,
}

pub fn scan_live_hardware() -> LiveHardwareReport {
    scan_live_hardware_with_ble(true)
}

pub fn scan_live_hardware_fast() -> LiveHardwareReport {
    scan_live_hardware_with_ble(false)
}

pub fn scan_live_hardware_with_ble(active_ble_scan: bool) -> LiveHardwareReport {
    let xinput_slots = poll_all_xinput_slots();
    let pnp_ids = enumerate_pnp_instance_ids();
    let usb_links = classify_pnp_instances(&pnp_ids);

    // Only include genuinely live advertising BLE peripherals (KeyLinker + X10 KRLY GATT)
    let mut ble_devices: Vec<BleKeyLinkerDevice> = if active_ble_scan {
        let mut list = discover_unpaired_ble_keylinker(1500);
        for x10 in discover_ble_x10_krly(900) {
            if !list.iter().any(|d| d.address == x10.address) {
                list.push(x10);
            }
        }
        list
    } else {
        cached_ble_keylinker_devices()
    }
    .into_iter()
    .filter(|d| d.present)
    .collect();
    ble_devices.sort_by(|a, b| a.address.cmp(&b.address));

    let live_xinput = xinput_slots.iter().filter(|s| s.connected).count();
    let active_transport_summary = if live_xinput > 0 || !ble_devices.is_empty() {
        format!(
            "{live_xinput} XInput active · {} USB/HID link(s) · {} live BLE peripheral(s)",
            usb_links.len(),
            ble_devices.len()
        )
    } else {
        "No live controller detected (standby)".into()
    };

    LiveHardwareReport {
        xinput_slots,
        usb_links,
        ble_devices,
        active_transport_summary,
        ota_service_blocked: true,
    }
}
