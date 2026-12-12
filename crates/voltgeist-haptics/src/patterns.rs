use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WeaponRecoilPreset {
    Default,
    Pistol,
    Smg,
    Shotgun,
    Sniper,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct VibrationPattern {
    pub id: String,
    pub name: String,
    pub description: String,
    pub step_ms: u16,
    pub strength_pct: u8,
    pub looping: bool,
    pub ramp: bool,
    /// 4 motors [LG, RG, LT, RT] x 8 steps (0..=100)
    pub matrix: [[u8; 8]; 4],
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct HapticsProfileExport {
    pub format: String,
    pub name: String,
    pub mode: String,
    pub music_mood: String,
    pub comfort: String,
    pub weapon_recoil: WeaponRecoilPreset,
    pub stereo_cues: bool,
    pub pc_rumble_boost_pct: u16,
    pub app_surface_pct: u16,
    pub app_combat_pct: u16,
    pub motor_roles: [String; 4],
    pub pattern: VibrationPattern,
}

pub fn builtin_vibration_patterns() -> Vec<VibrationPattern> {
    vec![
        VibrationPattern {
            id: "pat-heartbeat".into(),
            name: "Heartbeat".into(),
            description: "Double-lub pulse across grips with soft trigger echo".into(),
            step_ms: 115,
            strength_pct: 85,
            looping: true,
            ramp: false,
            matrix: [
                [85, 25, 65, 0, 0, 0, 0, 0],
                [85, 25, 65, 0, 0, 0, 0, 0],
                [0, 35, 0, 25, 0, 0, 0, 0],
                [0, 35, 0, 25, 0, 0, 0, 0],
            ],
        },
        VibrationPattern {
            id: "pat-recoil".into(),
            name: "Shotgun Recoil".into(),
            description: "Sharp trigger kick followed by heavy grip thump".into(),
            step_ms: 75,
            strength_pct: 95,
            looping: false,
            ramp: true,
            matrix: [
                [95, 70, 35, 10, 0, 0, 0, 0],
                [95, 70, 35, 10, 0, 0, 0, 0],
                [40, 20, 0, 0, 0, 0, 0, 0],
                [100, 80, 30, 0, 0, 0, 0, 0],
            ],
        },
        VibrationPattern {
            id: "pat-engine".into(),
            name: "V8 Engine Idle".into(),
            description: "Alternating low-RPM grip rumble with steering resonance".into(),
            step_ms: 95,
            strength_pct: 60,
            looping: true,
            ramp: false,
            matrix: [
                [55, 30, 60, 25, 55, 30, 60, 25],
                [30, 55, 25, 60, 30, 55, 25, 60],
                [15, 25, 15, 25, 15, 25, 15, 25],
                [25, 15, 25, 15, 25, 15, 25, 15],
            ],
        },
        VibrationPattern {
            id: "pat-subdrop".into(),
            name: "Sub-Bass Drop".into(),
            description: "Rising build into full-chassis 4-motor drop".into(),
            step_ms: 120,
            strength_pct: 90,
            looping: true,
            ramp: true,
            matrix: [
                [20, 35, 55, 80, 100, 90, 45, 15],
                [20, 35, 55, 80, 100, 90, 45, 15],
                [10, 25, 45, 70, 90, 65, 25, 0],
                [10, 25, 45, 70, 90, 65, 25, 0],
            ],
        },
        VibrationPattern {
            id: "pat-stereo".into(),
            name: "Stereo Sweep".into(),
            description: "Left-to-right directional sweep for spatial calibration".into(),
            step_ms: 100,
            strength_pct: 80,
            looping: true,
            ramp: false,
            matrix: [
                [90, 60, 20, 0, 0, 0, 20, 60],
                [0, 0, 20, 60, 90, 60, 20, 0],
                [80, 40, 0, 0, 0, 0, 0, 40],
                [0, 0, 0, 40, 80, 40, 0, 0],
            ],
        },
        VibrationPattern {
            id: "pat-gravel".into(),
            name: "Rally Gravel".into(),
            description: "Micro-texture trigger chatter over uneven chassis rumble".into(),
            step_ms: 65,
            strength_pct: 70,
            looping: true,
            ramp: false,
            matrix: [
                [45, 20, 65, 30, 50, 15, 70, 35],
                [35, 60, 25, 55, 30, 65, 20, 50],
                [75, 25, 80, 30, 70, 20, 85, 35],
                [30, 80, 25, 75, 35, 85, 20, 70],
            ],
        },
        VibrationPattern {
            id: "pat-laser".into(),
            name: "Kinetic Pulse".into(),
            description: "Crisp high-frequency trigger bursts with clean decay".into(),
            step_ms: 80,
            strength_pct: 80,
            looping: false,
            ramp: true,
            matrix: [
                [30, 15, 0, 0, 30, 15, 0, 0],
                [30, 15, 0, 0, 30, 15, 0, 0],
                [95, 55, 20, 0, 95, 55, 20, 0],
                [95, 55, 20, 0, 95, 55, 20, 0],
            ],
        },
        VibrationPattern {
            id: "pat-cinema".into(),
            name: "Cinema LFE".into(),
            description: "Deep slow-wave explosion swell for movies and cutscenes".into(),
            step_ms: 180,
            strength_pct: 85,
            looping: false,
            ramp: true,
            matrix: [
                [30, 70, 100, 95, 75, 50, 25, 10],
                [30, 70, 100, 95, 75, 50, 25, 10],
                [15, 35, 50, 45, 30, 20, 10, 0],
                [15, 35, 50, 45, 30, 20, 10, 0],
            ],
        },
    ]
}

pub fn export_x20hap_json(profile: &HapticsProfileExport) -> Result<String, String> {
    serde_json::to_string_pretty(profile).map_err(|e| format!("Failed to encode .x20hap: {e}"))
}

pub fn import_x20hap_json(raw: &str) -> Result<HapticsProfileExport, String> {
    let parsed: HapticsProfileExport =
        serde_json::from_str(raw).map_err(|e| format!("Invalid .x20hap file: {e}"))?;
    if parsed.format != "x20hap.v1" {
        return Err(format!("Unsupported .x20hap format '{}'", parsed.format));
    }
    Ok(parsed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eight_builtin_patterns_and_x20hap_roundtrip() {
        let pats = builtin_vibration_patterns();
        assert_eq!(pats.len(), 8);
        let export = HapticsProfileExport {
            format: "x20hap.v1".into(),
            name: "Tactical FPS".into(),
            mode: "fps_action".into(),
            music_mood: "vocals".into(),
            comfort: "balanced".into(),
            weapon_recoil: WeaponRecoilPreset::Shotgun,
            stereo_cues: true,
            pc_rumble_boost_pct: 140,
            app_surface_pct: 110,
            app_combat_pct: 125,
            motor_roles: [
                "Sub-Bass".into(),
                "Mid Impact".into(),
                "Vocal / Synth".into(),
                "Treble / Hi-Hat".into(),
            ],
            pattern: pats[1].clone(),
        };
        let json = export_x20hap_json(&export).unwrap();
        let back = import_x20hap_json(&json).unwrap();
        assert_eq!(back, export);
    }
}
