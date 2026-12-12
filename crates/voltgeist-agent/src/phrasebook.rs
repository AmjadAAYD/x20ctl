use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::OnceLock;

static PHRASEBOOK_JSON: &str = include_str!("phrasebook.json");
static INDEX_CELL: OnceLock<PhrasebookIndex> = OnceLock::new();
static KNOWN_WORDS_CELL: OnceLock<HashSet<String>> = OnceLock::new();

pub const MATCH_THRESHOLD: f64 = 0.28;
const SEED_WEIGHT: f64 = 2.0;
const NEIGHBOURS: usize = 7;

#[derive(Debug, Clone, Default)]
pub struct ExtractedSlots {
    pub sticks: Vec<&'static str>,
    pub triggers: Vec<&'static str>,
    pub buttons: Vec<String>,
    pub paddles: Vec<String>,
    pub numbers: Vec<f64>,
    pub curve_preset: Option<String>,
    pub implied_stick: Option<&'static str>,
    pub assumed_notes: Vec<String>,
    pub text: String,
}

struct IndexedRow {
    intent: String,
    weight: f64,
    vector: HashMap<String, f64>,
}

pub struct PhrasebookIndex {
    rows: Vec<IndexedRow>,
    idf: HashMap<String, f64>,
}

pub fn intent_seeds() -> &'static [(&'static str, &'static [&'static str])] {
    &[
        (
            "stick_sniping",
            &[
                "Make my right stick good for sniping",
                "Make my right stick more precise for sniping",
                "I need precise aim for sniping",
                "Set me up for snipers",
                "Better long range aim",
                "Make aiming more precise",
                "precision aiming please",
                "Slower for aiming please",
            ],
        ),
        (
            "stick_twitchy",
            &[
                "My aim feels too twitchy",
                "My aim is too sensitive",
                "The camera moves way too fast",
                "My crosshair is jumpy",
                "Aim feels shaky",
                "Small moves make my aim jump too far",
                "I keep overshooting my targets",
            ],
        ),
        (
            "stick_smooth",
            &[
                "Make my sticks smooth",
                "Smooth out my sticks",
                "I want smoother sticks",
                "Give my sticks a smooth feel",
                "Make the left stick smooth",
                "Steadier tracking please",
                "Make my stick movement less choppy",
            ],
        ),
        (
            "stick_fast",
            &[
                "Make my sticks faster",
                "I want more responsive sticks",
                "Faster turning",
                "My camera turns too slowly",
                "Make my right stick quicker",
                "Speed up my sticks",
                "My aim feels sluggish",
            ],
        ),
        (
            "stick_curve_set",
            &[
                "Set my right stick curve to slow",
                "Use the fine curve on my left stick",
                "Put both sticks on the default curve",
                "Change the stick curve to quick",
                "Left stick curve smooth",
            ],
        ),
        (
            "stick_drift",
            &[
                "My right stick drifts a little",
                "My left stick moves on its own",
                "Fix my stick drift",
                "My camera keeps slowly turning by itself",
                "Check my sticks for drift",
                "My character walks by himself",
                "Stick drift",
                "The aim creeps when I let go",
                "My stick is drifting",
            ],
        ),
        (
            "stick_deadzone_set",
            &[
                "Set my left stick dead zone to 8",
                "Right stick dead zone 5",
                "Put the dead zone on both sticks at 4",
                "Change my stick deadzone to 10 percent",
                "Left stick deadzone to 3",
            ],
        ),
        (
            "stick_deadzone_remove",
            &[
                "Remove the dead zone on my sticks",
                "No dead zone on my right stick",
                "Turn off the stick dead zone",
                "Zero dead zone on both sticks",
            ],
        ),
        (
            "stick_full_at_set",
            &[
                "Right stick full speed at 85",
                "Make my left stick reach max at 90",
                "Set the outer dead zone of my sticks to 80",
                "Full speed at 75 on the right stick",
            ],
        ),
        (
            "stick_small_moves",
            &[
                "Small stick movements don't register in my game",
                "Tiny movements of my stick do nothing in game",
                "The game ignores small aim adjustments",
                "Add an anti dead zone",
                "My small corrections don't register",
            ],
        ),
        (
            "trigger_fast",
            &[
                "I want faster triggers for shooting",
                "Hair triggers for Call of Duty",
                "Make my triggers shoot faster",
                "Hair trigger on my right trigger",
                "Quick triggers for shooters",
                "Shorter trigger pull",
                "I want to shoot quicker",
            ],
        ),
        (
            "trigger_slow",
            &[
                "Slow progressive triggers for racing",
                "Better throttle control for racing games",
                "Make my triggers progressive",
                "I need finer brake control",
                "Racing setup for my triggers",
            ],
        ),
        (
            "trigger_curve_set",
            &[
                "Set my right trigger curve to quick",
                "Left trigger curve smooth",
                "Put my triggers on the default curve",
                "Use the fine curve on my triggers",
            ],
        ),
        (
            "trigger_deadzone_set",
            &[
                "Set my right trigger dead zone to 5",
                "Left trigger deadzone 3",
                "Trigger dead zone 2 on both triggers",
            ],
        ),
        (
            "trigger_deadzone_remove",
            &[
                "Remove the dead zone on both triggers",
                "No dead zone on my triggers",
                "Turn off the trigger dead zone",
                "Zero trigger deadzone",
            ],
        ),
        (
            "trigger_full_at_set",
            &[
                "Right trigger fully pressed at 50",
                "Set my left trigger full at 60",
                "Triggers full press at 40",
            ],
        ),
        (
            "turbo_on",
            &[
                "Turbo on X 12 presses a second",
                "Put turbo on RB",
                "Rapid fire on my right trigger",
                "Turbo A at 15",
                "Make B turbo",
                "Auto fire on X",
            ],
        ),
        (
            "turbo_off",
            &[
                "Turn off turbo on X",
                "Stop the turbo on RB",
                "No more turbo on A",
                "Disable rapid fire on my right trigger",
                "Remove turbo from B",
            ],
        ),
        (
            "remap_swap",
            &[
                "Swap A and B",
                "Switch X and Y",
                "Swap my bumpers",
                "Exchange LB and RB",
                "Flip A and B like a Nintendo controller",
            ],
        ),
        (
            "remap_to",
            &[
                "Make LB act like RB",
                "Map X to A",
                "I want Y to work as B",
                "Turn my left bumper into the A button",
                "Remap B to X",
            ],
        ),
        (
            "paddle_set",
            &[
                "Put jump on M1",
                "Put jump on M5",
                "M2 should press B",
                "Set paddle 1 to A",
                "Make my back paddle M3 jump",
            ],
        ),
        (
            "reset_target",
            &[
                "Reset my right trigger",
                "Put my left stick back to default",
                "Reset the A button",
                "Undo everything on my right stick",
                "Reset X",
            ],
        ),
        (
            "reset_all",
            &[
                "Reset everything",
                "Put all my settings back to default",
                "Start over",
                "Factory reset my settings",
                "Clear all my changes",
                "Restore defaults",
            ],
        ),
        (
            "pc_mode_on",
            &[
                "Turn on PC mode",
                "My settings don't do anything in games",
                "Enable PC mode",
                "Make my settings work in games",
                "Switch PC mode on",
                "Nothing changes in game",
            ],
        ),
        (
            "pc_mode_off",
            &[
                "Switch PC mode off",
                "Turn off PC mode",
                "Disable PC mode",
                "Stop PC mode",
            ],
        ),
        (
            "greeting",
            &[
                "Hi",
                "Hello",
                "What can you do",
                "Help",
                "Hey there",
                "Who are you",
            ],
        ),
    ]
}

fn is_stopword(w: &str) -> bool {
    matches!(
        w,
        "a" | "my"
            | "the"
            | "i"
            | "please"
            | "can"
            | "you"
            | "could"
            | "would"
            | "me"
            | "it"
            | "its"
            | "is"
            | "be"
            | "so"
            | "just"
            | "an"
            | "this"
            | "that"
            | "im"
            | "id"
            | "some"
            | "hey"
            | "pls"
            | "plz"
            | "ok"
            | "okay"
            | "now"
            | "will"
            | "do"
            | "does"
            | "are"
            | "of"
            | "in"
    )
}

fn stem(word: &str) -> String {
    if word.starts_with(|c: char| c.is_ascii_uppercase()) {
        return word.to_string();
    }
    if word.ends_with("ing") && word.len() > 5 {
        return word[..word.len() - 3].to_string();
    }
    if word.ends_with("ed") && word.len() > 4 {
        return word[..word.len() - 2].to_string();
    }
    if word.ends_with('s') && !word.ends_with("ss") && word.len() > 3 {
        return word[..word.len() - 1].to_string();
    }
    word.to_string()
}

fn is_number_token(w: &str) -> bool {
    let trimmed = w.trim_end_matches('%');
    !trimmed.is_empty() && trimmed.parse::<f64>().is_ok()
}

pub fn tokenize(sentence: &str) -> Vec<String> {
    let lowered = sentence
        .to_ascii_lowercase()
        .replace('\u{2019}', "'")
        .replace("dead zone", "deadzone")
        .replace("dead-zone", "deadzone")
        .replace("anti deadzone", "antideadzone")
        .replace("anti-deadzone", "antideadzone")
        .replace("pc mode", "pcmode")
        .replace("full speed", "fullspeed")
        .replace("thumb stick", "thumbstick")
        .replace("thumb sticks", "thumbsticks")
        .replace("left stick", "STICK")
        .replace("right stick", "STICK")
        .replace("left analog", "STICK")
        .replace("right analog", "STICK")
        .replace("left joystick", "STICK")
        .replace("right joystick", "STICK")
        .replace("left trigger", "TRIGGER")
        .replace("right trigger", "TRIGGER")
        .replace("left bumper", "BTN")
        .replace("right bumper", "BTN");

    let raw_words: Vec<&str> = lowered
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '\'' && c != '%')
        .filter(|w| !w.is_empty())
        .collect();

    let mut words: Vec<String> = Vec::with_capacity(raw_words.len());
    for (idx, &raw) in raw_words.iter().enumerate() {
        let prev = idx.checked_sub(1).and_then(|i| raw_words.get(i)).copied().unwrap_or("");
        let next = raw_words.get(idx + 1).copied().unwrap_or("");

        if is_number_token(raw) {
            words.push("NUM".to_string());
            continue;
        }
        if raw == "percent" && prev.chars().all(|c| c.is_ascii_digit() || c == '.') {
            continue;
        }
        if raw == "STICK" || raw == "TRIGGER" || raw == "BTN" {
            words.push(raw.to_string());
            continue;
        }

        let mapped = match raw {
            "stick" | "sticks" | "analog" | "analogs" | "joystick" | "joysticks"
            | "thumbstick" | "thumbsticks" | "ls" | "rs" => Some("STICK"),
            "trigger" | "triggers" | "lt" | "rt" | "l2" | "r2" => Some("TRIGGER"),
            "m1" | "m2" | "m3" | "m4" | "m5" | "m6" | "p1" | "p2" | "p3" | "p4" | "p5" | "p6" => {
                Some("PADDLE")
            }
            "lb" | "rb" | "l1" | "r1" | "l3" | "r3" | "b" | "x" | "y" => Some("BTN"),
            "a" if next == "button"
                || matches!(
                    prev,
                    "swap" | "remap" | "map" | "on" | "to" | "as" | "onto" | "with" | "and" | "turbo"
                ) =>
            {
                Some("BTN")
            }
            _ => None,
        };

        if let Some(placeholder) = mapped {
            words.push(placeholder.to_string());
            continue;
        }
        if is_stopword(raw) {
            continue;
        }
        let cleaned = raw.trim_matches('\'');
        if !cleaned.is_empty() {
            words.push(stem(cleaned));
        }
    }

    let mut tokens = words.clone();
    for pair in words.windows(2) {
        tokens.push(format!("{}_{}", pair[0], pair[1]));
    }
    tokens
}

fn known_words() -> &'static HashSet<String> {
    KNOWN_WORDS_CELL.get_or_init(|| {
        let mut set: HashSet<String> = HashSet::new();
        let extra = [
            "sticks", "stick", "triggers", "trigger", "buttons", "button", "turbo", "paddles",
            "paddle", "drift", "drifting", "deadzone", "antideadzone", "curves", "curve",
            "battery", "controller", "controllers", "remap", "sensitivity", "raise", "lower",
            "increase", "decrease", "reduce", "boost", "speed", "slower", "faster", "camera",
            "movement", "looking", "turning", "sniping", "sniper", "racing", "smooth", "smoother",
            "twitchy", "responsive", "precision", "precise", "vibration", "rumble", "haptics",
            "rainbow", "ambient", "breathe", "breathing", "moonlight", "strobe", "purple",
            "yellow", "orange", "magenta", "turquoise", "crimson", "emerald", "diagnostics",
            "calibrate", "calibration", "mouse", "macros", "macro", "wireless", "bluetooth",
            "dongle", "rocket", "league", "valorant", "fortnite", "forza", "elden", "cyberpunk",
        ];
        for w in extra {
            set.insert(w.to_string());
        }
        for (_, seeds) in intent_seeds() {
            for s in *seeds {
                for tok in s.to_ascii_lowercase().split(|c: char| !c.is_ascii_alphabetic()) {
                    if tok.len() >= 3 {
                        set.insert(tok.to_string());
                    }
                }
            }
        }
        if let Ok(map) = serde_json::from_str::<BTreeMap<String, Vec<String>>>(PHRASEBOOK_JSON) {
            for sentences in map.values() {
                for s in sentences {
                    for tok in s.to_ascii_lowercase().split(|c: char| !c.is_ascii_alphabetic()) {
                        if tok.len() >= 3 {
                            set.insert(tok.to_string());
                        }
                    }
                }
            }
        }
        set
    })
}

fn osa_distance(a: &str, b: &str) -> usize {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    let n = ab.len();
    let m = bb.len();
    let mut d = vec![vec![0usize; m + 1]; n + 1];
    for (i, row) in d.iter_mut().enumerate().take(n + 1) {
        row[0] = i;
    }
    for j in 0..=m {
        d[0][j] = j;
    }
    for i in 1..=n {
        for j in 1..=m {
            let cost = usize::from(ab[i - 1] != bb[j - 1]);
            let mut best = (d[i - 1][j] + 1)
                .min(d[i][j - 1] + 1)
                .min(d[i - 1][j - 1] + cost);
            if i > 1 && j > 1 && ab[i - 1] == bb[j - 2] && ab[i - 2] == bb[j - 1] {
                best = best.min(d[i - 2][j - 2] + 1);
            }
            d[i][j] = best;
        }
    }
    d[n][m]
}

fn fix_word_spelling(word: &str) -> String {
    let lower = word.to_ascii_lowercase();
    if lower.len() < 5 || !lower.bytes().all(|b| b.is_ascii_alphabetic()) {
        return word.to_string();
    }
    let dict = known_words();
    if dict.contains(&lower) {
        return word.to_string();
    }
    let max_dist = if lower.len() >= 7 { 2 } else { 1 };
    let mut best: Option<&String> = None;
    let mut best_dist = usize::MAX;
    for candidate in dict {
        if candidate.len().abs_diff(lower.len()) > max_dist || candidate.len() < 3 {
            continue;
        }
        let dist = osa_distance(&lower, candidate);
        if dist <= max_dist && (dist < best_dist || (dist == best_dist && best.map_or(true, |b| candidate < b))) {
            best_dist = dist;
            best = Some(candidate);
        }
    }
    best.cloned().unwrap_or_else(|| word.to_string())
}

pub fn fix_spelling(sentence: &str) -> String {
    let mut out = String::with_capacity(sentence.len());
    let mut current = String::new();
    for ch in sentence.chars() {
        if ch.is_ascii_alphabetic() {
            current.push(ch);
        } else {
            if !current.is_empty() {
                out.push_str(&fix_word_spelling(&current));
                current.clear();
            }
            out.push(ch);
        }
    }
    if !current.is_empty() {
        out.push_str(&fix_word_spelling(&current));
    }
    out
}

pub fn index() -> &'static PhrasebookIndex {
    INDEX_CELL.get_or_init(build_index)
}

fn build_index() -> PhrasebookIndex {
    let mut examples: Vec<(String, f64, Vec<String>)> = Vec::with_capacity(3250);
    let valid_intents: HashSet<&str> = intent_seeds().iter().map(|(id, _)| *id).collect();

    for (id, seeds) in intent_seeds() {
        for seed in *seeds {
            examples.push(((*id).to_string(), SEED_WEIGHT, tokenize(seed)));
        }
    }

    if let Ok(pb) = serde_json::from_str::<BTreeMap<String, Vec<String>>>(PHRASEBOOK_JSON) {
        for (intent, sentences) in pb {
            if valid_intents.contains(intent.as_str()) {
                for s in sentences {
                    examples.push((intent.clone(), 1.0, tokenize(&s)));
                }
            }
        }
    }

    let doc_count = examples.len() as f64;
    let mut df: HashMap<String, usize> = HashMap::new();
    for (_, _, toks) in &examples {
        let unique: HashSet<&String> = toks.iter().collect();
        for tok in unique {
            *df.entry(tok.clone()).or_insert(0) += 1;
        }
    }

    let idf: HashMap<String, f64> = df
        .into_iter()
        .map(|(tok, count)| (tok, ((1.0 + doc_count) / (1.0 + count as f64)).ln() + 1.0))
        .collect();

    let rows = examples
        .into_iter()
        .map(|(intent, weight, toks)| IndexedRow {
            intent,
            weight,
            vector: build_vector(&toks, &idf),
        })
        .collect();

    PhrasebookIndex { rows, idf }
}

fn build_vector(tokens: &[String], idf: &HashMap<String, f64>) -> HashMap<String, f64> {
    let mut counts: HashMap<&str, usize> = HashMap::new();
    for t in tokens {
        *counts.entry(t.as_str()).or_insert(0) += 1;
    }
    let mut vec: HashMap<String, f64> = HashMap::with_capacity(counts.len());
    let mut norm_sq = 0.0f64;
    for (tok, c) in counts {
        if let Some(&w) = idf.get(tok) {
            let val = (c as f64) * w;
            norm_sq += val * val;
            vec.insert(tok.to_string(), val);
        }
    }
    let norm = norm_sq.sqrt();
    if norm > 0.0 {
        for v in vec.values_mut() {
            *v /= norm;
        }
    }
    vec
}

fn dot_product(a: &HashMap<String, f64>, b: &HashMap<String, f64>) -> f64 {
    let mut sum = 0.0;
    for (k, &x) in a {
        if let Some(&y) = b.get(k) {
            sum += x * y;
        }
    }
    sum
}

impl PhrasebookIndex {
    pub fn classify(&self, sentence: &str) -> Option<(String, f64)> {
        let tokens = tokenize(sentence);
        let has_known_unigram = tokens
            .iter()
            .any(|t| t != "NUM" && !t.contains('_') && self.idf.contains_key(t));
        if !has_known_unigram {
            return None;
        }
        let q = build_vector(&tokens, &self.idf);
        if q.is_empty() {
            return None;
        }

        let lower = format!(" {} ", sentence.to_ascii_lowercase());
        let mentions_stick = has_any_word(
            &lower,
            &[
                "stick", "sticks", "analog", "analogs", "joystick", "joysticks", "thumbstick",
                "thumbsticks", "ls", "rs", "aim", "aiming", "camera", "crosshair",
            ],
        );
        let mentions_trigger = has_any_word(
            &lower,
            &[
                "trigger", "triggers", "lt", "rt", "l2", "r2", "throttle", "brake", "brakes",
                "gas", "pedal", "pedals",
            ],
        );
        let mentions_off = has_any_word(
            &lower,
            &["off", "stop", "disable", "kill", "remove", "without"],
        ) || lower.contains("no more")
            || lower.contains("get rid");
        let mentions_pc = lower.contains("pc mode")
            || lower.contains("in game")
            || lower.contains("nothing changes");

        let mut scored: Vec<(&str, f64, f64)> = self
            .rows
            .iter()
            .filter(|r| {
                let id = r.intent.as_str();
                if id.starts_with("trigger_") && mentions_stick && !mentions_trigger {
                    return false;
                }
                if id.starts_with("stick_") && mentions_trigger && !mentions_stick {
                    return false;
                }
                if id.starts_with("pc_mode") && !mentions_pc {
                    return false;
                }
                if id.ends_with("_off") && !mentions_off {
                    return false;
                }
                if id.ends_with("_on") && mentions_off {
                    return false;
                }
                true
            })
            .filter_map(|r| {
                let sim = dot_product(&q, &r.vector);
                if sim > 0.0 {
                    Some((r.intent.as_str(), r.weight, sim))
                } else {
                    None
                }
            })
            .collect();

        scored.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap_or(std::cmp::Ordering::Equal));
        scored.truncate(NEIGHBOURS);
        if scored.is_empty() {
            return None;
        }

        let mut votes: HashMap<&str, (f64, f64)> = HashMap::new();
        for (intent, weight, sim) in scored {
            let entry = votes.entry(intent).or_insert((0.0, 0.0));
            entry.0 += sim * weight;
            if sim > entry.1 {
                entry.1 = sim;
            }
        }

        let (best_intent, (_, best_sim)) = votes
            .into_iter()
            .max_by(|a, b| a.1 .0.partial_cmp(&b.1 .0).unwrap_or(std::cmp::Ordering::Equal))?;

        if best_sim >= MATCH_THRESHOLD {
            Some((best_intent.to_string(), best_sim))
        } else {
            None
        }
    }

    pub fn phrase_count(&self) -> usize {
        self.rows.len()
    }
}

fn has_any_word(lower: &str, words: &[&str]) -> bool {
    lower
        .split(|c: char| !c.is_ascii_alphanumeric())
        .any(|tok| words.contains(&tok))
}

pub fn extract_slots(sentence: &str) -> ExtractedSlots {
    let text = sentence.to_ascii_lowercase().replace('\u{2019}', "'");
    let mut s = ExtractedSlots {
        text: text.clone(),
        ..Default::default()
    };

    let left_stick = text.contains("left stick")
        || text.contains("left analog")
        || text.contains("left joystick")
        || text.contains("left thumbstick")
        || text.contains("movement stick")
        || text.contains("move stick")
        || has_any_word(&text, &["ls"]);
    let right_stick = text.contains("right stick")
        || text.contains("right analog")
        || text.contains("right joystick")
        || text.contains("right thumbstick")
        || text.contains("aim stick")
        || text.contains("camera stick")
        || text.contains("look stick")
        || has_any_word(&text, &["rs"]);

    if left_stick {
        s.sticks.push("LeftStick");
    }
    if right_stick {
        s.sticks.push("RightStick");
    }
    if !left_stick
        && !right_stick
        && has_any_word(&text, &["sticks", "analogs", "joysticks", "thumbsticks"])
    {
        s.sticks.push("LeftStick");
        s.sticks.push("RightStick");
    }

    if has_any_word(
        &text,
        &["aim", "aiming", "camera", "look", "looking", "crosshair", "sniping", "snipe", "sniper", "reticle"],
    ) {
        s.implied_stick = Some("RightStick");
    } else if has_any_word(
        &text,
        &["walk", "walking", "moving", "movement", "character", "run", "running", "strafe"],
    ) {
        s.implied_stick = Some("LeftStick");
    }

    let lt = text.contains("left trigger") || has_any_word(&text, &["lt", "l2"]);
    let rt = text.contains("right trigger") || has_any_word(&text, &["rt", "r2"]);
    if lt {
        s.triggers.push("LeftTrigger");
    }
    if rt {
        s.triggers.push("RightTrigger");
    }
    if !lt && !rt && (text.contains("both triggers") || has_any_word(&text, &["triggers"])) {
        s.triggers.push("LeftTrigger");
        s.triggers.push("RightTrigger");
    }

    // Extract buttons in exact order of appearance
    let tokens: Vec<&str> = text
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
        .filter(|w| !w.is_empty())
        .collect();

    let mut push_btn = |btn: &str| {
        if !s.buttons.iter().any(|b| b == btn) {
            s.buttons.push(btn.to_string());
        }
    };

    let mut i = 0;
    while i < tokens.len() {
        let w = tokens[i];
        let prev = i.checked_sub(1).and_then(|k| tokens.get(k)).copied().unwrap_or("");
        let next = tokens.get(i + 1).copied().unwrap_or("");

        // Two-word button names
        if w == "left" && matches!(next, "bumper" | "shoulder") {
            push_btn("LB");
            i += 2;
            continue;
        }
        if w == "right" && matches!(next, "bumper" | "shoulder") {
            push_btn("RB");
            i += 2;
            continue;
        }
        if w == "left" && next == "trigger" {
            push_btn("LT");
            i += 2;
            continue;
        }
        if w == "right" && next == "trigger" {
            push_btn("RT");
            i += 2;
            continue;
        }
        if matches!(w, "dpad" | "d") && matches!(next, "up" | "down" | "left" | "right") {
            push_btn(&format!("DPAD_{}", next.to_ascii_uppercase()));
            i += 2;
            continue;
        }
        if w == "paddle" && matches!(next, "1" | "2" | "3" | "4" | "5" | "6") {
            let p = format!("M{next}");
            if !s.paddles.contains(&p) {
                s.paddles.push(p);
            }
            i += 2;
            continue;
        }

        match w {
            "lb" | "l1" => push_btn("LB"),
            "rb" | "r1" => push_btn("RB"),
            "lt" | "l2" => push_btn("LT"),
            "rt" | "r2" => push_btn("RT"),
            "l3" => push_btn("L3"),
            "r3" => push_btn("R3"),
            "dpad_up" => push_btn("DPAD_UP"),
            "dpad_down" => push_btn("DPAD_DOWN"),
            "dpad_left" => push_btn("DPAD_LEFT"),
            "dpad_right" => push_btn("DPAD_RIGHT"),
            "start" if !matches!(next, "over" | "again") => push_btn("START"),
            "select" | "view" | "share" => push_btn("SELECT"),
            "b" | "circle" => push_btn("B"),
            "x" | "square" => push_btn("X"),
            "y" | "triangle" => push_btn("Y"),
            "cross" => push_btn("A"),
            "a" if next == "button"
                || matches!(
                    prev,
                    "swap" | "switch" | "exchange" | "flip" | "remap" | "map" | "bind"
                        | "replace" | "make" | "on" | "to" | "as" | "onto" | "with" | "and"
                        | "press" | "like" | "turbo" | "reset" | "send"
                ) =>
            {
                push_btn("A")
            }
            "jump" => {
                push_btn("A");
                s.assumed_notes.push("Jump mapped to A (standard layout).".into());
            }
            "boost" => {
                push_btn("B");
                s.assumed_notes.push("Boost mapped to B (Rocket League default).".into());
            }
            "m1" | "m2" | "m3" | "m4" | "m5" | "m6" => {
                let p = w.to_ascii_uppercase();
                if !s.paddles.contains(&p) {
                    s.paddles.push(p);
                }
            }
            "p1" | "p2" | "p3" | "p4" | "p5" | "p6" => {
                let p = format!("M{}", &w[1..]);
                if !s.paddles.contains(&p) {
                    s.paddles.push(p);
                }
            }
            _ => {}
        }

        // Curve preset word
        if s.curve_preset.is_none() {
            s.curve_preset = match w {
                "smooth" | "smoother" => Some("smooth".into()),
                "quick" | "quicker" | "fast" | "faster" | "responsive" | "snappy" | "instant" => {
                    Some("quick".into())
                }
                "slow" | "slower" | "precise" | "precision" => Some("slow".into()),
                "fine" => Some("fine".into()),
                "default" | "normal" | "linear" => Some("default".into()),
                _ => None,
            };
        }

        i += 1;
    }

    // Extract numbers cleanly (including percentages like "8%" and decimals)
    for raw in text.split(|c: char| !c.is_ascii_digit() && c != '.' && c != '-') {
        let cleaned = raw.trim_matches('.');
        if cleaned.is_empty() || cleaned == "-" {
            continue;
        }
        if let Ok(n) = cleaned.parse::<f64>() {
            if n.is_finite() {
                s.numbers.push(n);
            }
        }
    }

    s
}
