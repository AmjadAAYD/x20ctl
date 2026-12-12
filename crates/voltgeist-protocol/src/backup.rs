use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::discovery::{Capabilities, DiscoveryReport, SLOT_ORDER};

pub const BACKUP_FORMAT: &str = "voltgeist-backup";
pub const BACKUP_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DescriptorBitField {
    pub byte_index: u8,
    pub label: String,
    pub hex_byte: String,
    pub binary: String,
    pub meaning: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SettingsBackupSnapshot {
    pub format: String,
    pub version: u32,
    pub snapshot_id: String,
    pub device_name: String,
    pub descriptor_hex: String,
    pub taken_at: String,
    pub records: BTreeMap<String, String>,
    pub saved_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ReadBackVerification {
    pub snapshot_id: String,
    pub expected_hex: String,
    pub actual_hex: String,
    pub matched: bool,
    pub unlocked: bool,
    pub ota_writes_blocked: bool,
    pub message: String,
}

pub fn backup_dir() -> PathBuf {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(local).join("Voltgeist").join("backups")
    } else if let Ok(home) = std::env::var("HOME") {
        PathBuf::from(home).join(".config").join("voltgeist").join("backups")
    } else {
        std::env::temp_dir().join("voltgeist-backups")
    }
}

pub fn normalize_hex(input: &str) -> String {
    input
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .collect::<String>()
        .to_ascii_lowercase()
}

pub fn create_backup_snapshot(
    device_name: &str,
    caps: &Capabilities,
    records: BTreeMap<String, String>,
) -> SettingsBackupSnapshot {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    SettingsBackupSnapshot {
        format: BACKUP_FORMAT.into(),
        version: BACKUP_VERSION,
        snapshot_id: format!("bkp-{ts}"),
        device_name: device_name.to_string(),
        descriptor_hex: caps.raw_hex.clone(),
        taken_at: format!("{ts}"),
        records,
        saved_path: None,
    }
}

pub fn save_backup_to_dir(
    snapshot: &mut SettingsBackupSnapshot,
    dir: &Path,
) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|e| format!("failed to create backup dir: {e}"))?;
    let safe_id: String = snapshot
        .snapshot_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let path = dir.join(format!("{safe_id}.json"));
    let json = serde_json::to_string_pretty(snapshot)
        .map_err(|e| format!("failed to serialize backup: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("failed to write backup file: {e}"))?;
    snapshot.saved_path = Some(path.to_string_lossy().to_string());
    Ok(path)
}

pub fn save_backup(snapshot: &mut SettingsBackupSnapshot) -> Result<PathBuf, String> {
    let dir = backup_dir();
    save_backup_to_dir(snapshot, &dir)
}

pub fn load_backup_from_file(path: &Path) -> Result<SettingsBackupSnapshot, String> {
    let content = fs::read_to_string(path).map_err(|e| format!("failed to read backup: {e}"))?;
    let parsed: SettingsBackupSnapshot =
        serde_json::from_str(&content).map_err(|e| format!("invalid backup JSON: {e}"))?;
    if (parsed.format != BACKUP_FORMAT && parsed.format != "x20ctl-backup") || parsed.version != BACKUP_VERSION {
        return Err("unsupported backup format or version".into());
    }
    Ok(parsed)
}

pub fn list_backups_in_dir(dir: &Path) -> Vec<SettingsBackupSnapshot> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut snapshots = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("json") {
            if let Ok(mut snap) = load_backup_from_file(&path) {
                if snap.saved_path.is_none() {
                    snap.saved_path = Some(path.to_string_lossy().to_string());
                }
                snapshots.push(snap);
            }
        }
    }
    snapshots.sort_by(|a, b| {
        b.taken_at
            .cmp(&a.taken_at)
            .then_with(|| b.snapshot_id.cmp(&a.snapshot_id))
    });
    snapshots
}

pub fn list_backups() -> Vec<SettingsBackupSnapshot> {
    list_backups_in_dir(&backup_dir())
}

pub fn restore_backup_in_dir(dir: &Path, snapshot_id: &str) -> Result<SettingsBackupSnapshot, String> {
    let list = list_backups_in_dir(dir);
    list.into_iter()
        .find(|s| s.snapshot_id == snapshot_id)
        .ok_or_else(|| format!("backup snapshot '{snapshot_id}' not found"))
}

pub fn restore_backup(snapshot_id: &str) -> Result<SettingsBackupSnapshot, String> {
    restore_backup_in_dir(&backup_dir(), snapshot_id)
}

pub fn inspect_descriptor_bits(raw_hex: &str) -> Result<Vec<DescriptorBitField>, String> {
    let report = DiscoveryReport::from_raw_hex("Inspect", raw_hex).map_err(|e| e.to_string())?;
    let caps = report.capabilities;
    let bytes = [
        caps.sticks,
        caps.triggers,
        caps.motors,
        caps.turbo,
        caps.macros,
        caps.changekey,
        caps.lighting,
        caps.engine,
        caps.nfc,
        caps.sensor,
    ];
    let macro_names: Vec<&str> = SLOT_ORDER
        .iter()
        .enumerate()
        .filter_map(|(i, name)| ((caps.macros >> i) & 1 != 0).then_some(*name))
        .collect();
    let motor_count = (0..4).filter(|i| (caps.motors >> i) & 1 != 0).count();
    let zone_count = (0..4).filter(|i| (caps.lighting >> i) & 1 != 0).count();

    let meanings = [
        format!(
            "Sticks: L={}, R={}",
            if caps.has_left_stick() { "yes" } else { "no" },
            if caps.has_right_stick() { "yes" } else { "no" }
        ),
        format!(
            "Triggers: L={}, R={}",
            if caps.has_left_trigger() { "yes" } else { "no" },
            if caps.has_right_trigger() { "yes" } else { "no" }
        ),
        format!("Vibration motors: {motor_count} active bit(s)"),
        format!("Turbo gate: {}", if caps.turbo != 0 { "supported" } else { "off" }),
        format!(
            "Macro slots (M1-MR): {}",
            if macro_names.is_empty() {
                "none".to_string()
            } else {
                macro_names.join(", ")
            }
        ),
        format!(
            "Remap flags: enabled={}, select-list bit1={}",
            caps.changekey != 0,
            caps.remap_select_list()
        ),
        format!("Lighting zones: {zone_count} zone(s)"),
        format!(
            "Engine / Macro limits: kind6 bit1={}",
            caps.new_macro_engine()
        ),
        format!(
            "NFC & extended flags: 0x{:02X} ({})",
            caps.nfc,
            if caps.nfc != 0 { "present" } else { "none" }
        ),
        format!(
            "Motion / Gyro sensor: {}",
            if caps.sensor != 0 { "supported" } else { "none" }
        ),
    ];

    let labels = [
        "D1 Sticks",
        "D2 Triggers",
        "D3 Motors",
        "D4 Turbo",
        "D5 Macros",
        "D6 Remap",
        "D7 Lighting",
        "D8 Engine",
        "D9 NFC/Flags",
        "D10 Sensor",
    ];

    Ok(bytes
        .iter()
        .enumerate()
        .map(|(idx, b)| DescriptorBitField {
            byte_index: (idx + 1) as u8,
            label: labels[idx].to_string(),
            hex_byte: format!("0x{b:02X}"),
            binary: format!("{b:08b}"),
            meaning: meanings[idx].clone(),
        })
        .collect())
}

pub fn verify_read_back_unlock(
    snapshot: Option<&SettingsBackupSnapshot>,
    expected_hex: &str,
    actual_hex: &str,
) -> ReadBackVerification {
    let exp = normalize_hex(expected_hex);
    let act = normalize_hex(actual_hex);

    match snapshot {
        None => ReadBackVerification {
            snapshot_id: "missing".into(),
            expected_hex: exp,
            actual_hex: act,
            matched: false,
            unlocked: false,
            ota_writes_blocked: true,
            message: "Backup required before read-back verification can unlock writes.".into(),
        },
        Some(snap) => {
            let matched = !exp.is_empty() && exp == act;
            ReadBackVerification {
                snapshot_id: snap.snapshot_id.clone(),
                expected_hex: exp,
                actual_hex: act,
                matched,
                unlocked: matched,
                ota_writes_blocked: true,
                message: if matched {
                    format!(
                        "Read-back verified against backup {}; safe config writes unlocked (OTA 0x1D remains blocked).",
                        snap.snapshot_id
                    )
                } else {
                    "Read-back mismatch; writes remain locked and read-only mode stays active.".into()
                },
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backup_save_load_round_trips_cleanly() {
        let caps = Capabilities::standard_x20();
        let mut records = BTreeMap::new();
        records.insert("stick".into(), "0e00645555aaaa0000645555aaaa00".into());
        let mut snap = create_backup_snapshot("Generic BLE Pad", &caps, records);

        let dir = std::env::temp_dir().join(format!("voltgeist-test-bkp-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let path = save_backup_to_dir(&mut snap, &dir).expect("save backup");
        let loaded = load_backup_from_file(&path).expect("load backup");
        assert_eq!(loaded.snapshot_id, snap.snapshot_id);
        assert_eq!(loaded.descriptor_hex, caps.raw_hex);
        snap.format = "x20ctl-backup".into();
        save_backup_to_dir(&mut snap, &dir).unwrap();
        assert_eq!(load_backup_from_file(&path).unwrap().records, snap.records);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn read_back_unlock_requires_backup_and_exact_hex_match() {
        let caps = Capabilities::standard_x20();
        let snap = create_backup_snapshot("Generic BLE Pad", &caps, BTreeMap::new());

        let missing = verify_read_back_unlock(None, "aa bb cc", "aabbcc");
        assert!(!missing.unlocked);
        assert!(missing.ota_writes_blocked);

        let mismatch = verify_read_back_unlock(Some(&snap), "aa bb cc", "aa bb cd");
        assert!(!mismatch.matched);
        assert!(!mismatch.unlocked);
        assert!(mismatch.ota_writes_blocked);

        let ok = verify_read_back_unlock(Some(&snap), "AA BB CC", "aa:bb:cc");
        assert!(ok.matched);
        assert!(ok.unlocked);
        assert!(ok.ota_writes_blocked);
    }

    #[test]
    fn list_restore_and_inspect_bits_work_cleanly() {
        let caps = Capabilities::standard_x20();
        let dir = std::env::temp_dir().join(format!("voltgeist-test-list-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);

        let mut s1 = create_backup_snapshot("Pad A", &caps, BTreeMap::new());
        s1.snapshot_id = "bkp-100".into();
        s1.taken_at = "100".into();
        save_backup_to_dir(&mut s1, &dir).expect("save s1");

        let mut s2 = create_backup_snapshot("Pad B", &caps, BTreeMap::new());
        s2.snapshot_id = "bkp-200".into();
        s2.taken_at = "200".into();
        save_backup_to_dir(&mut s2, &dir).expect("save s2");

        let listed = list_backups_in_dir(&dir);
        assert_eq!(listed.len(), 2);
        assert_eq!(listed[0].snapshot_id, "bkp-200");

        let restored = restore_backup_in_dir(&dir, "bkp-100").expect("restore bkp-100");
        assert_eq!(restored.device_name, "Pad A");
        assert!(restore_backup_in_dir(&dir, "bkp-missing").is_err());

        let bits = inspect_descriptor_bits("03 03 05 01 C3 03 01 02 81 00").expect("inspect bits");
        assert_eq!(bits.len(), 10);
        assert_eq!(bits[0].byte_index, 1);
        assert_eq!(bits[0].hex_byte, "0x03");
        assert!(bits[4].meaning.contains("M1"));

        let _ = fs::remove_dir_all(&dir);
    }
}
