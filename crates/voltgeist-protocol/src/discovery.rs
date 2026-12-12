use serde::{Deserialize, Serialize};

use crate::keylinker::ProtocolError;

pub const SLOT_ORDER: [&str; 8] = ["M1", "M2", "M3", "M4", "M5", "M6", "ML", "MR"];

const DESCRIPTOR_KNOWN_BITS: [u8; 10] = [
    0b0000_0011, // D1 sticks (R=bit0, L=bit1)
    0b0000_0011, // D2 triggers (R=bit0, L=bit1)
    0b0000_1111, // D3 motors (4 bits)
    0b0000_0000, // D4 turbo (whole-byte gate)
    0b1111_1111, // D5 macros M1..MR
    0b0000_0010, // D6 changekey remap select list bit 1
    0b0000_1111, // D7 lighting zones 1..4
    0b0000_0010, // D8 engine bit 1 (kind 6 macro limits)
    0b1111_1111, // D9 nfc / flags
    0b0000_0000, // D10 sensor (whole-byte gate)
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Capabilities {
    pub sticks: u8,
    pub triggers: u8,
    pub motors: u8,
    pub turbo: u8,
    pub macros: u8,
    pub changekey: u8,
    pub lighting: u8,
    pub engine: u8,
    pub nfc: u8,
    pub sensor: u8,
    pub raw_hex: String,
}

impl Capabilities {
    fn bit(value: u8, index: u8) -> bool {
        (value >> index) & 1 != 0
    }

    pub fn has_left_stick(&self) -> bool {
        Self::bit(self.sticks, 1)
    }

    pub fn has_right_stick(&self) -> bool {
        Self::bit(self.sticks, 0)
    }

    pub fn has_left_trigger(&self) -> bool {
        Self::bit(self.triggers, 1)
    }

    pub fn has_right_trigger(&self) -> bool {
        Self::bit(self.triggers, 0)
    }

    pub fn motor_count(&self) -> usize {
        (0..4).filter(|&i| Self::bit(self.motors, i)).count()
    }

    pub fn macro_slots(&self) -> Vec<String> {
        SLOT_ORDER
            .iter()
            .enumerate()
            .filter_map(|(i, name)| Self::bit(self.macros, i as u8).then(|| (*name).to_string()))
            .collect()
    }

    pub fn lighting_zones(&self) -> usize {
        (0..4).filter(|&i| Self::bit(self.lighting, i)).count()
    }

    pub fn remap_select_list(&self) -> bool {
        Self::bit(self.changekey, 1)
    }

    pub fn new_macro_engine(&self) -> bool {
        Self::bit(self.engine, 1)
    }

    pub fn supported_features(&self) -> Vec<String> {
        let mut out = Vec::new();
        if self.sticks != 0 {
            out.push("Sticks".to_string());
        }
        if self.triggers != 0 {
            out.push("Triggers".to_string());
        }
        if self.motors != 0 {
            out.push("Vibration".to_string());
        }
        if self.turbo != 0 {
            out.push("Turbo".to_string());
        }
        if self.macros != 0 {
            out.push("Macros".to_string());
        }
        if self.changekey != 0 {
            out.push("Remapping".to_string());
        }
        if self.lighting != 0 {
            out.push("RGB Lighting".to_string());
        }
        if self.nfc != 0 {
            out.push("NFC".to_string());
        }
        if self.sensor != 0 {
            out.push("Motion Sensor".to_string());
        }
        out
    }

    pub fn unexplained_bits(&self) -> Vec<String> {
        let bytes = parse_hex_bytes(&self.raw_hex).unwrap_or_else(|_| {
            vec![
                self.sticks,
                self.triggers,
                self.motors,
                self.turbo,
                self.macros,
                self.changekey,
                self.lighting,
                self.engine,
                self.nfc,
                self.sensor,
            ]
        });

        let mut out = Vec::new();
        for (offset, val) in bytes.iter().enumerate() {
            let known = DESCRIPTOR_KNOWN_BITS.get(offset).copied().unwrap_or(0);
            for bit in 0..8u8 {
                if (val >> bit) & 1 != 0 && (known >> bit) & 1 == 0 {
                    out.push(format!("D{}.bit{}", offset + 1, bit));
                }
            }
        }
        out
    }

    pub fn full_featured_x20_pro() -> Self {
        Self {
            sticks: 0x03,
            triggers: 0x03,
            motors: 0x0F,
            turbo: 0x01,
            macros: 0x0F,
            changekey: 0x03,
            lighting: 0x07,
            engine: 0x02,
            nfc: 0x00,
            sensor: 0x01,
            raw_hex: "03030f010f0307020001".to_string(),
        }
    }

    pub fn standard_x20() -> Self {
        Self {
            sticks: 0x03,
            triggers: 0x03,
            motors: 0x03,
            turbo: 0x01,
            macros: 0x0F,
            changekey: 0x03,
            lighting: 0x00,
            engine: 0x02,
            nfc: 0x00,
            sensor: 0x00,
            raw_hex: "030303010f0300020000".to_string(),
        }
    }
}

pub fn parse_hex_bytes(hex_str: &str) -> Result<Vec<u8>, ProtocolError> {
    let cleaned: String = hex_str
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-' && *c != ':')
        .collect();
    if cleaned.len() % 2 != 0 {
        return Err(ProtocolError::InvalidHex("odd number of hex characters".into()));
    }
    let mut out = Vec::with_capacity(cleaned.len() / 2);
    for chunk in cleaned.as_bytes().chunks_exact(2) {
        let s = std::str::from_utf8(chunk)
            .map_err(|_| ProtocolError::InvalidHex("non-utf8 hex byte".into()))?;
        let byte = u8::from_str_radix(s, 16)
            .map_err(|_| ProtocolError::InvalidHex(format!("bad byte '{s}'")))?;
        out.push(byte);
    }
    Ok(out)
}

pub fn parse_capabilities(data: &[u8]) -> Result<Capabilities, ProtocolError> {
    if data.len() < 10 {
        return Err(ProtocolError::InvalidDescriptorLength(data.len()));
    }
    let raw_hex = data.iter().map(|b| format!("{b:02x}")).collect::<String>();
    Ok(Capabilities {
        sticks: data[0],
        triggers: data[1],
        motors: data[2],
        turbo: data[3],
        macros: data[4],
        changekey: data[5],
        lighting: data[6],
        engine: data[7],
        nfc: data[8],
        sensor: data[9],
        raw_hex,
    })
}

pub fn decode_macro_limits(data: &[u8]) -> Result<Vec<u16>, ProtocolError> {
    if data.len() % 2 != 0 {
        return Err(ProtocolError::OddMacroLimitBytes(data.len()));
    }
    Ok(data
        .chunks_exact(2)
        .map(|pair| u16::from(pair[0]) | (u16::from(pair[1]) << 8))
        .collect())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapabilitySummary {
    pub left_stick: bool,
    pub right_stick: bool,
    pub left_trigger: bool,
    pub right_trigger: bool,
    pub motor_count: usize,
    pub lighting_zones: usize,
    pub macro_slots: Vec<String>,
    pub remap_select_list: bool,
    pub new_macro_engine: bool,
    pub supported_features: Vec<String>,
    pub unexplained_bits: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveryReport {
    pub device_name: String,
    pub capabilities: Capabilities,
    pub summary: CapabilitySummary,
    pub verified_read_only_tabs: Vec<String>,
    pub write_unlocked: bool,
    pub ota_writes_blocked: bool,
    pub safety_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveryPreset {
    pub id: String,
    pub label: String,
    pub descriptor_hex: String,
    pub notes: String,
}

impl DiscoveryReport {
    pub fn from_raw_hex(device_name: &str, raw_hex: &str) -> Result<Self, ProtocolError> {
        let bytes = parse_hex_bytes(raw_hex)?;
        let capabilities = parse_capabilities(&bytes)?;
        let supported_features = capabilities.supported_features();
        let unexplained_bits = capabilities.unexplained_bits();
        let macro_slots = capabilities.macro_slots();

        let mut verified_read_only_tabs = vec!["Dashboard".to_string(), "Diagnostics".to_string()];
        if capabilities.changekey != 0 || capabilities.turbo != 0 {
            verified_read_only_tabs.push("Buttons".to_string());
        }
        if capabilities.sticks != 0 || capabilities.triggers != 0 {
            verified_read_only_tabs.push("Curves".to_string());
        }
        if capabilities.lighting != 0 {
            verified_read_only_tabs.push("RGB".to_string());
        }
        if capabilities.motors != 0 {
            verified_read_only_tabs.push("Vibration".to_string());
        }
        if !macro_slots.is_empty() {
            verified_read_only_tabs.push("Macros".to_string());
        }

        let summary = CapabilitySummary {
            left_stick: capabilities.has_left_stick(),
            right_stick: capabilities.has_right_stick(),
            left_trigger: capabilities.has_left_trigger(),
            right_trigger: capabilities.has_right_trigger(),
            motor_count: capabilities.motor_count(),
            lighting_zones: capabilities.lighting_zones(),
            macro_slots,
            remap_select_list: capabilities.remap_select_list(),
            new_macro_engine: capabilities.new_macro_engine(),
            supported_features,
            unexplained_bits,
        };

        Ok(Self {
            device_name: device_name.to_string(),
            capabilities,
            summary,
            verified_read_only_tabs,
            write_unlocked: false,
            ota_writes_blocked: true,
            safety_note: "Read-only HOST_MENU capability map verified. Writes stay locked until full settings backup and read-back verification succeed. OTA SET_MODE packets are permanently blocked.".to_string(),
        })
    }

    pub fn builtin_presets() -> Vec<DiscoveryPreset> {
        vec![
            DiscoveryPreset {
                id: "x20-pro".into(),
                label: "EasySMX X20 Pro Reference".into(),
                descriptor_hex: "03 03 0F 01 0F 03 07 02 00 01".into(),
                notes: "Dual sticks/triggers, 4 motors, turbo, M1-M4 macros, 3 RGB zones, motion".into(),
            },
            DiscoveryPreset {
                id: "x20-std".into(),
                label: "EasySMX X20 Standard".into(),
                descriptor_hex: "03 03 03 01 0F 03 00 02 00 00".into(),
                notes: "Hardware RGB/gyro driven by pad combos; protocol reports sticks, triggers, 2 motors, turbo, M1-M4".into(),
            },
            DiscoveryPreset {
                id: "generic-ble".into(),
                label: "Generic Third-Party KeyLinker Pad".into(),
                descriptor_hex: "03 03 05 01 C3 03 01 02 81 00".into(),
                notes: "Shows dynamic gating: 2 asymmetric motors, ML/MR + M1/M2 paddles, 1 RGB zone, NFC slot 1, read-only unlocked".into(),
            },
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_x20_capabilities_and_macros() {
        let caps = parse_capabilities(&[0x03, 0x03, 0x03, 0x01, 0x0F, 0x03, 0x00, 0x02, 0x00, 0x00])
            .expect("valid 10-byte capability record");
        assert!(caps.has_left_stick() && caps.has_right_stick());
        assert!(caps.has_left_trigger() && caps.has_right_trigger());
        assert_eq!(caps.motor_count(), 2);
        assert_eq!(caps.macro_slots(), vec!["M1", "M2", "M3", "M4"]);
        assert_eq!(caps.lighting_zones(), 0);
        assert!(caps.remap_select_list());
        assert!(caps.new_macro_engine());
    }

    #[test]
    fn discovery_report_gates_third_party_keylinker_safely() {
        let report = DiscoveryReport::from_raw_hex(
            "NoName BLE Gamepad",
            "03 03 05 01 C3 03 01 02 81 00",
        )
        .expect("discovery succeeds");
        assert!(!report.write_unlocked);
        assert!(report.ota_writes_blocked);
        assert_eq!(report.summary.lighting_zones, 1);
        assert_eq!(report.summary.macro_slots, vec!["M1", "M2", "ML", "MR"]);
        assert!(report.verified_read_only_tabs.contains(&"RGB".to_string()));
        assert!(report.verified_read_only_tabs.contains(&"Macros".to_string()));
    }

    #[test]
    fn decodes_macro_limits_little_endian() {
        let limits = decode_macro_limits(&[42, 0, 42, 0, 0, 1]).unwrap();
        assert_eq!(limits, vec![42, 42, 256]);
        assert_eq!(
            decode_macro_limits(&[1, 2, 3]),
            Err(ProtocolError::OddMacroLimitBytes(3))
        );
    }
}
