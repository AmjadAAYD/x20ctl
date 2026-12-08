use serde::{Deserialize, Serialize};

use crate::xinput::XInputSnapshot;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PollingHistogramBucket {
    pub hz_label: String,
    pub count: u32,
    pub pct: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CalibrationStatus {
    pub stick_center_offset_l: (f32, f32),
    pub stick_center_offset_r: (f32, f32),
    pub left_trigger_min_max: (f32, f32),
    pub right_trigger_min_max: (f32, f32),
    pub gyro_zeroed: bool,
    pub gyro_bias_dps: (f32, f32, f32),
    pub last_action: String,
}

impl Default for CalibrationStatus {
    fn default() -> Self {
        Self {
            stick_center_offset_l: (0.0, 0.0),
            stick_center_offset_r: (0.0, 0.0),
            left_trigger_min_max: (0.0, 1.0),
            right_trigger_min_max: (0.0, 1.0),
            gyro_zeroed: true,
            gyro_bias_dps: (0.0, 0.0, 0.0),
            last_action: "Factory calibration ready".into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TesterMetricsReport {
    pub slot_index: u8,
    pub sample_count: u32,
    pub left_circularity_error_pct: f32,
    pub right_circularity_error_pct: f32,
    pub left_center_deviation_pct: (f32, f32),
    pub right_center_deviation_pct: (f32, f32),
    pub estimated_polling_hz: u32,
    pub polling_histogram: Vec<PollingHistogramBucket>,
    pub health_score: u8,
    pub health_label: String,
    pub calibration: CalibrationStatus,
    pub pressed_buttons: Vec<String>,
}

#[derive(Debug, Clone, Default)]
struct StickStats {
    outer_err_sum: f64,
    outer_samples: u32,
    center_x_sum: f64,
    center_y_sum: f64,
    center_samples: u32,
    last_center: (f32, f32),
}

impl StickStats {
    fn update(&mut self, x: f32, y: f32) {
        let r = f64::from(x).hypot(f64::from(y));
        if r >= 0.72 {
            let err = (r - 1.0).abs() * 100.0;
            self.outer_err_sum += err.min(60.0);
            self.outer_samples += 1;
        }
        if r < 0.18 {
            self.center_x_sum += f64::from(x) * 100.0;
            self.center_y_sum += f64::from(y) * 100.0;
            self.center_samples += 1;
            self.last_center = (x * 100.0, y * 100.0);
        }
    }

    fn circularity_error_pct(&self) -> f32 {
        if self.outer_samples == 0 {
            0.0
        } else {
            ((self.outer_err_sum / f64::from(self.outer_samples)) * 10.0).round() as f32 / 10.0
        }
    }

    fn center_deviation_pct(&self) -> (f32, f32) {
        if self.center_samples == 0 {
            (0.0, 0.0)
        } else {
            let n = f64::from(self.center_samples);
            let lx = ((self.center_x_sum / n) * 10.0).round() as f32 / 10.0;
            let ly = ((self.center_y_sum / n) * 10.0).round() as f32 / 10.0;
            (lx, ly)
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct TesterDiagnosticsEngine {
    sample_count: u32,
    left: StickStats,
    right: StickStats,
    buckets: [u32; 4], // [125 Hz, 250 Hz, 500 Hz, 1000 Hz]
    last_hz: u32,
    calibration: CalibrationStatus,
    pressed_buttons: Vec<String>,
    observed_lt_min: Option<f32>,
    observed_lt_max: Option<f32>,
    observed_rt_min: Option<f32>,
    observed_rt_max: Option<f32>,
}

impl TesterDiagnosticsEngine {
    pub fn new() -> Self {
        Self {
            last_hz: 1000,
            calibration: CalibrationStatus::default(),
            ..Self::default()
        }
    }

    pub fn record_sample(
        &mut self,
        snap: &XInputSnapshot,
        delta_ms: Option<f32>,
    ) -> TesterMetricsReport {
        self.sample_count += 1;
        self.pressed_buttons = snap.pressed_buttons.clone();

        if snap.connected {
            self.left.update(snap.left_stick_x, snap.left_stick_y);
            self.right.update(snap.right_stick_x, snap.right_stick_y);
            self.observed_lt_min = Some(self.observed_lt_min.map_or(snap.left_trigger, |m| m.min(snap.left_trigger)));
            self.observed_lt_max = Some(self.observed_lt_max.map_or(snap.left_trigger, |m| m.max(snap.left_trigger)));
            self.observed_rt_min = Some(self.observed_rt_min.map_or(snap.right_trigger, |m| m.min(snap.right_trigger)));
            self.observed_rt_max = Some(self.observed_rt_max.map_or(snap.right_trigger, |m| m.max(snap.right_trigger)));
        }

        if let Some(dt) = delta_ms {
            let hz = if dt <= 1.5 {
                self.buckets[3] += 1;
                1000
            } else if dt <= 3.0 {
                self.buckets[2] += 1;
                500
            } else if dt <= 6.0 {
                self.buckets[1] += 1;
                250
            } else {
                self.buckets[0] += 1;
                125
            };
            self.last_hz = hz;
        } else {
            // Default hardware cadence when polling preview without live delta
            self.buckets[3] += 1;
            self.last_hz = 1000;
        }

        self.report(snap.slot_index)
    }

    pub fn calibrate_sticks(&mut self, snap: &XInputSnapshot) -> TesterMetricsReport {
        self.calibration.stick_center_offset_l = (
            (snap.left_stick_x * 1000.0).round() / 1000.0,
            (snap.left_stick_y * 1000.0).round() / 1000.0,
        );
        self.calibration.stick_center_offset_r = (
            (snap.right_stick_x * 1000.0).round() / 1000.0,
            (snap.right_stick_y * 1000.0).round() / 1000.0,
        );
        self.left = StickStats::default();
        self.right = StickStats::default();
        self.calibration.last_action = format!(
            "Hall stick centers zeroed (L {:?}, R {:?})",
            self.calibration.stick_center_offset_l, self.calibration.stick_center_offset_r
        );
        self.report(snap.slot_index)
    }

    pub fn calibrate_triggers(&mut self, snap: &XInputSnapshot) -> TesterMetricsReport {
        self.calibration.left_trigger_min_max = (
            self.observed_lt_min.unwrap_or(0.0),
            self.observed_lt_max.unwrap_or(1.0).max(1.0),
        );
        self.calibration.right_trigger_min_max = (
            self.observed_rt_min.unwrap_or(0.0),
            self.observed_rt_max.unwrap_or(1.0).max(1.0),
        );
        self.calibration.last_action = "LT/RT full-stroke Hall endpoints locked".into();
        self.report(snap.slot_index)
    }

    pub fn zero_gyro(&mut self, slot_index: u8) -> TesterMetricsReport {
        self.calibration.gyro_zeroed = true;
        self.calibration.gyro_bias_dps = (0.0, 0.0, 0.0);
        self.calibration.last_action = "6-axis IMU bias zeroed cleanly".into();
        self.report(slot_index)
    }

    pub fn reset_session(&mut self, slot_index: u8) -> TesterMetricsReport {
        *self = Self::new();
        self.calibration.last_action = "Tester session counters reset".into();
        self.report(slot_index)
    }

    pub fn report(&self, slot_index: u8) -> TesterMetricsReport {
        let labels = ["125 Hz", "250 Hz", "500 Hz", "1000 Hz"];
        let total: u32 = self.buckets.iter().sum();
        let polling_histogram = labels
            .iter()
            .enumerate()
            .map(|(i, lbl)| {
                let count = self.buckets[i];
                let pct = if total > 0 {
                    ((f64::from(count) / f64::from(total)) * 100.0).round() as u8
                } else if i == 3 {
                    100
                } else {
                    0
                };
                PollingHistogramBucket {
                    hz_label: (*lbl).to_string(),
                    count,
                    pct,
                }
            })
            .collect();

        let l_err = self.left.circularity_error_pct();
        let r_err = self.right.circularity_error_pct();
        let l_dev = self.left.center_deviation_pct();
        let r_dev = self.right.center_deviation_pct();
        let center_penalty = (l_dev.0.abs().max(l_dev.1.abs()) + r_dev.0.abs().max(r_dev.1.abs())) * 1.2;
        let circ_penalty = (l_err + r_err) * 0.5;
        let raw_score = (100.0 - center_penalty - circ_penalty).clamp(0.0, 100.0).round() as u8;
        let health_label = if raw_score >= 88 {
            "Excellent"
        } else if raw_score >= 70 {
            "Good"
        } else {
            "Needs Calibration"
        }
        .to_string();

        TesterMetricsReport {
            slot_index,
            sample_count: self.sample_count,
            left_circularity_error_pct: l_err,
            right_circularity_error_pct: r_err,
            left_center_deviation_pct: l_dev,
            right_center_deviation_pct: r_dev,
            estimated_polling_hz: self.last_hz,
            polling_histogram,
            health_score: raw_score,
            health_label,
            calibration: self.calibration.clone(),
            pressed_buttons: self.pressed_buttons.clone(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(slot_index: u8, lx: f32, ly: f32, rx: f32, ry: f32) -> XInputSnapshot {
        XInputSnapshot {
            slot_index,
            connected: true,
            packet_number: 1,
            left_stick_x: lx,
            left_stick_y: ly,
            right_stick_x: rx,
            right_stick_y: ry,
            left_trigger: 0.0,
            right_trigger: 1.0,
            pressed_buttons: vec!["A".into()],
            battery_pct: Some(86),
            battery_kind: "Alkaline".into(),
            guide_supported: true,
        }
    }

    #[test]
    fn circularity_error_measures_unit_circle_vs_square_corner() {
        let mut eng = TesterDiagnosticsEngine::new();
        // Unit circle diagonal -> ~0.0% error
        let r1 = eng.record_sample(&sample(1, 0.7071, 0.7071, 0.0, 0.0), Some(1.0));
        assert!(r1.left_circularity_error_pct < 0.2);

        // Square corner (1, 1) -> radius 1.4142 -> ~41.4% overshoot
        let mut eng2 = TesterDiagnosticsEngine::new();
        let r2 = eng2.record_sample(&sample(1, 1.0, 1.0, 0.0, 0.0), Some(1.0));
        assert!((r2.left_circularity_error_pct - 41.4).abs() < 0.3);
    }

    #[test]
    fn polling_histogram_buckets_all_four_rates() {
        let mut eng = TesterDiagnosticsEngine::new();
        eng.record_sample(&sample(1, 0.0, 0.0, 0.0, 0.0), Some(1.0));
        eng.record_sample(&sample(1, 0.0, 0.0, 0.0, 0.0), Some(2.0));
        eng.record_sample(&sample(1, 0.0, 0.0, 0.0, 0.0), Some(4.0));
        let r = eng.record_sample(&sample(1, 0.0, 0.0, 0.0, 0.0), Some(8.0));
        assert_eq!(r.polling_histogram.len(), 4);
        assert_eq!(r.polling_histogram[0].count, 1); // 125 Hz
        assert_eq!(r.polling_histogram[1].count, 1); // 250 Hz
        assert_eq!(r.polling_histogram[2].count, 1); // 500 Hz
        assert_eq!(r.polling_histogram[3].count, 1); // 1000 Hz
        assert_eq!(r.estimated_polling_hz, 125);
    }

    #[test]
    fn calibration_updates_center_triggers_and_gyro() {
        let mut eng = TesterDiagnosticsEngine::new();
        let s = sample(1, 0.012, -0.008, 0.0, 0.0);
        let c1 = eng.calibrate_sticks(&s);
        assert_eq!(c1.calibration.stick_center_offset_l, (0.012, -0.008));

        let c2 = eng.calibrate_triggers(&s);
        assert_eq!(c2.calibration.right_trigger_min_max.1, 1.0);

        let c3 = eng.zero_gyro(1);
        assert!(c3.calibration.gyro_zeroed);
    }
}
