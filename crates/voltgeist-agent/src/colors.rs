/// Deterministic natural-language RGB color and lighting effect parser.
/// Handles 58+ color names, blended names ("blue green"), tints ("blueish yellow"),
/// shades ("dark teal", "neon green", "warm white", "pastel pink"), #RRGGBB hex,
/// rgb(r,g,b), and all Voltgeist hardware/host lighting effects.

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedColor {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub name: String,
}

impl ParsedColor {
    pub fn hex(&self) -> String {
        format!("#{:02X}{:02X}{:02X}", self.r, self.g, self.b)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedLightingEffect {
    pub rgb_mode: String,
    pub rgb_effect: String,
    pub color_hex: Option<String>,
    pub brightness: u8,
    pub summary: String,
}

fn named_color(word: &str) -> Option<(u8, u8, u8)> {
    match word {
        "red" => Some((255, 0, 0)),
        "crimson" => Some((220, 20, 60)),
        "scarlet" => Some((255, 36, 0)),
        "maroon" => Some((128, 0, 0)),
        "burgundy" => Some((128, 0, 32)),
        "ruby" => Some((224, 17, 95)),
        "cherry" => Some((222, 49, 99)),
        "orange" => Some((255, 120, 0)),
        "amber" => Some((255, 191, 0)),
        "tangerine" => Some((255, 140, 30)),
        "coral" => Some((255, 127, 80)),
        "salmon" => Some((250, 128, 114)),
        "peach" => Some((255, 190, 150)),
        "apricot" => Some((251, 206, 177)),
        "yellow" => Some((255, 230, 0)),
        "gold" | "golden" => Some((255, 200, 0)),
        "lemon" => Some((255, 247, 0)),
        "mustard" => Some((225, 173, 1)),
        "cream" => Some((255, 253, 208)),
        "beige" => Some((245, 225, 190)),
        "green" => Some((0, 255, 0)),
        "lime" => Some((170, 255, 0)),
        "mint" => Some((152, 255, 152)),
        "emerald" => Some((0, 200, 110)),
        "forest" => Some((34, 139, 34)),
        "olive" => Some((128, 128, 0)),
        "jade" => Some((0, 168, 107)),
        "sage" => Some((178, 198, 150)),
        "teal" => Some((0, 160, 160)),
        "turquoise" => Some((64, 224, 208)),
        "cyan" | "aqua" => Some((0, 255, 255)),
        "aquamarine" => Some((127, 255, 212)),
        "blue" => Some((0, 80, 255)),
        "navy" => Some((0, 0, 128)),
        "sky" => Some((110, 190, 255)),
        "azure" => Some((0, 127, 255)),
        "cobalt" => Some((0, 71, 171)),
        "royal" => Some((65, 105, 225)),
        "sapphire" => Some((15, 82, 186)),
        "ice" => Some((190, 235, 255)),
        "indigo" => Some((75, 0, 130)),
        "purple" => Some((150, 0, 255)),
        "violet" => Some((143, 0, 255)),
        "lavender" => Some((200, 170, 255)),
        "lilac" => Some((200, 162, 200)),
        "plum" => Some((142, 69, 133)),
        "magenta" => Some((255, 0, 255)),
        "fuchsia" => Some((255, 0, 200)),
        "pink" => Some((255, 105, 180)),
        "rose" => Some((255, 0, 127)),
        "blush" => Some((255, 170, 190)),
        "hot_pink" => Some((255, 20, 147)),
        "brown" => Some((139, 69, 19)),
        "chocolate" => Some((123, 63, 0)),
        "tan" => Some((210, 180, 140)),
        "copper" => Some((184, 115, 51)),
        "bronze" => Some((205, 127, 50)),
        "white" => Some((255, 255, 255)),
        "silver" => Some((192, 192, 192)),
        "grey" | "gray" => Some((128, 128, 128)),
        "black" => Some((0, 0, 0)),
        _ => None,
    }
}

fn tint_target(word: &str) -> Option<&'static str> {
    match word {
        "reddish" | "redish" => Some("red"),
        "orangish" | "orangey" | "orangy" => Some("orange"),
        "yellowish" | "yellowy" => Some("yellow"),
        "greenish" | "greeny" => Some("green"),
        "blueish" | "bluish" | "bluey" => Some("blue"),
        "purplish" | "purpleish" | "purply" => Some("purple"),
        "pinkish" | "pinky" => Some("pink"),
        "brownish" => Some("brown"),
        "whitish" => Some("white"),
        "greyish" | "grayish" => Some("grey"),
        "tealish" => Some("teal"),
        "cyanish" => Some("cyan"),
        "violetish" => Some("violet"),
        "goldish" => Some("gold"),
        _ => None,
    }
}

fn is_color_filler(word: &str) -> bool {
    matches!(
        word,
        "the"
            | "a"
            | "an"
            | "my"
            | "colour"
            | "color"
            | "colours"
            | "colors"
            | "shade"
            | "of"
            | "kind"
            | "sort"
            | "like"
            | "please"
            | "pls"
            | "some"
            | "to"
            | "into"
            | "and"
            | "with"
            | "bit"
            | "little"
            | "slightly"
            | "tone"
            | "hue"
            | "ish"
            | "now"
            | "solid"
            | "static"
    )
}

fn mix_rgb(a: (f64, f64, f64), b: (f64, f64, f64), t: f64) -> (f64, f64, f64) {
    (
        a.0 + (b.0 - a.0) * t,
        a.1 + (b.1 - a.1) * t,
        a.2 + (b.2 - a.2) * t,
    )
}

fn stretch(v: f64, min: f64, amount: f64) -> f64 {
    (v - min * amount.min(1.0)).max(0.0)
}

fn clamp_u8(v: f64) -> u8 {
    v.round().clamp(0.0, 255.0) as u8
}

fn find_hex_color(raw: &str) -> Option<ParsedColor> {
    let bytes = raw.as_bytes();
    for i in 0..bytes.len() {
        if bytes[i] == b'#' && i + 7 <= bytes.len() {
            let slice = &raw[i + 1..i + 7];
            if slice.bytes().all(|b| b.is_ascii_hexdigit()) {
                let next_ok = i + 7 == bytes.len() || !bytes[i + 7].is_ascii_alphanumeric();
                if next_ok {
                    if let Ok(v) = u32::from_str_radix(slice, 16) {
                        let r = ((v >> 16) & 0xFF) as u8;
                        let g = ((v >> 8) & 0xFF) as u8;
                        let b = (v & 0xFF) as u8;
                        return Some(ParsedColor {
                            r,
                            g,
                            b,
                            name: format!("#{}", slice.to_ascii_uppercase()),
                        });
                    }
                }
            }
        }
    }
    None
}

fn find_rgb_tuple(raw: &str) -> Option<ParsedColor> {
    let idx = raw.find("rgb(")?;
    let rest = &raw[idx + 4..];
    let end = rest.find(')')?;
    let parts: Vec<u16> = rest[..end]
        .split(',')
        .filter_map(|p| p.trim().parse::<u16>().ok())
        .collect();
    if parts.len() == 3 && parts.iter().all(|&v| v <= 255) {
        let (r, g, b) = (parts[0] as u8, parts[1] as u8, parts[2] as u8);
        return Some(ParsedColor {
            r,
            g,
            b,
            name: format!("rgb({r}, {g}, {b})"),
        });
    }
    None
}

pub fn parse_color_phrase(text: &str) -> Option<ParsedColor> {
    let raw = text
        .trim()
        .to_ascii_lowercase()
        .replace('\u{2019}', "'");
    let raw = raw.trim_matches(|c: char| matches!(c, '"' | '\'' | '.' | '!' | '?'));
    if raw.is_empty() {
        return None;
    }
    if let Some(hex) = find_hex_color(raw) {
        return Some(hex);
    }
    if let Some(rgb) = find_rgb_tuple(raw) {
        return Some(rgb);
    }

    let cleaned = raw
        .replace("hot pink", "hot_pink")
        .replace("light blue", "sky");

    let words: Vec<String> = cleaned
        .split(|c: char| !c.is_ascii_alphabetic() && c != '_')
        .filter(|w| !w.is_empty())
        .map(|w| w.to_string())
        .collect();

    let mut main: Vec<(f64, f64, f64)> = Vec::new();
    let mut tints: Vec<(f64, f64, f64)> = Vec::new();
    let mut said: Vec<String> = Vec::new();
    let mut light = 0.0f64;
    let mut dark = 0.0f64;
    let mut desat = 0.0f64;
    let mut vivid = 0.0f64;
    let mut warm = 0.0f64;
    let mut cool = 0.0f64;
    let mut very = 1.0f64;

    for w in &words {
        if is_color_filler(w) {
            continue;
        }
        match w.as_str() {
            "very" | "really" | "super" | "extra" => {
                very = 1.6;
                said.push(w.clone());
                continue;
            }
            "light" | "lighter" | "pale" | "pastel" | "baby" | "soft" => {
                let delta = match w.as_str() {
                    "pastel" | "baby" => 0.5,
                    "soft" => 0.25,
                    _ => 0.4,
                };
                light += delta * very;
                if w == "soft" {
                    desat += 0.2;
                }
                very = 1.0;
                said.push(w.clone());
                continue;
            }
            "dark" | "darker" | "deep" | "dim" | "night" => {
                dark += (if w == "deep" { 0.3 } else { 0.45 }) * very;
                very = 1.0;
                said.push(w.clone());
                continue;
            }
            "bright" | "vivid" | "neon" | "electric" | "intense" | "strong" | "rich" => {
                vivid += 0.5 * very;
                very = 1.0;
                said.push(w.clone());
                continue;
            }
            "muted" | "dull" | "dusty" | "washed" => {
                desat += 0.45 * very;
                very = 1.0;
                said.push(w.clone());
                continue;
            }
            "warm" | "warmer" => {
                warm += 0.18 * very;
                very = 1.0;
                said.push(w.clone());
                continue;
            }
            "cool" | "cold" | "cooler" => {
                cool += 0.18 * very;
                very = 1.0;
                said.push(w.clone());
                continue;
            }
            _ => {}
        }

        if let Some(target) = tint_target(w) {
            if let Some((r, g, b)) = named_color(target) {
                tints.push((r as f64, g as f64, b as f64));
                said.push(w.clone());
                continue;
            }
        }
        if let Some((r, g, b)) = named_color(w) {
            main.push((r as f64, g as f64, b as f64));
            said.push(if w == "hot_pink" {
                "hot pink".to_string()
            } else {
                w.clone()
            });
            continue;
        }
        if let Some(stem) = w.strip_suffix("ish") {
            if let Some((r, g, b)) = named_color(stem) {
                tints.push((r as f64, g as f64, b as f64));
                said.push(w.clone());
                continue;
            }
        }
        return None;
    }

    if main.is_empty() && tints.is_empty() {
        return None;
    }
    if main.is_empty() {
        main.append(&mut tints);
    }

    let count = main.len() as f64;
    let mut rgb = (
        main.iter().map(|c| c.0).sum::<f64>() / count,
        main.iter().map(|c| c.1).sum::<f64>() / count,
        main.iter().map(|c| c.2).sum::<f64>() / count,
    );
    for t in tints {
        rgb = mix_rgb(rgb, t, 0.35);
    }
    if warm > 0.0 {
        rgb = mix_rgb(rgb, (255.0, 140.0, 0.0), warm);
    }
    if cool > 0.0 {
        rgb = mix_rgb(rgb, (0.0, 120.0, 255.0), cool);
    }
    if desat > 0.0 {
        let grey = (rgb.0 + rgb.1 + rgb.2) / 3.0;
        rgb = mix_rgb(rgb, (grey, grey, grey), desat.min(0.8));
    }
    if vivid > 0.0 {
        let max_v = rgb.0.max(rgb.1).max(rgb.2);
        let mut min_v = rgb.0.min(rgb.1).min(rgb.2);
        if max_v > 0.0 {
            let k = 255.0 / max_v;
            rgb = (rgb.0 * k, rgb.1 * k, rgb.2 * k);
            min_v *= k;
        }
        rgb = (
            stretch(rgb.0, min_v, vivid),
            stretch(rgb.1, min_v, vivid),
            stretch(rgb.2, min_v, vivid),
        );
    }
    if light > 0.0 {
        rgb = mix_rgb(rgb, (255.0, 255.0, 255.0), light.min(0.8));
    }
    if dark > 0.0 {
        let k = 1.0 - dark.min(0.8);
        rgb = (rgb.0 * k, rgb.1 * k, rgb.2 * k);
    }

    Some(ParsedColor {
        r: clamp_u8(rgb.0),
        g: clamp_u8(rgb.1),
        b: clamp_u8(rgb.2),
        name: said.join(" "),
    })
}

fn contains_word(haystack: &str, word: &str) -> bool {
    haystack
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '#')
        .any(|w| w == word)
}

fn has_light_keyword(lower: &str) -> bool {
    [
        "rgb",
        "led",
        "leds",
        "light",
        "lights",
        "lighting",
        "glow",
        "backlight",
        "backlights",
        "strip",
        "strips",
        "ring",
        "rings",
        "colour",
        "color",
    ]
    .iter()
    .any(|w| contains_word(lower, w))
}

fn strip_non_color_lighting_words(lower: &str) -> String {
    lower
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '#')
        .filter(|w| !w.is_empty())
        .filter(|w| {
            !matches!(
                *w,
                "please"
                    | "pls"
                    | "can"
                    | "could"
                    | "would"
                    | "you"
                    | "i"
                    | "want"
                    | "to"
                    | "change"
                    | "set"
                    | "make"
                    | "turn"
                    | "switch"
                    | "put"
                    | "paint"
                    | "show"
                    | "preview"
                    | "try"
                    | "me"
                    | "my"
                    | "the"
                    | "this"
                    | "it"
                    | "rgb"
                    | "led"
                    | "leds"
                    | "light"
                    | "lights"
                    | "lighting"
                    | "glow"
                    | "backlight"
                    | "backlights"
                    | "strip"
                    | "strips"
                    | "controller"
                    | "pad"
                    | "gamepad"
                    | "x20"
                    | "pro"
                    | "colour"
                    | "color"
                    | "into"
                    | "as"
                    | "in"
                    | "be"
                    | "now"
                    | "on"
                    | "for"
                    | "effect"
                    | "mode"
                    | "rainbow"
                    | "breathe"
                    | "breathing"
                    | "cycle"
                    | "cycling"
                    | "fade"
                    | "moonlight"
                    | "pulse"
                    | "ultra"
                    | "hue"
                    | "sweep"
                    | "wave"
                    | "strobe"
                    | "police"
                    | "dual"
                    | "flash"
                    | "lava"
                    | "fire"
                    | "ember"
                    | "shimmer"
                    | "trigger"
                    | "triggers"
                    | "stick"
                    | "sticks"
                    | "heat"
                    | "button"
                    | "action"
                    | "idle"
                    | "nightlight"
                    | "sleep"
                    | "ambient"
                    | "ambilight"
                    | "screen"
                    | "sync"
                    | "audio"
                    | "music"
                    | "sound"
                    | "reactive"
                    | "beat"
                    | "bass"
                    | "drop"
                    | "shift"
                    | "aurora"
                    | "battery"
                    | "indicator"
                    | "jump"
                    | "palette"
                    | "multi"
                    | "off"
            )
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// Parses natural lighting effect requests such as "rainbow lights",
/// "moonlight pulse blue", "ambient screen sync", "audio reactive rgb",
/// "turn off my lights", "fire ember shimmer", etc.
pub fn parse_lighting_effect_request(sentence: &str) -> Option<ParsedLightingEffect> {
    let lower = sentence.trim().to_ascii_lowercase();
    if lower.is_empty() {
        return None;
    }

    // Never hijack "Rainbow Six Siege" as an RGB rainbow effect.
    let mentions_r6 = lower.contains("rainbow six")
        || lower.contains("rainbow 6")
        || contains_word(&lower, "r6");

    let has_lighting_context = has_light_keyword(&lower)
        || lower.contains("moonlight")
        || lower.contains("ambilight")
        || lower.contains("ambient")
        || lower.contains("screen sync")
        || lower.contains("hue sweep")
        || lower.contains("strobe")
        || lower.contains("ember")
        || lower.contains("lava")
        || lower.contains("nightlight")
        || lower.contains("trigger glow")
        || lower.contains("stick heat")
        || lower.contains("button flash")
        || lower.contains("audio reactive")
        || lower.contains("music sync")
        || (contains_word(&lower, "rainbow") && !mentions_r6)
        || contains_word(&lower, "breathe")
        || contains_word(&lower, "breathing");

    if !has_lighting_context {
        return None;
    }

    let residual = strip_non_color_lighting_words(&lower);
    let optional_color = if residual.is_empty() {
        None
    } else {
        parse_color_phrase(&residual)
    };
    let opt_hex = optional_color.as_ref().map(|c| c.hex());

    // Turn off lights (only treat "dark" as off when no color like "dark teal" is present)
    if has_light_keyword(&lower)
        && (contains_word(&lower, "off")
            || contains_word(&lower, "disable")
            || contains_word(&lower, "kill")
            || lower.contains("no lights")
            || lower.contains("no rgb")
            || (contains_word(&lower, "dark") && optional_color.is_none()))
    {
        return Some(ParsedLightingEffect {
            rgb_mode: "Off".into(),
            rgb_effect: "none".into(),
            color_hex: None,
            brightness: 0,
            summary: "RGB Lights Off".into(),
        });
    }

    if lower.contains("ambient") || lower.contains("ambilight") || lower.contains("screen sync") {
        return Some(ParsedLightingEffect {
            rgb_mode: "Solid".into(),
            rgb_effect: "screen_ambient".into(),
            color_hex: opt_hex.or_else(|| Some("#1E88E5".into())),
            brightness: 88,
            summary: "Ambient Screen Sync".into(),
        });
    }

    if lower.contains("audio reactive")
        || lower.contains("music sync")
        || lower.contains("music reactive")
        || lower.contains("sound reactive")
        || lower.contains("bass fire")
        || lower.contains("beat shift")
        || lower.contains("drop strobe")
    {
        return Some(ParsedLightingEffect {
            rgb_mode: "Solid".into(),
            rgb_effect: "audio_reactive".into(),
            color_hex: opt_hex.or_else(|| Some("#3D8BFF".into())),
            brightness: 100,
            summary: "Audio Reactive RGB".into(),
        });
    }

    if lower.contains("moonlight") || lower.contains("ultra dim") || (has_light_keyword(&lower) && contains_word(&lower, "pulse")) {
        let hex = opt_hex.unwrap_or_else(|| "#6EC8FF".into());
        return Some(ParsedLightingEffect {
            rgb_mode: "Solid".into(),
            rgb_effect: "moonlight_pulse".into(),
            color_hex: Some(hex.clone()),
            brightness: 35,
            summary: format!("Moonlight Pulse ({hex})"),
        });
    }

    if contains_word(&lower, "breathe") || contains_word(&lower, "breathing") {
        let hex = opt_hex.unwrap_or_else(|| "#00C8FF".into());
        return Some(ParsedLightingEffect {
            rgb_mode: "Breathe".into(),
            rgb_effect: "none".into(),
            color_hex: Some(hex.clone()),
            brightness: 72,
            summary: format!("Hardware Breathe ({hex})"),
        });
    }

    if lower.contains("hue sweep")
        || lower.contains("hue wave")
        || lower.contains("rainbow wave")
        || lower.contains("smooth rainbow")
        || lower.contains("color wave")
        || lower.contains("colour wave")
    {
        return Some(ParsedLightingEffect {
            rgb_mode: "Rainbow".into(),
            rgb_effect: "rainbow_wave".into(),
            color_hex: None,
            brightness: 80,
            summary: "Smooth Rainbow Wave".into(),
        });
    }

    if contains_word(&lower, "rainbow") && !mentions_r6 {
        return Some(ParsedLightingEffect {
            rgb_mode: "Rainbow".into(),
            rgb_effect: "none".into(),
            color_hex: None,
            brightness: 78,
            summary: "Hardware Rainbow".into(),
        });
    }

    if lower.contains("strobe") || lower.contains("police") || lower.contains("dual flash") {
        let hex = opt_hex.unwrap_or_else(|| "#FF0040".into());
        return Some(ParsedLightingEffect {
            rgb_mode: "Solid".into(),
            rgb_effect: "dual_strobe".into(),
            color_hex: Some(hex),
            brightness: 100,
            summary: "Dual Strobe Flash".into(),
        });
    }

    if lower.contains("lava")
        || lower.contains("ember")
        || lower.contains("shimmer")
        || (has_light_keyword(&lower) && contains_word(&lower, "fire"))
    {
        let hex = opt_hex.unwrap_or_else(|| "#FF4D00".into());
        return Some(ParsedLightingEffect {
            rgb_mode: "Solid".into(),
            rgb_effect: "ember_shimmer".into(),
            color_hex: Some(hex),
            brightness: 90,
            summary: "Fire / Ember Shimmer".into(),
        });
    }

    if lower.contains("trigger glow") {
        let hex = opt_hex.unwrap_or_else(|| "#FF2E00".into());
        return Some(ParsedLightingEffect {
            rgb_mode: "Solid".into(),
            rgb_effect: "trigger_glow".into(),
            color_hex: Some(hex),
            brightness: 95,
            summary: "Trigger Pressure Glow".into(),
        });
    }

    if lower.contains("stick heat") {
        let hex = opt_hex.unwrap_or_else(|| "#00E0FF".into());
        return Some(ParsedLightingEffect {
            rgb_mode: "Solid".into(),
            rgb_effect: "stick_heat".into(),
            color_hex: Some(hex),
            brightness: 95,
            summary: "Stick Deflection Heat".into(),
        });
    }

    if lower.contains("button flash") {
        let hex = opt_hex.unwrap_or_else(|| "#00F5D4".into());
        return Some(ParsedLightingEffect {
            rgb_mode: "Solid".into(),
            rgb_effect: "button_flash".into(),
            color_hex: Some(hex),
            brightness: 95,
            summary: "Button Action Flash".into(),
        });
    }

    if lower.contains("nightlight") || lower.contains("idle dim") || lower.contains("sleep dim") {
        let hex = opt_hex.unwrap_or_else(|| "#4CC9F0".into());
        return Some(ParsedLightingEffect {
            rgb_mode: "Solid".into(),
            rgb_effect: "idle_sleep_dim".into(),
            color_hex: Some(hex),
            brightness: 62,
            summary: "Idle Auto-Dim Nightlight".into(),
        });
    }

    if has_light_keyword(&lower) && contains_word(&lower, "battery") {
        return Some(ParsedLightingEffect {
            rgb_mode: "Battery".into(),
            rgb_effect: "none".into(),
            color_hex: Some("#1EB980".into()),
            brightness: 78,
            summary: "Battery Level RGB Indicator".into(),
        });
    }

    if lower.contains("color jump") || lower.contains("colour jump") || lower.contains("palette jump") {
        return Some(ParsedLightingEffect {
            rgb_mode: "Cycle".into(),
            rgb_effect: "color_jump".into(),
            color_hex: opt_hex.or_else(|| Some("#00FFFF".into())),
            brightness: 85,
            summary: "Multi-Color Jump".into(),
        });
    }

    if lower.contains("color fade") || lower.contains("colour fade") || (has_light_keyword(&lower) && contains_word(&lower, "fade")) {
        return Some(ParsedLightingEffect {
            rgb_mode: "Cycle".into(),
            rgb_effect: "color_fade".into(),
            color_hex: opt_hex.or_else(|| Some("#3A6CFF".into())),
            brightness: 85,
            summary: "Multi-Color Fade".into(),
        });
    }

    if has_light_keyword(&lower) && (contains_word(&lower, "cycle") || contains_word(&lower, "cycling")) {
        return Some(ParsedLightingEffect {
            rgb_mode: "Cycle".into(),
            rgb_effect: "none".into(),
            color_hex: opt_hex,
            brightness: 78,
            summary: "Hardware Color Cycle".into(),
        });
    }

    None
}

/// Parses solid color lighting requests like "make my lights dark teal",
/// "change rgb to #FF8800", "set controller lights neon purple", "blueish yellow rgb".
pub fn parse_lighting_color_request(sentence: &str) -> Option<ParsedColor> {
    let lower = sentence.trim().to_ascii_lowercase();
    if lower.is_empty() {
        return None;
    }

    // Do not treat explanatory questions ("what color...") as a lighting change.
    if lower.starts_with("what ") || lower.starts_with("why ") || lower.starts_with("how ") {
        return None;
    }

    // Explicit #hex anywhere in sentence with or without lighting noun
    if let Some(hex) = find_hex_color(&lower) {
        return Some(hex);
    }
    if let Some(rgb) = find_rgb_tuple(&lower) {
        return Some(rgb);
    }

    let mentions_pad_color = (contains_word(&lower, "controller")
        || contains_word(&lower, "pad")
        || contains_word(&lower, "gamepad")
        || contains_word(&lower, "x20"))
        && (contains_word(&lower, "make")
            || contains_word(&lower, "change")
            || contains_word(&lower, "turn")
            || contains_word(&lower, "set")
            || contains_word(&lower, "paint"));

    if !has_light_keyword(&lower) && !mentions_pad_color {
        return None;
    }

    let candidate = strip_non_color_lighting_words(&lower);
    if candidate.is_empty() {
        return None;
    }
    parse_color_phrase(&candidate)
}
