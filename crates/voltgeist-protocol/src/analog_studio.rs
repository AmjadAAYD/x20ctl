use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct SplineNode {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DeadzoneShape {
    Radial,
    Axial,
    Hybrid,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AngleSnapMode {
    Off,
    FourWay,
    EightWay,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AnalogStudioChannel {
    pub nodes: Vec<SplineNode>,
    pub inner_deadzone: f64,
    pub outer_cap: f64,
    pub deadzone_shape: DeadzoneShape,
    pub anti_deadzone_radial: f64,
    pub anti_deadzone_axial: f64,
    pub gate_morph: f64,
    pub rotation_deg: f64,
    pub angle_snap: AngleSnapMode,
    pub smoothing: f64,
    pub invert_x: bool,
    pub invert_y: bool,
    pub sniper_scale: f64,
    pub auto_sprint_threshold: f64,
    pub rapid_trigger_actuation_mm: f64,
    pub rapid_trigger_reset_mm: f64,
    pub dual_stage_threshold: f64,
}

impl Default for AnalogStudioChannel {
    fn default() -> Self {
        Self {
            nodes: generate_archetype("linear"),
            inner_deadzone: 0.0,
            outer_cap: 1.0,
            deadzone_shape: DeadzoneShape::Radial,
            anti_deadzone_radial: 0.0,
            anti_deadzone_axial: 0.0,
            gate_morph: 0.0,
            rotation_deg: 0.0,
            angle_snap: AngleSnapMode::Off,
            smoothing: 0.0,
            invert_x: false,
            invert_y: false,
            sniper_scale: 0.55,
            auto_sprint_threshold: 0.88,
            rapid_trigger_actuation_mm: 0.8,
            rapid_trigger_reset_mm: 0.3,
            dual_stage_threshold: 0.72,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct StickEvalOutput {
    pub out_x: f64,
    pub out_y: f64,
    pub raw_mag: f64,
    pub out_mag: f64,
    pub effective_gain: f64,
}

pub fn generate_archetype(name: &str) -> Vec<SplineNode> {
    match name.to_ascii_lowercase().as_str() {
        "precision" | "fine" => vec![
            SplineNode { x: 0.0, y: 0.0 },
            SplineNode { x: 0.30, y: 0.14 },
            SplineNode { x: 0.65, y: 0.44 },
            SplineNode { x: 1.0, y: 1.0 },
        ],
        "aggressive" | "quick" => vec![
            SplineNode { x: 0.0, y: 0.0 },
            SplineNode { x: 0.25, y: 0.42 },
            SplineNode { x: 0.60, y: 0.78 },
            SplineNode { x: 1.0, y: 1.0 },
        ],
        "scurve" | "smooth" => vec![
            SplineNode { x: 0.0, y: 0.0 },
            SplineNode { x: 0.25, y: 0.14 },
            SplineNode { x: 0.50, y: 0.50 },
            SplineNode { x: 0.75, y: 0.86 },
            SplineNode { x: 1.0, y: 1.0 },
        ],
        "dualzone" => vec![
            SplineNode { x: 0.0, y: 0.0 },
            SplineNode { x: 0.45, y: 0.28 },
            SplineNode { x: 0.78, y: 0.52 },
            SplineNode { x: 0.90, y: 0.84 },
            SplineNode { x: 1.0, y: 1.0 },
        ],
        "micro_aim" | "tactical" => vec![
            SplineNode { x: 0.0, y: 0.0 },
            SplineNode { x: 0.22, y: 0.08 },
            SplineNode { x: 0.45, y: 0.24 },
            SplineNode { x: 0.72, y: 0.56 },
            SplineNode { x: 0.88, y: 0.82 },
            SplineNode { x: 1.0, y: 1.0 },
        ],
        "dynamic_s" | "dynamic" => vec![
            SplineNode { x: 0.0, y: 0.0 },
            SplineNode { x: 0.18, y: 0.22 },
            SplineNode { x: 0.42, y: 0.38 },
            SplineNode { x: 0.70, y: 0.64 },
            SplineNode { x: 0.88, y: 0.88 },
            SplineNode { x: 1.0, y: 1.0 },
        ],
        "linear_zero" | "raw" => vec![
            SplineNode { x: 0.0, y: 0.0 },
            SplineNode { x: 0.25, y: 0.25 },
            SplineNode { x: 0.50, y: 0.50 },
            SplineNode { x: 0.75, y: 0.75 },
            SplineNode { x: 1.0, y: 1.0 },
        ],
        "exponential" | "slow" => vec![
            SplineNode { x: 0.0, y: 0.0 },
            SplineNode { x: 0.35, y: 0.12 },
            SplineNode { x: 0.70, y: 0.48 },
            SplineNode { x: 1.0, y: 1.0 },
        ],
        _ => vec![
            SplineNode { x: 0.0, y: 0.0 },
            SplineNode { x: 0.33, y: 0.33 },
            SplineNode { x: 0.67, y: 0.67 },
            SplineNode { x: 1.0, y: 1.0 },
        ],
    }
}

/// Synthesizes a monotonic 7-point precision response curve blending power-law gamma response,
/// an adjustable mid-zone dual-zone knee, and optional S-curve micro-tracking stabilization.
pub fn synthesize_precision_curve(
    gamma: f64,
    knee_x: f64,
    knee_y: f64,
    s_blend: f64,
) -> Vec<SplineNode> {
    let g = gamma.clamp(0.55, 2.60);
    let kx = knee_x.clamp(0.20, 0.82);
    let ky = knee_y.clamp(0.08, 0.90);
    let sb = s_blend.clamp(0.0, 1.0);
    let xs = [0.0, 0.15, 0.32, 0.50, 0.68, 0.85, 1.0];
    let mut pts = Vec::with_capacity(xs.len());
    let mut prev_y = 0.0f64;

    for &x in &xs {
        if x <= 0.0 {
            pts.push(SplineNode { x: 0.0, y: 0.0 });
            continue;
        }
        if x >= 1.0 {
            pts.push(SplineNode { x: 1.0, y: 1.0 });
            continue;
        }
        // Piecewise smooth dual-zone base warped by power gamma
        let zone_y = if x <= kx {
            let u = (x / kx).clamp(0.0, 1.0);
            ky * u.powf(g)
        } else {
            let u = ((x - kx) / (1.0 - kx)).clamp(0.0, 1.0);
            let outer_pow = (1.0 / g.sqrt()).clamp(0.55, 1.45);
            ky + (1.0 - ky) * u.powf(outer_pow)
        };
        // Smooth S-curve (cubic Hermite micro-precision damping)
        let s_curve = 3.0 * x * x - 2.0 * x * x * x;
        let blended = ((1.0 - sb) * zone_y + sb * s_curve).clamp(prev_y, 1.0);
        prev_y = blended;
        pts.push(SplineNode {
            x,
            y: (blended * 1000.0).round() / 1000.0,
        });
    }
    pts
}

/// Evaluates a monotonic Fritsch-Carlson cubic Hermite spline (up to 10 control points).
pub fn evaluate_fritsch_carlson_spline(raw_nodes: &[SplineNode], x: f64) -> f64 {
    let x = x.clamp(0.0, 1.0);
    if raw_nodes.len() < 2 {
        return x;
    }
    let mut pts = raw_nodes.to_vec();
    pts.sort_by(|a, b| a.x.partial_cmp(&b.x).unwrap_or(std::cmp::Ordering::Equal));
    pts.truncate(10);
    if pts[0].x > 0.0 {
        pts.insert(0, SplineNode { x: 0.0, y: 0.0 });
    }
    if pts.last().map(|p| p.x < 1.0).unwrap_or(true) {
        pts.push(SplineNode { x: 1.0, y: 1.0 });
    }
    let n = pts.len();
    if x <= pts[0].x {
        return pts[0].y.clamp(0.0, 1.0);
    }
    if x >= pts[n - 1].x {
        return pts[n - 1].y.clamp(0.0, 1.0);
    }

    let mut d = vec![0.0; n - 1];
    let mut h = vec![0.0; n - 1];
    for i in 0..(n - 1) {
        h[i] = (pts[i + 1].x - pts[i].x).max(1e-6);
        d[i] = (pts[i + 1].y - pts[i].y) / h[i];
    }

    let mut m = vec![0.0; n];
    m[0] = d[0];
    m[n - 1] = d[n - 2];
    for i in 1..(n - 1) {
        if d[i - 1] * d[i] <= 0.0 {
            m[i] = 0.0;
        } else {
            m[i] = 0.5 * (d[i - 1] + d[i]);
        }
    }

    for i in 0..(n - 1) {
        if d[i].abs() < 1e-9 {
            m[i] = 0.0;
            m[i + 1] = 0.0;
        } else {
            let alpha = m[i] / d[i];
            let beta = m[i + 1] / d[i];
            let norm = alpha.hypot(beta);
            if norm > 3.0 {
                let tau = 3.0 / norm;
                m[i] = tau * alpha * d[i];
                m[i + 1] = tau * beta * d[i];
            }
        }
    }

    let mut seg = 0;
    for i in 0..(n - 1) {
        if x >= pts[i].x && x <= pts[i + 1].x {
            seg = i;
            break;
        }
    }
    let t = ((x - pts[seg].x) / h[seg]).clamp(0.0, 1.0);
    let t2 = t * t;
    let t3 = t2 * t;
    let h00 = 2.0 * t3 - 3.0 * t2 + 1.0;
    let h10 = t3 - 2.0 * t2 + t;
    let h01 = -2.0 * t3 + 3.0 * t2;
    let h11 = t3 - t2;

    (h00 * pts[seg].y + h10 * h[seg] * m[seg] + h01 * pts[seg + 1].y + h11 * h[seg] * m[seg + 1])
        .clamp(0.0, 1.0)
}

pub fn process_stick_sample(raw_x: f64, raw_y: f64, cfg: &AnalogStudioChannel) -> StickEvalOutput {
    let mut x = raw_x.clamp(-1.0, 1.0);
    let mut y = raw_y.clamp(-1.0, 1.0);
    if cfg.invert_x {
        x = -x;
    }
    if cfg.invert_y {
        y = -y;
    }

    let raw_mag = x.hypot(y).min(1.0);

    // Axis rotation
    if cfg.rotation_deg.abs() > 0.01 {
        let rad = cfg.rotation_deg.to_radians();
        let (s, c) = rad.sin_cos();
        let rx = x * c - y * s;
        let ry = x * s + y * c;
        x = rx;
        y = ry;
    }

    // Deadzone geometry
    let dz = cfg.inner_deadzone.clamp(0.0, 0.45);
    let outer = cfg.outer_cap.clamp(dz + 0.1, 1.0);
    match cfg.deadzone_shape {
        DeadzoneShape::Axial => {
            x = if x.abs() <= dz {
                0.0
            } else {
                let norm = ((x.abs() - dz) / (outer - dz)).clamp(0.0, 1.0);
                let curved = evaluate_fritsch_carlson_spline(&cfg.nodes, norm);
                x.signum() * curved
            };
            y = if y.abs() <= dz {
                0.0
            } else {
                let norm = ((y.abs() - dz) / (outer - dz)).clamp(0.0, 1.0);
                let curved = evaluate_fritsch_carlson_spline(&cfg.nodes, norm);
                y.signum() * curved
            };
        }
        DeadzoneShape::Radial | DeadzoneShape::Hybrid => {
            let mag = x.hypot(y);
            if mag <= dz {
                x = 0.0;
                y = 0.0;
            } else {
                let norm = ((mag - dz) / (outer - dz)).clamp(0.0, 1.0);
                let curved = evaluate_fritsch_carlson_spline(&cfg.nodes, norm);
                let anti = cfg.anti_deadzone_radial.clamp(0.0, 0.35);
                let boosted = (anti + curved * (1.0 - anti)).clamp(0.0, 1.0);
                x = (x / mag) * boosted;
                y = (y / mag) * boosted;
                if cfg.deadzone_shape == DeadzoneShape::Hybrid {
                    let ax = dz * 0.5;
                    if x.abs() < ax {
                        x = 0.0;
                    }
                    if y.abs() < ax {
                        y = 0.0;
                    }
                }
            }
        }
    }

    // Axial anti-deadzone
    if cfg.anti_deadzone_axial > 0.0 {
        let a = cfg.anti_deadzone_axial.clamp(0.0, 0.35);
        if x.abs() > 1e-4 {
            x = x.signum() * (a + x.abs() * (1.0 - a)).min(1.0);
        }
        if y.abs() > 1e-4 {
            y = y.signum() * (a + y.abs() * (1.0 - a)).min(1.0);
        }
    }

    // Gate Morph (0 = circular, 1 = square)
    let gm = cfg.gate_morph.clamp(0.0, 1.0);
    if gm > 0.0 {
        let mag = x.hypot(y);
        let max_axis = x.abs().max(y.abs());
        if mag > 1e-5 && max_axis > 1e-5 {
            let square_gain = (mag / max_axis).min(std::f64::consts::SQRT_2);
            let factor = 1.0 + gm * (square_gain - 1.0);
            x = (x * factor).clamp(-1.0, 1.0);
            y = (y * factor).clamp(-1.0, 1.0);
        }
    }

    // Angle snapping (4-way / 8-way)
    let mag_after = x.hypot(y);
    if mag_after > 1e-4 && cfg.angle_snap != AngleSnapMode::Off {
        let step = match cfg.angle_snap {
            AngleSnapMode::FourWay => std::f64::consts::FRAC_PI_2,
            AngleSnapMode::EightWay => std::f64::consts::FRAC_PI_4,
            AngleSnapMode::Off => 0.0,
        };
        let angle = y.atan2(x);
        let snapped = (angle / step).round() * step;
        if (angle - snapped).abs() < 0.22 {
            x = snapped.cos() * mag_after;
            y = snapped.sin() * mag_after;
        }
    }

    let out_mag = x.hypot(y).min(1.0);
    let effective_gain = if raw_mag > 1e-4 {
        out_mag / raw_mag
    } else {
        1.0
    };

    StickEvalOutput {
        out_x: x.clamp(-1.0, 1.0),
        out_y: y.clamp(-1.0, 1.0),
        raw_mag,
        out_mag,
        effective_gain,
    }
}

fn base64url_encode(bytes: &[u8]) -> String {
    crate::games::base64_encode(bytes)
        .replace('+', "-")
        .replace('/', "_")
        .trim_end_matches('=')
        .to_string()
}

fn base64url_decode(input: &str) -> Result<Vec<u8>, String> {
    let mut s = input.trim().replace('-', "+").replace('_', "/");
    while s.len() % 4 != 0 {
        s.push('=');
    }
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let val = |c: u8| -> Result<u8, String> {
        match c {
            b'A'..=b'Z' => Ok(c - b'A'),
            b'a'..=b'z' => Ok(c - b'a' + 26),
            b'0'..=b'9' => Ok(c - b'0' + 52),
            b'+' => Ok(62),
            b'/' => Ok(63),
            _ => Err(format!("Invalid base64url character: {}", c as char)),
        }
    };
    let bytes = s.as_bytes();
    for chunk in bytes.chunks_exact(4) {
        let a = val(chunk[0])?;
        let b = val(chunk[1])?;
        out.push((a << 2) | (b >> 4));
        if chunk[2] != b'=' {
            let c = val(chunk[2])?;
            out.push((b << 4) | (c >> 2));
            if chunk[3] != b'=' {
                let d = val(chunk[3])?;
                out.push((c << 6) | d);
            }
        }
    }
    Ok(out)
}

pub fn encode_vgc1_code(cfg: &AnalogStudioChannel) -> Result<String, String> {
    let json = serde_json::to_vec(cfg).map_err(|e| format!("Serialize error: {e}"))?;
    Ok(format!("VGC1.{}", base64url_encode(&json)))
}

pub fn decode_vgc1_code(code: &str) -> Result<AnalogStudioChannel, String> {
    let trimmed = code.trim();
    let payload = trimmed
        .strip_prefix("VGC1.")
        .or_else(|| trimmed.strip_prefix("X20C1."))
        .ok_or_else(|| "Share code must start with 'VGC1.'".to_string())?;
    let bytes = base64url_decode(payload)?;
    let cfg: AnalogStudioChannel =
        serde_json::from_slice(&bytes).map_err(|e| format!("Invalid VGC1 payload: {e}"))?;
    Ok(cfg)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn monotonic_spline_never_overshoots_and_respects_endpoints() {
        let pts = generate_archetype("scurve");
        assert!((evaluate_fritsch_carlson_spline(&pts, 0.0) - 0.0).abs() < 1e-6);
        assert!((evaluate_fritsch_carlson_spline(&pts, 0.5) - 0.5).abs() < 0.02);
        assert!((evaluate_fritsch_carlson_spline(&pts, 1.0) - 1.0).abs() < 1e-6);
        let mut prev = -1.0;
        for step in 0..=100 {
            let y = evaluate_fritsch_carlson_spline(&pts, step as f64 / 100.0);
            assert!(y >= prev - 1e-6 && y <= 1.0);
            prev = y;
        }
    }

    #[test]
    fn vgc1_share_code_roundtrips_all_dsp_fields() {
        let cfg = AnalogStudioChannel {
            nodes: generate_archetype("dualzone"),
            inner_deadzone: 0.06,
            outer_cap: 0.94,
            deadzone_shape: DeadzoneShape::Hybrid,
            anti_deadzone_radial: 0.08,
            anti_deadzone_axial: 0.04,
            gate_morph: 0.5,
            rotation_deg: -7.5,
            angle_snap: AngleSnapMode::EightWay,
            smoothing: 0.25,
            invert_x: false,
            invert_y: true,
            ..Default::default()
        };
        let code = encode_vgc1_code(&cfg).unwrap();
        assert!(code.starts_with("VGC1."));
        let decoded = decode_vgc1_code(&code).unwrap();
        let legacy = code.replacen("VGC1.", "X20C1.", 1);
        assert_eq!(serde_json::to_value(&decoded).unwrap(), serde_json::to_value(decode_vgc1_code(&legacy).unwrap()).unwrap());
        assert_eq!(decoded, cfg);
    }

    #[test]
    fn gate_morph_boosts_diagonal_reach_toward_square() {
        let base = AnalogStudioChannel::default();
        let square = AnalogStudioChannel {
            gate_morph: 1.0,
            ..Default::default()
        };
        let r0 = process_stick_sample(0.707, 0.707, &base);
        let r1 = process_stick_sample(0.707, 0.707, &square);
        assert!(r1.out_x > r0.out_x + 0.15);
    }

    #[test]
    fn synthesized_precision_curve_is_strictly_monotonic_and_bounded() {
        let pts = synthesize_precision_curve(1.55, 0.55, 0.34, 0.35);
        assert_eq!(pts.len(), 7);
        assert_eq!(pts.first().unwrap().y, 0.0);
        assert_eq!(pts.last().unwrap().y, 1.0);
        for w in pts.windows(2) {
            assert!(w[1].x > w[0].x);
            assert!(w[1].y >= w[0].y);
        }
    }
}
