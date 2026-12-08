use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::models::{DailyGamePick, GameEntry};

static CATALOG_JSON: &str = include_str!("../data/famous_800_games.json");
static CATALOG_CELL: OnceLock<Vec<FamousGame>> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FamousGame {
    pub id: String,
    pub title: String,
    pub genre: String,
    pub recommended_profile: String,
    pub aliases: Vec<String>,
    pub accent_hex: String,
}

pub fn famous_800_games() -> &'static [FamousGame] {
    CATALOG_CELL.get_or_init(|| {
        serde_json::from_str::<Vec<FamousGame>>(CATALOG_JSON)
            .expect("embedded famous_800_games.json must be valid JSON")
    })
}

pub fn normalize_title(input: &str) -> String {
    let lower = input.to_ascii_lowercase();
    let stripped_tokens: Vec<&str> = lower
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|tok| {
            !tok.is_empty()
                && !matches!(
                    *tok,
                    "the"
                        | "goty"
                        | "edition"
                        | "definitive"
                        | "remastered"
                        | "remake"
                        | "deluxe"
                        | "complete"
                        | "ultimate"
                        | "win64"
                        | "shipping"
                        | "pc"
                )
        })
        .collect();
    stripped_tokens.join(" ")
}

fn compact_alnum(input: &str) -> String {
    input
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

fn levenshtein_similarity(a: &str, b: &str) -> f32 {
    if a.is_empty() && b.is_empty() {
        return 1.0;
    }
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    let a_bytes = a.as_bytes();
    let b_bytes = b.as_bytes();
    let mut prev: Vec<usize> = (0..=b_bytes.len()).collect();
    let mut curr = vec![0usize; b_bytes.len() + 1];

    for (i, &ca) in a_bytes.iter().enumerate() {
        curr[0] = i + 1;
        for (j, &cb) in b_bytes.iter().enumerate() {
            let cost = usize::from(ca != cb);
            curr[j + 1] = (prev[j + 1] + 1).min(curr[j] + 1).min(prev[j] + cost);
        }
        std::mem::swap(&mut prev, &mut curr);
    }

    let max_len = a_bytes.len().max(b_bytes.len()) as f32;
    1.0 - (prev[b_bytes.len()] as f32 / max_len)
}

fn token_jaccard(a: &str, b: &str) -> f32 {
    let ta: Vec<&str> = a.split_whitespace().collect();
    let tb: Vec<&str> = b.split_whitespace().collect();
    if ta.is_empty() || tb.is_empty() {
        return 0.0;
    }
    let matches = ta.iter().filter(|t| tb.contains(t)).count();
    let union = ta.len() + tb.len() - matches;
    if union == 0 {
        0.0
    } else {
        matches as f32 / union as f32
    }
}

pub fn fuzzy_match_game(candidate: &str) -> Option<(FamousGame, f32)> {
    let query_norm = normalize_title(candidate);
    let query_compact = compact_alnum(candidate);
    if query_compact.len() < 2 {
        return None;
    }

    let mut best: Option<(FamousGame, f32)> = None;

    for game in famous_800_games() {
        let target_norm = normalize_title(&game.title);
        let target_compact = compact_alnum(&game.title);

        let mut score = if query_norm == target_norm || query_compact == target_compact {
            1.0
        } else if game.aliases.iter().any(|al| compact_alnum(al) == query_compact) {
            0.97
        } else if query_compact.len() >= 4
            && (target_compact.contains(&query_compact) || query_compact.contains(&target_compact))
        {
            let ratio = query_compact.len().min(target_compact.len()) as f32
                / query_compact.len().max(target_compact.len()) as f32;
            0.78 + ratio * 0.16
        } else {
            let jac = token_jaccard(&query_norm, &target_norm);
            let lev = levenshtein_similarity(&query_compact, &target_compact);
            jac.max(lev)
        };

        if let Some(tok) = game.aliases.iter().find(|al| query_compact.contains(&compact_alnum(al)) && al.len() >= 4) {
            let bonus = 0.84f32.max(score);
            let _ = tok;
            score = bonus;
        }

        if score >= 0.72 {
            match &best {
                Some((_, best_score)) if *best_score >= score => {}
                _ => best = Some((game.clone(), score)),
            }
        }
    }

    best
}

pub fn today_iso_date() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let days = (secs / 86_400) as i64;
    // Civil date from Unix days (Howard Hinnant algorithm)
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    format!("{year:04}-{m:02}-{d:02}")
}

fn fnv1a64(input: &str) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in input.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

pub fn pick_daily_game(
    library: &[GameEntry],
    date_key: &str,
    roll_offset: u32,
) -> Option<DailyGamePick> {
    let catalog = famous_800_games();
    if library.is_empty() {
        return None;
    }
    let pool: Vec<&GameEntry> = library.iter().collect();

    let idx = (fnv1a64(&format!("{date_key}:{roll_offset}")) as usize) % pool.len();
    let chosen = pool[idx];
    let matched_count = library.iter().filter(|g| g.matched_catalog_id.is_some()).count();

    Some(DailyGamePick {
        date_key: date_key.to_string(),
        game_id: chosen.id.clone(),
        title: chosen.title.clone(),
        genre: chosen.genre.clone(),
        platform: chosen.platform.clone(),
        profile_name: chosen.profile_name.clone(),
        reason: if matched_count > 0 {
            format!("Picked for {date_key} across {matched_count} matched library titles")
        } else {
            format!("Picked for {date_key} from detected games")
        },
        catalog_size: catalog.len(),
        matched_count,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn catalog_contains_exactly_800_unique_famous_games() {
        let games = famous_800_games();
        assert_eq!(games.len(), 800, "catalog must have exactly 800 titles");
        let ids: HashSet<&str> = games.iter().map(|g| g.id.as_str()).collect();
        let titles: HashSet<String> = games.iter().map(|g| compact_alnum(&g.title)).collect();
        assert_eq!(ids.len(), 800, "all IDs must be unique");
        assert_eq!(titles.len(), 800, "all normalized titles must be unique");
    }

    #[test]
    fn fuzzy_matcher_resolves_folders_aliases_and_typos() {
        assert_eq!(
            fuzzy_match_game("EldenRing_Win64_Shipping").map(|(g, _)| g.title),
            Some("ELDEN RING".into())
        );
        assert_eq!(
            fuzzy_match_game("fh5").map(|(g, _)| g.title),
            Some("Forza Horizon 5".into())
        );
        assert_eq!(
            fuzzy_match_game("witcher3_goty").map(|(g, _)| g.title),
            Some("The Witcher 3 Wild Hunt".into())
        );
        assert_eq!(
            fuzzy_match_game("r6siege").map(|(g, _)| g.title),
            Some("Tom Clancy's Rainbow Six Siege".into())
        );
        assert_eq!(
            fuzzy_match_game("Cybrpunk 2077").map(|(g, _)| g.title),
            Some("Cyberpunk 2077".into())
        );
    }

    #[test]
    fn daily_picker_is_deterministic_per_day_and_changes_across_days() {
        let sample: Vec<GameEntry> = ["ELDEN RING", "Cyberpunk 2077", "Forza Horizon 5", "Halo Infinite", "Armored Core VI"]
            .iter()
            .enumerate()
            .map(|(i, t)| {
                let (m, _) = fuzzy_match_game(t).unwrap();
                GameEntry {
                    id: format!("g-{i}"),
                    title: m.title,
                    platform: "Steam".into(),
                    install_dir: "".into(),
                    profile_name: m.recommended_profile,
                    genre: m.genre,
                    accent_hex: m.accent_hex,
                    matched_catalog_id: Some(m.id),
                    launch_uri: String::new(),
                    exe_path: None,
                    cover_data_uri: None,
                    hero_data_uri: None,
                    logo_data_uri: None,
                }
            })
            .collect();

        let d1_a = pick_daily_game(&sample, "2026-12-01", 0).unwrap();
        let d1_b = pick_daily_game(&sample, "2026-12-01", 0).unwrap();
        assert_eq!(d1_a.game_id, d1_b.game_id);

        let mut distinct = HashSet::new();
        for day in 1..=14 {
            let pick = pick_daily_game(&sample, &format!("2026-12-{day:02}"), 0).unwrap();
            distinct.insert(pick.game_id);
        }
        assert!(distinct.len() >= 3, "daily pick should rotate across dates");
    }
}
