use serde::{Deserialize, Serialize};

use crate::discovery::Capabilities;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum ControllerModelId {
    X20,
    X20Pro,
    X15,
    X10,
    X05Pro,
    D10,
    Dune,
    #[serde(rename = "gamesir_g7_pro_8k", alias = "gamesir_g7_pro8k")]
    GamesirG7Pro8k,
    GamesirG7Pro,
    #[serde(rename = "gamesir_cyclone_2", alias = "gamesir_cyclone2")]
    GamesirCyclone2,
    #[serde(rename = "gamesir_tarantula_pro_8k", alias = "gamesir_tarantula_pro8k")]
    GamesirTarantulaPro8k,
    GamesirG7Se,
    GenericKeylinker,
    GenericXinput,
}

impl ControllerModelId {
    pub fn is_gamesir(self) -> bool {
        matches!(
            self,
            Self::GamesirG7Pro8k
                | Self::GamesirG7Pro
                | Self::GamesirCyclone2
                | Self::GamesirTarantulaPro8k
                | Self::GamesirG7Se
        )
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ConnectionMode {
    UsbWired,
    Dongle24G,
    BluetoothBle,
    VirtualBridge,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ControllerFinish {
    pub id: String,
    pub label: String,
    pub front_image: String,
    pub rear_image: String,
    pub swatch_hex: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ControllerCatalogEntry {
    pub id: ControllerModelId,
    pub name: String,
    pub vendor: String,
    pub tagline: String,
    pub accent_hex: String,
    pub image_path: String,
    pub rear_image_path: String,
    pub finishes: Vec<ControllerFinish>,
    pub max_polling_hz: u16,
    pub has_screen: bool,
    pub has_rgb: bool,
    pub has_gyro: bool,
    pub has_trigger_haptics: bool,
    pub motor_count: u8,
    pub macro_slots: Vec<String>,
    pub native_supported: bool,
    pub keylinker_capable: bool,
    pub default_capabilities: Capabilities,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlayerSlot {
    pub slot_index: u8,
    pub model_id: ControllerModelId,
    pub display_name: String,
    pub nickname: String,
    pub connected: bool,
    pub connection: ConnectionMode,
    pub transport_label: String,
    pub battery_pct: Option<u8>,
    pub battery_label: String,
    pub polling_hz: u16,
    pub firmware: String,
    pub eco_mode: bool,
    pub discovery_mode: String,
    pub accent_hex: String,
    pub finish_id: String,
    pub image_path: String,
    pub rear_image_path: String,
    pub available_finishes: Vec<ControllerFinish>,
    pub has_screen: bool,
    pub has_rgb: bool,
    pub has_gyro: bool,
    pub has_trigger_haptics: bool,
    pub motor_count: u8,
    pub macro_slots: Vec<String>,
    pub native_supported: bool,
    pub capabilities: Capabilities,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameEntry {
    pub id: String,
    pub title: String,
    pub platform: String,
    pub install_dir: String,
    pub profile_name: String,
    pub genre: String,
    pub accent_hex: String,
    pub matched_catalog_id: Option<String>,
    pub launch_uri: String,
    pub exe_path: Option<String>,
    pub cover_data_uri: Option<String>,
    pub hero_data_uri: Option<String>,
    pub logo_data_uri: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DailyGamePick {
    pub date_key: String,
    pub game_id: String,
    pub title: String,
    pub genre: String,
    pub platform: String,
    pub profile_name: String,
    pub reason: String,
    pub catalog_size: usize,
    pub matched_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProtocolSelfTestReport {
    pub passed: bool,
    pub crc_table_ok: bool,
    pub scramble_roundtrip_ok: bool,
    pub ota_guard_ok: bool,
    pub sample_menu_packet_hex: String,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppState {
    pub slots: Vec<PlayerSlot>,
    pub active_slot: u8,
    pub games: Vec<GameEntry>,
    pub daily_pick: Option<DailyGamePick>,
    pub catalog_game_count: usize,
    pub demo_scenario: String,
    pub protocol_verified: bool,
    pub milestone: String,
}

fn finish(id: &str, label: &str, front: &str, rear: &str, swatch_hex: &str) -> ControllerFinish {
    ControllerFinish {
        id: id.into(),
        label: label.into(),
        front_image: front.into(),
        rear_image: rear.into(),
        swatch_hex: swatch_hex.into(),
    }
}

fn slots_vec(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| (*s).to_string()).collect()
}

pub fn controller_catalog() -> Vec<ControllerCatalogEntry> {
    let x20_caps = Capabilities::standard_x20();
    let pro_caps = Capabilities::full_featured_x20_pro();
    let generic_kl_caps = Capabilities {
        sticks: 0x03,
        triggers: 0x03,
        motors: 0x05,
        turbo: 0x01,
        macros: 0xC3,
        changekey: 0x03,
        lighting: 0x01,
        engine: 0x02,
        nfc: 0x00,
        sensor: 0x00,
        raw_hex: "03030501c30301020000".to_string(),
    };
    let generic_xi_caps = Capabilities {
        sticks: 0x03,
        triggers: 0x03,
        motors: 0x03,
        turbo: 0x00,
        macros: 0x00,
        changekey: 0x00,
        lighting: 0x00,
        engine: 0x00,
        nfc: 0x00,
        sensor: 0x00,
        raw_hex: "03030300000000000000".to_string(),
    };

    vec![
        ControllerCatalogEntry {
            id: ControllerModelId::X20Pro,
            name: "EasySMX X20 Pro".into(),
            vendor: "EasySMX".into(),
            tagline: "Front color display, TMR sticks, M1-M6 paddles, 4-motor haptics, RGB".into(),
            accent_hex: "#3D8BFF".into(),
            image_path: "/controllers/x20_pro/front-full.webp".into(),
            rear_image_path: "/controllers/x20_pro/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Graphite",
                    "/controllers/x20_pro/front-full.webp",
                    "/controllers/x20_pro/rear-full.webp",
                    "#2A3342",
                ),
                finish(
                    "white",
                    "Frost White",
                    "/controllers/x20_pro/finishes/white/front-full.webp",
                    "/controllers/x20_pro/finishes/white/rear-full.webp",
                    "#E2E8F0",
                ),
            ],
            max_polling_hz: 1000,
            has_screen: true,
            has_rgb: true,
            has_gyro: true,
            has_trigger_haptics: true,
            motor_count: 4,
            macro_slots: slots_vec(&["M1", "M2", "M3", "M4", "M5", "M6"]),
            native_supported: true,
            keylinker_capable: true,
            default_capabilities: pro_caps.clone(),
        },
        ControllerCatalogEntry {
            id: ControllerModelId::X20,
            name: "EasySMX X20".into(),
            vendor: "EasySMX".into(),
            tagline: "Hall sticks, dual-stage trigger locks, M1-M4 paddles, gyro".into(),
            accent_hex: "#3D8BFF".into(),
            image_path: "/controllers/x20/front-full.webp".into(),
            rear_image_path: "/controllers/x20/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Glacier White",
                    "/controllers/x20/front-full.webp",
                    "/controllers/x20/rear-full.webp",
                    "#E5EAF2",
                ),
                finish(
                    "black",
                    "Obsidian Black",
                    "/controllers/x20/finishes/black/front-full.webp",
                    "/controllers/x20/finishes/black/rear-full.webp",
                    "#181E29",
                ),
            ],
            max_polling_hz: 1000,
            has_screen: false,
            has_rgb: false,
            has_gyro: true,
            has_trigger_haptics: false,
            motor_count: 2,
            macro_slots: slots_vec(&["M1", "M2", "M3", "M4"]),
            native_supported: true,
            keylinker_capable: true,
            default_capabilities: x20_caps.clone(),
        },
        ControllerCatalogEntry {
            id: ControllerModelId::Dune,
            name: "EasySMX Dune 8K".into(),
            vendor: "EasySMX".into(),
            tagline: "TMR sticks, 4-motor haptics, M1-M4 paddles, 8000 Hz capable".into(),
            accent_hex: "#3D8BFF".into(),
            image_path: "/controllers/dune/front-full.webp".into(),
            rear_image_path: "/controllers/dune/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Dune Amber",
                    "/controllers/dune/front-full.webp",
                    "/controllers/dune/rear-full.webp",
                    "#D89A3C",
                ),
                finish(
                    "black",
                    "Carbon Black",
                    "/controllers/dune/finishes/black/front-full.webp",
                    "/controllers/dune/finishes/black/rear-full.webp",
                    "#1E222A",
                ),
            ],
            max_polling_hz: 8000,
            has_screen: false,
            has_rgb: false,
            has_gyro: true,
            has_trigger_haptics: true,
            motor_count: 4,
            macro_slots: slots_vec(&["M1", "M2", "M3", "M4"]),
            native_supported: false,
            keylinker_capable: false,
            default_capabilities: x20_caps.clone(),
        },
        ControllerCatalogEntry {
            id: ControllerModelId::D10,
            name: "EasySMX D10".into(),
            vendor: "EasySMX".into(),
            tagline: "TMR sticks, WinUSB direct config, 6-axis IMU Motion, M1-M2 paddles".into(),
            accent_hex: "#3D8BFF".into(),
            image_path: "/controllers/d10/front-full.webp".into(),
            rear_image_path: "/controllers/d10/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Void Black",
                    "/controllers/d10/front-full.webp",
                    "/controllers/d10/rear-full.webp",
                    "#191E28",
                ),
                finish(
                    "green",
                    "Verdant Green",
                    "/controllers/d10/finishes/green/front-full.webp",
                    "/controllers/d10/finishes/green/rear-full.webp",
                    "#22C55E",
                ),
                finish(
                    "purple",
                    "Violet Dusk",
                    "/controllers/d10/finishes/purple/front-full.webp",
                    "/controllers/d10/finishes/purple/rear-full.webp",
                    "#7C3AED",
                ),
            ],
            max_polling_hz: 1000,
            has_screen: false,
            has_rgb: false,
            has_gyro: true,
            has_trigger_haptics: false,
            motor_count: 2,
            macro_slots: slots_vec(&["M1", "M2"]),
            native_supported: true,
            keylinker_capable: false,
            default_capabilities: x20_caps.clone(),
        },
        ControllerCatalogEntry {
            id: ControllerModelId::X10,
            name: "EasySMX X10".into(),
            vendor: "EasySMX".into(),
            tagline: "Mechanical switches, native KRLY BLE GATT, M1-M2 paddles, hardware turbo".into(),
            accent_hex: "#3D8BFF".into(),
            image_path: "/controllers/x10/front-full.webp".into(),
            rear_image_path: "/controllers/x10/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Slate White",
                    "/controllers/x10/front-full.webp",
                    "/controllers/x10/rear-full.webp",
                    "#CBD5E1",
                ),
                finish(
                    "silver",
                    "Brushed Silver",
                    "/controllers/x10/finishes/silver/front-full.webp",
                    "/controllers/x10/finishes/silver/rear-full.webp",
                    "#94A3B8",
                ),
            ],
            max_polling_hz: 1000,
            has_screen: false,
            has_rgb: false,
            has_gyro: false,
            has_trigger_haptics: false,
            motor_count: 2,
            macro_slots: slots_vec(&["M1", "M2"]),
            native_supported: true,
            keylinker_capable: false,
            default_capabilities: x20_caps.clone(),
        },
        ControllerCatalogEntry {
            id: ControllerModelId::X15,
            name: "EasySMX X15".into(),
            vendor: "EasySMX".into(),
            tagline: "Hall sticks, M1-M2 paddles, full PC Mode remapping and curves".into(),
            accent_hex: "#3D8BFF".into(),
            image_path: "/controllers/x15/front-full.webp".into(),
            rear_image_path: "/controllers/x15/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Nocturne",
                    "/controllers/x15/front-full.webp",
                    "/controllers/x15/rear-full.webp",
                    "#2B3042",
                ),
                finish(
                    "starfield",
                    "Starfield",
                    "/controllers/x15/finishes/starfield/front-full.webp",
                    "/controllers/x15/finishes/starfield/rear-full.webp",
                    "#C8D0E0",
                ),
                finish(
                    "wukong",
                    "Wukong Edition",
                    "/controllers/x15/finishes/wukong/front-full.webp",
                    "/controllers/x15/finishes/wukong/rear-full.webp",
                    "#B45309",
                ),
            ],
            max_polling_hz: 1000,
            has_screen: false,
            has_rgb: false,
            has_gyro: false,
            has_trigger_haptics: false,
            motor_count: 2,
            macro_slots: slots_vec(&["M1", "M2"]),
            native_supported: false,
            keylinker_capable: false,
            default_capabilities: x20_caps.clone(),
        },
        ControllerCatalogEntry {
            id: ControllerModelId::X05Pro,
            name: "EasySMX X05 Pro".into(),
            vendor: "EasySMX".into(),
            tagline: "Dual-stage triggers, 2 grip motors, M1-M2 paddles, full PC Mode".into(),
            accent_hex: "#3D8BFF".into(),
            image_path: "/controllers/x05_pro/front-full.webp".into(),
            rear_image_path: "/controllers/x05_pro/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Carbon",
                    "/controllers/x05_pro/front-full.webp",
                    "/controllers/x05_pro/rear-full.webp",
                    "#1E293B",
                ),
                finish(
                    "white",
                    "Cloud White",
                    "/controllers/x05_pro/finishes/white/front-full.webp",
                    "/controllers/x05_pro/finishes/white/rear-full.webp",
                    "#E2E8F0",
                ),
                finish(
                    "purple",
                    "Iris Purple",
                    "/controllers/x05_pro/finishes/purple/front-full.webp",
                    "/controllers/x05_pro/finishes/purple/rear-full.webp",
                    "#7C3AED",
                ),
            ],
            max_polling_hz: 1000,
            has_screen: false,
            has_rgb: false,
            has_gyro: false,
            has_trigger_haptics: false,
            motor_count: 2,
            macro_slots: slots_vec(&["M1", "M2"]),
            native_supported: false,
            keylinker_capable: false,
            default_capabilities: x20_caps.clone(),
        },
        ControllerCatalogEntry {
            id: ControllerModelId::GamesirG7Pro8k,
            name: "GameSir G7 Pro 8K".into(),
            vendor: "GameSir".into(),
            tagline: "PC 8000 Hz wired & 2.4 GHz, Gen-2 TMR sticks, 0.1% deadzones, 4-quad Home Ring, L4/R4 + L5/R5, 6-axis gyro".into(),
            accent_hex: "#EF4444".into(),
            image_path: "/controllers/gamesir_g7_pro_8k/front-full.webp".into(),
            rear_image_path: "/controllers/gamesir_g7_pro_8k/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "8K Starfield Black",
                    "/controllers/gamesir_g7_pro_8k/front-full.webp",
                    "/controllers/gamesir_g7_pro_8k/rear-full.webp",
                    "#1E293B",
                ),
                finish(
                    "shadow_ember",
                    "Shadow Ember",
                    "/controllers/gamesir_g7_pro_8k/finishes/shadow_ember/front-full.webp",
                    "/controllers/gamesir_g7_pro_8k/finishes/shadow_ember/rear-full.webp",
                    "#DC2626",
                ),
                finish(
                    "mech_white",
                    "Mech White",
                    "/controllers/gamesir_g7_pro_8k/finishes/mech_white/front-full.webp",
                    "/controllers/gamesir_g7_pro_8k/finishes/mech_white/rear-full.webp",
                    "#E2E8F0",
                ),
                finish(
                    "cobalt_pro",
                    "Cobalt Pulse",
                    "/controllers/gamesir_g7_pro_8k/finishes/cobalt_pro/front-full.webp",
                    "/controllers/gamesir_g7_pro_8k/finishes/cobalt_pro/rear-full.webp",
                    "#2563EB",
                ),
            ],
            max_polling_hz: 8000,
            has_screen: false,
            has_rgb: true,
            has_gyro: true,
            has_trigger_haptics: false,
            motor_count: 2,
            macro_slots: slots_vec(&["L4", "R4", "L5", "R5"]),
            native_supported: true,
            keylinker_capable: false,
            default_capabilities: Capabilities {
                motors: 2,
                lighting: 1,
                sensor: 1,
                ..x20_caps.clone()
            },
        },
        ControllerCatalogEntry {
            id: ControllerModelId::GamesirG7Pro,
            name: "GameSir G7 Pro".into(),
            vendor: "GameSir".into(),
            tagline: "Tri-mode Xbox/PC/Android, 1000 Hz, TMR sticks, 4-motor impulse triggers + Force/Sync, L4/R4 + L5/R5, Dock".into(),
            accent_hex: "#EF4444".into(),
            image_path: "/controllers/gamesir_g7_pro/front-full.webp".into(),
            rear_image_path: "/controllers/gamesir_g7_pro/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Mech White",
                    "/controllers/gamesir_g7_pro/front-full.webp",
                    "/controllers/gamesir_g7_pro/rear-full.webp",
                    "#E2E8F0",
                ),
                finish(
                    "shadow_ember",
                    "Shadow Ember",
                    "/controllers/gamesir_g7_pro/finishes/shadow_ember/front-full.webp",
                    "/controllers/gamesir_g7_pro/finishes/shadow_ember/rear-full.webp",
                    "#B91C1C",
                ),
                finish(
                    "obsidian_gold",
                    "Obsidian Gold",
                    "/controllers/gamesir_g7_pro/finishes/obsidian_gold/front-full.webp",
                    "/controllers/gamesir_g7_pro/finishes/obsidian_gold/rear-full.webp",
                    "#CA8A04",
                ),
                finish(
                    "cobalt_blue",
                    "Cobalt Blue",
                    "/controllers/gamesir_g7_pro/finishes/cobalt_blue/front-full.webp",
                    "/controllers/gamesir_g7_pro/finishes/cobalt_blue/rear-full.webp",
                    "#2563EB",
                ),
            ],
            max_polling_hz: 1000,
            has_screen: false,
            has_rgb: false,
            has_gyro: true,
            has_trigger_haptics: true,
            motor_count: 4,
            macro_slots: slots_vec(&["L4", "R4", "L5", "R5"]),
            native_supported: true,
            keylinker_capable: false,
            default_capabilities: Capabilities {
                lighting: 0,
                ..pro_caps
            },
        },
        ControllerCatalogEntry {
            id: ControllerModelId::GamesirCyclone2,
            name: "GameSir Cyclone 2".into(),
            vendor: "GameSir".into(),
            tagline: "Mag-Res TMR sticks, 4-zone keyframe RGB, 6-axis Aim+Tilt gyro, 2-stage trigger stops, L4/R4 paddles".into(),
            accent_hex: "#EF4444".into(),
            image_path: "/controllers/gamesir_cyclone_2/front-full.webp".into(),
            rear_image_path: "/controllers/gamesir_cyclone_2/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Shadow Black",
                    "/controllers/gamesir_cyclone_2/front-full.webp",
                    "/controllers/gamesir_cyclone_2/rear-full.webp",
                    "#111827",
                ),
                finish(
                    "phantom_white",
                    "Phantom White",
                    "/controllers/gamesir_cyclone_2/finishes/phantom_white/front-full.webp",
                    "/controllers/gamesir_cyclone_2/finishes/phantom_white/rear-full.webp",
                    "#E2E8F0",
                ),
            ],
            max_polling_hz: 1000,
            has_screen: false,
            has_rgb: true,
            has_gyro: true,
            has_trigger_haptics: false,
            motor_count: 2,
            macro_slots: slots_vec(&["L4", "R4"]),
            native_supported: true,
            keylinker_capable: false,
            default_capabilities: Capabilities {
                lighting: 1,
                sensor: 1,
                ..x20_caps.clone()
            },
        },
        ControllerCatalogEntry {
            id: ControllerModelId::GamesirTarantulaPro8k,
            name: "GameSir Tarantula Pro 8K".into(),
            vendor: "GameSir".into(),
            tagline: "8000 Hz symmetrical wired pad, 9 programmable buttons, rotating ABXY, HD Rumble, NFC, 6-axis gyro".into(),
            accent_hex: "#F97316".into(),
            image_path: "/controllers/gamesir_tarantula_pro_8k/front-full.webp".into(),
            rear_image_path: "/controllers/gamesir_tarantula_pro_8k/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Ember Orange",
                    "/controllers/gamesir_tarantula_pro_8k/front-full.webp",
                    "/controllers/gamesir_tarantula_pro_8k/rear-full.webp",
                    "#F97316",
                ),
                finish(
                    "stealth_black",
                    "Stealth Black",
                    "/controllers/gamesir_tarantula_pro_8k/finishes/stealth_black/front-full.webp",
                    "/controllers/gamesir_tarantula_pro_8k/finishes/stealth_black/rear-full.webp",
                    "#1E293B",
                ),
            ],
            max_polling_hz: 8000,
            has_screen: false,
            has_rgb: false,
            has_gyro: true,
            has_trigger_haptics: false,
            motor_count: 2,
            macro_slots: slots_vec(&["L4", "R4", "C1", "C2", "C3", "C4", "T1", "T2", "T3"]),
            native_supported: true,
            keylinker_capable: false,
            default_capabilities: Capabilities {
                lighting: 0,
                nfc: 1,
                sensor: 1,
                ..x20_caps.clone()
            },
        },
        ControllerCatalogEntry {
            id: ControllerModelId::GamesirG7Se,
            name: "GameSir G7 SE".into(),
            vendor: "GameSir".into(),
            tagline: "Wired Xbox/PC 1000 Hz, Hall Effect sticks & triggers, 4-motor impulse triggers, L4/R4 paddles, 3 profiles".into(),
            accent_hex: "#EF4444".into(),
            image_path: "/controllers/gamesir_g7_se/front-full.webp".into(),
            rear_image_path: "/controllers/gamesir_g7_se/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Glacier White",
                    "/controllers/gamesir_g7_se/front-full.webp",
                    "/controllers/gamesir_g7_se/rear-full.webp",
                    "#F8FAFC",
                ),
                finish(
                    "obsidian_black",
                    "Obsidian Black",
                    "/controllers/gamesir_g7_se/finishes/obsidian_black/front-full.webp",
                    "/controllers/gamesir_g7_se/finishes/obsidian_black/rear-full.webp",
                    "#1F2937",
                ),
                finish(
                    "violet",
                    "Violet Faceplate",
                    "/controllers/gamesir_g7_se/finishes/violet/front-full.webp",
                    "/controllers/gamesir_g7_se/finishes/violet/rear-full.webp",
                    "#8B5CF6",
                ),
                finish(
                    "cobalt_blue",
                    "Cobalt Blue",
                    "/controllers/gamesir_g7_se/finishes/cobalt_blue/front-full.webp",
                    "/controllers/gamesir_g7_se/finishes/cobalt_blue/rear-full.webp",
                    "#2563EB",
                ),
                finish(
                    "ember_orange",
                    "Sunset Orange",
                    "/controllers/gamesir_g7_se/finishes/ember_orange/front-full.webp",
                    "/controllers/gamesir_g7_se/finishes/ember_orange/rear-full.webp",
                    "#EA580C",
                ),
            ],
            max_polling_hz: 1000,
            has_screen: false,
            has_rgb: false,
            has_gyro: false,
            has_trigger_haptics: true,
            motor_count: 4,
            macro_slots: slots_vec(&["L4", "R4"]),
            native_supported: true,
            keylinker_capable: false,
            default_capabilities: Capabilities {
                lighting: 0,
                sensor: 0,
                ..x20_caps
            },
        },
        ControllerCatalogEntry {
            id: ControllerModelId::GenericKeylinker,
            name: "Generic KeyLinker BLE".into(),
            vendor: "Auto-Discovery".into(),
            tagline: "Probes HOST_GUID and HOST_MENU Kind 1 to unlock supported pages safely".into(),
            accent_hex: "#3D8BFF".into(),
            image_path: "/controllers/x20/front-full.webp".into(),
            rear_image_path: "/controllers/x20/rear-full.webp".into(),
            finishes: vec![finish(
                "native",
                "Standard",
                "/controllers/x20/front-full.webp",
                "/controllers/x20/rear-full.webp",
                "#94A3B8",
            )],
            max_polling_hz: 250,
            has_screen: false,
            has_rgb: true,
            has_gyro: false,
            has_trigger_haptics: false,
            motor_count: 2,
            macro_slots: slots_vec(&["M1", "M2", "M3", "M4"]),
            native_supported: true,
            keylinker_capable: true,
            default_capabilities: generic_kl_caps,
        },
        ControllerCatalogEntry {
            id: ControllerModelId::GenericXinput,
            name: "Xbox Series X|S Controller".into(),
            vendor: "Xbox / Standard XInput".into(),
            tagline: "Xbox Series X|S, Elite Series 2 (4 rear paddles), live battery, PC Mode curves/remaps/macros, WASAPI audio haptics, and 3D HUD overlay".into(),
            accent_hex: "#10B981".into(),
            image_path: "/controllers/xbox_series_x/front-full.webp".into(),
            rear_image_path: "/controllers/xbox_series_x/rear-full.webp".into(),
            finishes: vec![
                finish(
                    "native",
                    "Carbon Black",
                    "/controllers/xbox_series_x/front-full.webp",
                    "/controllers/xbox_series_x/rear-full.webp",
                    "#1E293B",
                ),
                finish(
                    "robot_white",
                    "Robot White",
                    "/controllers/xbox_series_x/finishes/robot_white/front-full.webp",
                    "/controllers/xbox_series_x/finishes/robot_white/rear-full.webp",
                    "#E2E8F0",
                ),
                finish(
                    "pulse_red",
                    "Pulse Red",
                    "/controllers/xbox_series_x/finishes/pulse_red/front-full.webp",
                    "/controllers/xbox_series_x/finishes/pulse_red/rear-full.webp",
                    "#DC2626",
                ),
                finish(
                    "shock_blue",
                    "Shock Blue",
                    "/controllers/xbox_series_x/finishes/shock_blue/front-full.webp",
                    "/controllers/xbox_series_x/finishes/shock_blue/rear-full.webp",
                    "#2563EB",
                ),
                finish(
                    "electric_volt",
                    "Electric Volt",
                    "/controllers/xbox_series_x/finishes/electric_volt/front-full.webp",
                    "/controllers/xbox_series_x/finishes/electric_volt/rear-full.webp",
                    "#C6E21A",
                ),
                finish(
                    "velocity_green",
                    "Velocity Green",
                    "/controllers/xbox_series_x/finishes/velocity_green/front-full.webp",
                    "/controllers/xbox_series_x/finishes/velocity_green/rear-full.webp",
                    "#16A34A",
                ),
                finish(
                    "astral_purple",
                    "Astral Purple",
                    "/controllers/xbox_series_x/finishes/astral_purple/front-full.webp",
                    "/controllers/xbox_series_x/finishes/astral_purple/rear-full.webp",
                    "#7C3AED",
                ),
                finish(
                    "elite_series_2",
                    "Elite Series 2 (Paddles)",
                    "/controllers/xbox_series_x/finishes/elite_series_2/front-full.webp",
                    "/controllers/xbox_series_x/finishes/elite_series_2/rear-full.webp",
                    "#64748B",
                ),
            ],
            max_polling_hz: 500,
            has_screen: false,
            has_rgb: false,
            has_gyro: false,
            has_trigger_haptics: false,
            motor_count: 2,
            macro_slots: slots_vec(&["P1", "P2", "P3", "P4"]),
            native_supported: false,
            keylinker_capable: false,
            default_capabilities: generic_xi_caps,
        },
    ]
}

/// Constructs an honest player slot. Hardware connection, battery, and firmware stay
/// unreported until live XInput/HID/BLE hardware verification explicitly supplies them.
pub fn make_slot(
    slot_index: u8,
    model_id: ControllerModelId,
    nickname: Option<String>,
    connection: ConnectionMode,
) -> PlayerSlot {
    make_slot_with_link(slot_index, model_id, nickname, connection, false, None, None)
}

pub fn make_slot_with_link(
    slot_index: u8,
    model_id: ControllerModelId,
    nickname: Option<String>,
    connection: ConnectionMode,
    connected: bool,
    battery_pct: Option<u8>,
    firmware: Option<String>,
) -> PlayerSlot {
    let catalog = controller_catalog();
    let entry = catalog
        .into_iter()
        .find(|c| c.id == model_id)
        .expect("model present in catalog");

    let discovery_mode = match model_id {
        ControllerModelId::X20Pro => "KeyLinker BLE + 160x80 Screen".into(),
        ControllerModelId::X20 => "KeyLinker BLE (4-Level Battery)".into(),
        ControllerModelId::X10 => "KRLY / QMacro BLE GATT (EasyGamepad)".into(),
        ControllerModelId::D10 => "Direct USB / 2.4 GHz WinUSB (PadLab)".into(),
        ControllerModelId::GamesirG7Pro8k => "GameSir VID 0x3537 HID · 8000 Hz".into(),
        ControllerModelId::GamesirG7Pro => "GameSir VID 0x3537 HID · 1000 Hz".into(),
        ControllerModelId::GamesirCyclone2 => "GameSir VID 0x3537 HID (Cyclone 2)".into(),
        ControllerModelId::GamesirTarantulaPro8k => "GameSir VID 0x3537 HID · 8000 Hz".into(),
        ControllerModelId::GamesirG7Se => "GameSir VID 0x3537 HID (G7 SE)".into(),
        ControllerModelId::GenericKeylinker => "Capability-Driven (Read-Only Safe Probe)".into(),
        ControllerModelId::GenericXinput => "Full PC Mode Configuration".into(),
        _ => "Full PC Mode Configuration".into(),
    };

    let first_finish = entry.finishes.first().cloned();
    let finish_id = first_finish
        .as_ref()
        .map(|f| f.id.clone())
        .unwrap_or_else(|| "native".into());
    let front_image = first_finish
        .as_ref()
        .map(|f| f.front_image.clone())
        .unwrap_or(entry.image_path);
    let rear_image = first_finish
        .as_ref()
        .map(|f| f.rear_image.clone())
        .unwrap_or(entry.rear_image_path);

    let transport_label = if !connected {
        "Not detected".into()
    } else {
        match connection {
            ConnectionMode::UsbWired => "Detected · USB Wired".into(),
            ConnectionMode::Dongle24G => "Detected · 2.4 GHz receiver".into(),
            ConnectionMode::BluetoothBle => "Detected · Bluetooth".into(),
            ConnectionMode::VirtualBridge => "Detected · Virtual Bridge".into(),
        }
    };

    let battery_label = if !connected {
        "Not reported".into()
    } else if let Some(pct) = battery_pct {
        format!("{pct}%")
    } else {
        match connection {
            ConnectionMode::UsbWired => "Wired".into(),
            ConnectionMode::Dongle24G => "Not reported (receiver)".into(),
            _ => "Not reported".into(),
        }
    };

    let firmware_label = if !connected {
        "Not reported".into()
    } else if let Some(fw) = firmware {
        fw
    } else if connection == ConnectionMode::Dongle24G {
        "Not readable over XInput".into()
    } else {
        "Not reported".into()
    };

    PlayerSlot {
        slot_index,
        model_id,
        display_name: entry.name.clone(),
        nickname: nickname
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(entry.name),
        connected,
        connection,
        transport_label,
        battery_pct: if connected { battery_pct } else { None },
        battery_label,
        polling_hz: if connected {
            match connection {
                ConnectionMode::BluetoothBle => 250,
                _ => entry.max_polling_hz,
            }
        } else {
            0
        },
        firmware: firmware_label,
        eco_mode: false,
        discovery_mode,
        accent_hex: entry.accent_hex,
        finish_id,
        image_path: front_image,
        rear_image_path: rear_image,
        available_finishes: entry.finishes,
        has_screen: entry.has_screen,
        has_rgb: entry.has_rgb,
        has_gyro: entry.has_gyro,
        has_trigger_haptics: entry.has_trigger_haptics,
        motor_count: entry.motor_count,
        macro_slots: entry.macro_slots,
        native_supported: entry.native_supported,
        capabilities: entry.default_capabilities,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_easysmx_models_have_verified_paddles_motors_and_finishes() {
        let catalog = controller_catalog();
        let pro = catalog
            .iter()
            .find(|c| c.id == ControllerModelId::X20Pro)
            .unwrap();
        assert_eq!(pro.macro_slots, vec!["M1", "M2", "M3", "M4", "M5", "M6"]);
        assert_eq!(pro.motor_count, 4);
        assert!(pro.has_screen && pro.has_rgb && pro.has_trigger_haptics);

        let x20 = catalog
            .iter()
            .find(|c| c.id == ControllerModelId::X20)
            .unwrap();
        assert_eq!(x20.macro_slots, vec!["M1", "M2", "M3", "M4"]);
        assert_eq!(x20.motor_count, 2);
        assert!(!x20.has_rgb && !x20.has_screen);

        let x10 = catalog
            .iter()
            .find(|c| c.id == ControllerModelId::X10)
            .unwrap();
        assert!(x10.native_supported && !x10.keylinker_capable);
        assert_eq!(x10.macro_slots, vec!["M1", "M2"]);
        assert!(!x10.has_rgb && !x10.has_screen && !x10.has_gyro);

        let d10 = catalog
            .iter()
            .find(|c| c.id == ControllerModelId::D10)
            .unwrap();
        assert!(!d10.has_rgb && !d10.has_screen && d10.has_gyro && d10.native_supported);
        assert_eq!(d10.macro_slots, vec!["M1", "M2"]);

        let dune = catalog
            .iter()
            .find(|c| c.id == ControllerModelId::Dune)
            .unwrap();
        assert!(!dune.native_supported && !dune.has_rgb && !dune.has_screen);
        assert_eq!(dune.motor_count, 4);

        for model in [
            ControllerModelId::X20Pro,
            ControllerModelId::X20,
            ControllerModelId::Dune,
            ControllerModelId::D10,
            ControllerModelId::X15,
            ControllerModelId::X10,
            ControllerModelId::X05Pro,
        ] {
            let entry = catalog.iter().find(|c| c.id == model).unwrap();
            assert!(
                entry.finishes.len() >= 2,
                "{:?} should have at least 2 color finishes",
                model
            );
        }
    }

    #[test]
    fn all_controller_model_ids_serialize_to_exact_frontend_keys() {
        let expected = [
            (ControllerModelId::X20, "\"x20\""),
            (ControllerModelId::X20Pro, "\"x20_pro\""),
            (ControllerModelId::X15, "\"x15\""),
            (ControllerModelId::X10, "\"x10\""),
            (ControllerModelId::X05Pro, "\"x05_pro\""),
            (ControllerModelId::D10, "\"d10\""),
            (ControllerModelId::Dune, "\"dune\""),
            (ControllerModelId::GamesirG7Pro8k, "\"gamesir_g7_pro_8k\""),
            (ControllerModelId::GamesirG7Pro, "\"gamesir_g7_pro\""),
            (ControllerModelId::GamesirCyclone2, "\"gamesir_cyclone_2\""),
            (ControllerModelId::GamesirTarantulaPro8k, "\"gamesir_tarantula_pro_8k\""),
            (ControllerModelId::GamesirG7Se, "\"gamesir_g7_se\""),
            (ControllerModelId::GenericKeylinker, "\"generic_keylinker\""),
            (ControllerModelId::GenericXinput, "\"generic_xinput\""),
        ];
        for (variant, json_str) in expected {
            assert_eq!(serde_json::to_string(&variant).unwrap(), json_str);
            assert_eq!(serde_json::from_str::<ControllerModelId>(json_str).unwrap(), variant);
        }
        // Verify GameSir RGB & motor hardware accuracy
        let catalog = controller_catalog();
        let g7_pro = catalog.iter().find(|c| c.id == ControllerModelId::GamesirG7Pro).unwrap();
        assert!(!g7_pro.has_rgb && g7_pro.motor_count == 4 && g7_pro.has_trigger_haptics);
        let g7_8k = catalog.iter().find(|c| c.id == ControllerModelId::GamesirG7Pro8k).unwrap();
        assert!(g7_8k.has_rgb && g7_8k.motor_count == 2 && !g7_8k.has_trigger_haptics);
        let cy2 = catalog.iter().find(|c| c.id == ControllerModelId::GamesirCyclone2).unwrap();
        assert!(cy2.has_rgb && cy2.motor_count == 2 && !cy2.has_trigger_haptics);
        let tar = catalog.iter().find(|c| c.id == ControllerModelId::GamesirTarantulaPro8k).unwrap();
        assert!(!tar.has_rgb && tar.motor_count == 2 && tar.macro_slots.len() == 9);
        let g7_se = catalog.iter().find(|c| c.id == ControllerModelId::GamesirG7Se).unwrap();
        assert!(!g7_se.has_rgb && !g7_se.has_gyro && g7_se.motor_count == 4);
    }

    #[test]
    fn unassigned_or_offline_slot_never_fakes_connected_or_battery() {
        let slot = make_slot(1, ControllerModelId::X20Pro, None, ConnectionMode::Dongle24G);
        assert!(!slot.connected);
        assert_eq!(slot.battery_pct, None);
        assert_eq!(slot.battery_label, "Not reported");
        assert_eq!(slot.firmware, "Not reported");
        assert_eq!(slot.transport_label, "Not detected");
    }
}
