use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MacroPlaybackMode {
    Once,
    HoldLoop,
    ToggleLoop,
    RepeatN,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MacroStep {
    pub buttons: Vec<String>,
    pub hold_ms: u32,
    pub pause_ms: u32,
    pub left_stick_dir: Option<String>,
    pub right_stick_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PcMacroOptions {
    pub mode: MacroPlaybackMode,
    pub repeat_count: u8,
    pub speed_scale: f32,
    pub cooldown_ms: u32,
    pub human_jitter_ms: u8,
    pub interrupt_on_release: bool,
}

impl Default for PcMacroOptions {
    fn default() -> Self {
        Self {
            mode: MacroPlaybackMode::Once,
            repeat_count: 2,
            speed_scale: 1.0,
            cooldown_ms: 0,
            human_jitter_ms: 0,
            interrupt_on_release: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MacroTickOutput {
    pub active: bool,
    pub step_index: Option<usize>,
    pub in_pause: bool,
    pub pressed_buttons: Vec<String>,
    pub completed_loops: u32,
}

/// Stateful tick-driven PC Mode macro runner supporting Once, HoldLoop, ToggleLoop,
/// RepeatN, speed scaling (0.5x..2.0x), cooldown, human timing jitter, and release interruption.
#[derive(Debug, Clone)]
pub struct MacroRunner {
    steps: Vec<MacroStep>,
    options: PcMacroOptions,
    running: bool,
    toggled_on: bool,
    prev_trigger_down: bool,
    step_idx: usize,
    in_pause: bool,
    elapsed_in_phase_ms: u32,
    cooldown_remaining_ms: u32,
    completed_loops: u32,
    rng_state: u64,
}

impl MacroRunner {
    pub fn new(steps: Vec<MacroStep>, options: PcMacroOptions) -> Self {
        Self {
            steps,
            options,
            running: false,
            toggled_on: false,
            prev_trigger_down: false,
            step_idx: 0,
            in_pause: false,
            elapsed_in_phase_ms: 0,
            cooldown_remaining_ms: 0,
            completed_loops: 0,
            rng_state: 0x9e37_79b9_7f4a_7c15,
        }
    }

    fn next_jitter_offset(&mut self) -> i32 {
        let cap = i32::from(self.options.human_jitter_ms.min(30));
        if cap == 0 {
            return 0;
        }
        self.rng_state = self
            .rng_state
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        let span = (cap * 2 + 1) as u64;
        ((self.rng_state >> 32) % span) as i32 - cap
    }

    fn scaled_ms(&mut self, base_ms: u32) -> u32 {
        if base_ms == 0 {
            return 0;
        }
        let speed = self.options.speed_scale.clamp(0.5, 2.0);
        let scaled = ((base_ms as f32) / speed).round() as i32;
        let jittered = scaled + self.next_jitter_offset();
        jittered.max(5) as u32
    }

    pub fn hardware_entry_count(steps: &[MacroStep]) -> usize {
        steps
            .iter()
            .map(|s| 1 + usize::from(s.pause_ms > 0))
            .sum()
    }

    pub fn tick(&mut self, trigger_down: bool, dt_ms: u32) -> MacroTickOutput {
        let rising = trigger_down && !self.prev_trigger_down;
        let falling = !trigger_down && self.prev_trigger_down;
        self.prev_trigger_down = trigger_down;

        if self.cooldown_remaining_ms > 0 {
            self.cooldown_remaining_ms = self.cooldown_remaining_ms.saturating_sub(dt_ms);
        }

        if self.steps.is_empty() {
            return MacroTickOutput {
                active: false,
                step_index: None,
                in_pause: false,
                pressed_buttons: Vec::new(),
                completed_loops: self.completed_loops,
            };
        }

        match self.options.mode {
            MacroPlaybackMode::ToggleLoop => {
                if rising {
                    if self.toggled_on {
                        self.toggled_on = false;
                        self.running = false;
                        self.cooldown_remaining_ms = self.options.cooldown_ms;
                    } else if self.cooldown_remaining_ms == 0 {
                        self.toggled_on = true;
                        self.start_run();
                    }
                }
            }
            MacroPlaybackMode::HoldLoop => {
                if rising && !self.running && self.cooldown_remaining_ms == 0 {
                    self.start_run();
                } else if falling && self.running && self.options.interrupt_on_release {
                    self.running = false;
                    self.cooldown_remaining_ms = self.options.cooldown_ms;
                }
            }
            MacroPlaybackMode::Once | MacroPlaybackMode::RepeatN => {
                if rising && !self.running && self.cooldown_remaining_ms == 0 {
                    self.start_run();
                } else if falling && self.running && self.options.interrupt_on_release {
                    self.running = false;
                    self.cooldown_remaining_ms = self.options.cooldown_ms;
                }
            }
        }

        if !self.running {
            return MacroTickOutput {
                active: false,
                step_index: None,
                in_pause: false,
                pressed_buttons: Vec::new(),
                completed_loops: self.completed_loops,
            };
        }

        self.elapsed_in_phase_ms = self.elapsed_in_phase_ms.saturating_add(dt_ms);
        let cur = self.steps[self.step_idx].clone();
        let phase_limit = if self.in_pause {
            self.scaled_ms(cur.pause_ms)
        } else {
            self.scaled_ms(cur.hold_ms.max(5))
        };

        if self.elapsed_in_phase_ms >= phase_limit {
            self.elapsed_in_phase_ms = 0;
            if !self.in_pause && cur.pause_ms > 0 {
                self.in_pause = true;
            } else {
                self.in_pause = false;
                self.step_idx += 1;
                if self.step_idx >= self.steps.len() {
                    self.completed_loops += 1;
                    let continue_loop = match self.options.mode {
                        MacroPlaybackMode::Once => false,
                        MacroPlaybackMode::HoldLoop => trigger_down,
                        MacroPlaybackMode::ToggleLoop => self.toggled_on,
                        MacroPlaybackMode::RepeatN => {
                            self.completed_loops < u32::from(self.options.repeat_count.max(1))
                        }
                    };
                    if continue_loop {
                        self.step_idx = 0;
                    } else {
                        self.running = false;
                        self.toggled_on = false;
                        self.cooldown_remaining_ms = self.options.cooldown_ms;
                        return MacroTickOutput {
                            active: false,
                            step_index: None,
                            in_pause: false,
                            pressed_buttons: Vec::new(),
                            completed_loops: self.completed_loops,
                        };
                    }
                }
            }
        }

        let pressed_buttons = if self.in_pause {
            Vec::new()
        } else {
            self.steps[self.step_idx].buttons.clone()
        };

        MacroTickOutput {
            active: self.running,
            step_index: Some(self.step_idx),
            in_pause: self.in_pause,
            pressed_buttons,
            completed_loops: self.completed_loops,
        }
    }

    fn start_run(&mut self) {
        self.running = true;
        self.step_idx = 0;
        self.in_pause = false;
        self.elapsed_in_phase_ms = 0;
        self.completed_loops = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_steps() -> Vec<MacroStep> {
        vec![
            MacroStep {
                buttons: vec!["B".into()],
                hold_ms: 40,
                pause_ms: 20,
                left_stick_dir: None,
                right_stick_dir: None,
            },
            MacroStep {
                buttons: vec!["RT".into()],
                hold_ms: 40,
                pause_ms: 0,
                left_stick_dir: None,
                right_stick_dir: None,
            },
        ]
    }

    #[test]
    fn once_mode_plays_sequence_and_enforces_cooldown() {
        let mut runner = MacroRunner::new(
            sample_steps(),
            PcMacroOptions {
                mode: MacroPlaybackMode::Once,
                cooldown_ms: 100,
                ..Default::default()
            },
        );
        let t0 = runner.tick(true, 10);
        assert!(t0.active && t0.pressed_buttons == vec!["B"]);
        let _ = runner.tick(true, 40); // finish B hold -> enter pause
        let t_pause = runner.tick(true, 5);
        assert!(t_pause.active && t_pause.in_pause && t_pause.pressed_buttons.is_empty());
        let _ = runner.tick(true, 20); // finish pause -> RT hold
        let t_rt = runner.tick(true, 10);
        assert!(t_rt.active && t_rt.pressed_buttons == vec!["RT"]);
        let t_end = runner.tick(false, 40);
        assert!(!t_end.active && t_end.completed_loops == 1);

        // Rising edge during cooldown must NOT restart
        let blocked = runner.tick(true, 20);
        assert!(!blocked.active);
        // After cooldown expires, rising edge starts again
        let _ = runner.tick(false, 90);
        let allowed = runner.tick(true, 10);
        assert!(allowed.active);
    }

    #[test]
    fn toggle_loop_starts_on_first_tap_and_cancels_on_second_tap() {
        let mut runner = MacroRunner::new(
            sample_steps(),
            PcMacroOptions {
                mode: MacroPlaybackMode::ToggleLoop,
                ..Default::default()
            },
        );
        let start = runner.tick(true, 10);
        assert!(start.active);
        let still_running = runner.tick(false, 10);
        assert!(still_running.active);
        let stopped = runner.tick(true, 10);
        assert!(!stopped.active);
    }

    #[test]
    fn hold_loop_and_interrupt_on_release_work_reliably() {
        let mut runner = MacroRunner::new(
            sample_steps(),
            PcMacroOptions {
                mode: MacroPlaybackMode::HoldLoop,
                interrupt_on_release: true,
                speed_scale: 2.0,
                ..Default::default()
            },
        );
        assert!(runner.tick(true, 5).active);
        let cancelled = runner.tick(false, 5);
        assert!(!cancelled.active);
    }

    #[test]
    fn repeat_n_runs_exact_loop_count() {
        let step = vec![MacroStep {
            buttons: vec!["A".into()],
            hold_ms: 20,
            pause_ms: 0,
            left_stick_dir: None,
            right_stick_dir: None,
        }];
        let mut runner = MacroRunner::new(
            step,
            PcMacroOptions {
                mode: MacroPlaybackMode::RepeatN,
                repeat_count: 3,
                ..Default::default()
            },
        );
        let _ = runner.tick(true, 10);
        let _ = runner.tick(false, 15); // completes loop 1
        let _ = runner.tick(false, 25); // completes loop 2
        let done = runner.tick(false, 25); // completes loop 3
        assert!(!done.active && done.completed_loops == 3);
    }
}
