//! Update-aware official artwork & auto-upgrading icon engine for Voltgeist.
//!
//! Strictly uses clean official studio key art only (zero fanmade scrapers, zero in-game shop/news
//! screenshots, zero UI-menu screenshots):
//! 1. Official live-service version key art (HoYoPlay clean backgrounds, Valorant clean map splashes,
//!    League of Legends official patch splashes).
//! 2. Official Steam Storefront clean key art (`library_hero_2x`, `background_raw`, `library_600x900_2x`,
//!    `logo_2x`) resolved for Steam, standalone, and repack/cracked installs via local `steam_appid.txt`
//!    / `.ini` / catalog lookup, automatically cache-busted whenever the game updates (`.acf` `buildid`,
//!    `.exe` size/mtime, or official publisher asset hash change).
//! 3. Automatic 500 MB LRU local disk cache (`%LOCALAPPDATA%\Voltgeist\wallpaper-cache\`).

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::updater::sha256_hex;

/// Maximum number of curated wallpapers retained per game across all databases.
pub const MAX_WALLPAPERS_PER_GAME: usize = 24;
/// Default local disk cache budget: 500 MiB.
pub const DEFAULT_ARTWORK_CACHE_BUDGET_BYTES: u64 = 500 * 1024 * 1024;
/// Default background refresh TTL: 24 hours (immediately bypassed if local build/exe changes).
pub const ARTWORK_REFRESH_TTL_SECS: u64 = 24 * 60 * 60;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WallpaperSourceKind {
    OfficialUpdate,
    OfficialLive,
    OfficialStore,
    Bundled4k,
    Fanmade4k,
    LaunchBox,
    SteamGridDb,
    TheGamesDb,
    Igdb,
    EmuMovies,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GameWallpaperItem {
    pub url: String,
    pub thumb_url: String,
    pub source_kind: WallpaperSourceKind,
    pub width: u32,
    pub height: u32,
    pub label: String,
    pub added_epoch: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct GameArtPool {
    pub cache_key: String,
    pub appid: Option<String>,
    pub catalog_id: Option<String>,
    pub icon_url: Option<String>,
    pub header_url: Option<String>,
    pub logo_url: Option<String>,
    pub wallpapers: Vec<GameWallpaperItem>,
    pub update_fingerprint: String,
    pub update_title: Option<String>,
    pub checked_at_epoch: u64,
    pub has_fresh_update: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArtworkCacheStats {
    pub file_count: usize,
    pub total_bytes: u64,
    pub budget_bytes: u64,
    pub cache_dir: String,
}

fn now_epoch_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn app_data_root() -> PathBuf {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let dir = PathBuf::from(local_app_data).join("Voltgeist");
        let _ = fs::create_dir_all(&dir);
        return dir;
    }
    if let Ok(xdg) = std::env::var("XDG_CACHE_HOME") {
        let dir = PathBuf::from(xdg).join("voltgeist");
        let _ = fs::create_dir_all(&dir);
        return dir;
    }
    if let Ok(home) = std::env::var("HOME") {
        let dir = PathBuf::from(home).join(".cache").join("voltgeist");
        let _ = fs::create_dir_all(&dir);
        return dir;
    }
    let dir = std::env::temp_dir().join("Voltgeist");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn wallpaper_cache_dir() -> PathBuf {
    let dir = app_data_root().join("wallpaper-cache");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn pool_cache_path() -> PathBuf {
    app_data_root().join("game-art-pools-official-v5.json")
}

/// Checks local Steam `appcache/librarycache/<appid>/<40-hex-hash>/<stem>.*` folders so modern
/// hashed Steam CDN assets (e.g. `<hash>/library_hero_2x.jpg`, `<hash>/logo_2x.png`) resolve to
/// their exact HTTP 200 CDN path instead of hitting 404 on legacy unhashed paths.
fn find_steam_local_asset_hash(appid: &str, install_dir: Option<&str>, stems: &[&str]) -> Option<String> {
    let mut roots: Vec<PathBuf> = Vec::new();
    if let Some(dir) = install_dir.filter(|s| !s.trim().is_empty()) {
        if let Some(steam_root) = Path::new(dir).parent().and_then(|c| c.parent()).and_then(|s| s.parent()) {
            roots.push(steam_root.join("appcache").join("librarycache").join(appid));
        }
    }
    for default_steam in [
        r"C:\Program Files (x86)\Steam",
        r"C:\Program Files\Steam",
        r"D:\Steam",
        r"E:\Steam",
    ] {
        roots.push(PathBuf::from(default_steam).join("appcache").join("librarycache").join(appid));
    }

    for app_dir in roots {
        let Ok(entries) = fs::read_dir(&app_dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if name.len() != 40 || !name.chars().all(|c| c.is_ascii_hexdigit()) {
                continue;
            }
            for stem in stems {
                for ext in ["jpg", "png", "webp"] {
                    if path.join(format!("{stem}.{ext}")).is_file() {
                        return Some(name.to_string());
                    }
                }
            }
        }
    }
    None
}

fn url_encode_query(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else if b == b' ' {
            out.push_str("%20");
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

fn curl_bytes(url: &str, max_time_secs: u32) -> Option<Vec<u8>> {
    let mut cmd = Command::new("curl");
    cmd.args([
        "--fail",
        "--location",
        "--silent",
        "--max-time",
        &max_time_secs.to_string(),
        "-H",
        "User-Agent: Voltgeist/0.028",
        url,
    ]);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let out = cmd.output().ok()?;
    if !out.status.success() || out.stdout.is_empty() {
        return None;
    }
    Some(out.stdout)
}

fn curl_json(url: &str, max_time_secs: u32) -> Option<serde_json::Value> {
    let bytes = curl_bytes(url, max_time_secs)?;
    serde_json::from_slice(&bytes).ok()
}

/// Inspects a standalone / cracked / repack game directory for local Steam AppID markers
/// (`steam_appid.txt`, `steam_settings/steam_appid.txt`, `steam_emu.ini`, `tenoke.ini`, `rune.ini`, `flt.ini`)
/// strictly to identify the exact official game for artwork & update lookups.
pub fn detect_local_steam_appid(install_dir: &str) -> Option<String> {
    if install_dir.trim().is_empty() {
        return None;
    }
    let root = Path::new(install_dir);
    if !root.exists() {
        return None;
    }

    let txt_candidates = [
        root.join("steam_appid.txt"),
        root.join("steam_settings").join("steam_appid.txt"),
        root.join("Binaries").join("Win64").join("steam_appid.txt"),
        root.join("Engine")
            .join("Binaries")
            .join("ThirdParty")
            .join("Steamworks")
            .join("steam_appid.txt"),
    ];
    for p in &txt_candidates {
        if let Ok(raw) = fs::read_to_string(p) {
            if let Some(id) = parse_numeric_appid(&raw) {
                return Some(id);
            }
        }
    }

    let ini_names = [
        "steam_emu.ini",
        "rune.ini",
        "codex.ini",
        "tenoke.ini",
        "flt.ini",
        "goldberg_steam_emu.ini",
        "CreamAPI.ini",
        "steam_api.ini",
    ];
    for name in ini_names {
        let p = root.join(name);
        if let Ok(raw) = fs::read_to_string(&p) {
            if let Some(id) = parse_appid_from_ini(&raw) {
                return Some(id);
            }
        }
    }
    None
}

pub fn parse_numeric_appid(raw: &str) -> Option<String> {
    let token: String = raw
        .trim()
        .chars()
        .skip_while(|c| !c.is_ascii_digit())
        .take_while(|c| c.is_ascii_digit())
        .collect();
    if token.len() >= 2 && token.len() <= 9 && token != "480" {
        Some(token)
    } else {
        None
    }
}

pub fn parse_appid_from_ini(raw: &str) -> Option<String> {
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('#') || trimmed.starts_with(';') {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once('=') {
            let key = k.trim().to_ascii_lowercase();
            if key == "appid" || key == "app_id" || key == "steamappid" || key == "id" {
                if let Some(id) = parse_numeric_appid(v) {
                    return Some(id);
                }
            }
        }
    }
    None
}

/// Parses Steam `appmanifest_<appid>.acf` `buildid` and `LastUpdated` fields so local patches
/// immediately trigger icon & wallpaper refreshes.
pub fn parse_acf_build_fingerprint(acf_text: &str) -> Option<String> {
    let mut buildid: Option<String> = None;
    let mut last_updated: Option<String> = None;
    for line in acf_text.lines() {
        let parts: Vec<&str> = line.split('"').collect();
        if parts.len() >= 4 {
            let key = parts[1].trim().to_ascii_lowercase();
            let val = parts[3].trim();
            if key == "buildid" && !val.is_empty() {
                buildid = Some(val.to_string());
            } else if key == "lastupdated" && !val.is_empty() {
                last_updated = Some(val.to_string());
            }
        }
    }
    match (buildid, last_updated) {
        (Some(b), Some(u)) => Some(format!("acf:{b}:{u}")),
        (Some(b), None) => Some(format!("acf:{b}")),
        (None, Some(u)) => Some(format!("acf:u:{u}")),
        (None, None) => None,
    }
}

/// Builds a fast, zero-network local fingerprint for an installed game (Steam `.acf` buildid or
/// standalone `.exe` size + mtime).
pub fn read_local_build_fingerprint(
    appid: Option<&str>,
    install_dir: &str,
    exe_path: Option<&str>,
) -> String {
    if let Some(aid) = appid {
        if !install_dir.trim().is_empty() {
            // Typical Steam layout: .../steamapps/common/<Game> -> parent/parent/appmanifest_<id>.acf
            let p = Path::new(install_dir);
            if let Some(steamapps) = p.parent().and_then(|c| c.parent()) {
                let acf = steamapps.join(format!("appmanifest_{aid}.acf"));
                if let Ok(raw) = fs::read_to_string(&acf) {
                    if let Some(fp) = parse_acf_build_fingerprint(&raw) {
                        return fp;
                    }
                }
            }
        }
    }
    if let Some(exe) = exe_path {
        if let Ok(meta) = fs::metadata(exe) {
            let size = meta.len();
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            return format!("exe:{size}:{mtime}");
        }
    }
    "none".to_string()
}

/// High-hit canonical Steam AppID map for popular catalog titles to avoid search round-trips.
pub fn known_steam_appid_for_catalog(catalog_id: Option<&str>, title: &str) -> Option<&'static str> {
    let key = catalog_id
        .map(|s| s.trim().to_ascii_lowercase())
        .unwrap_or_else(|| title.trim().to_ascii_lowercase().replace(' ', "-"));
    match key.as_str() {
        "counter-strike-2" | "cs2" | "counter-strike-global-offensive" => Some("730"),
        "dota-2" => Some("570"),
        "cyberpunk-2077" => Some("1091500"),
        "elden-ring" => Some("1245620"),
        "elden-ring-nightreign" => Some("2622380"),
        "forza-horizon-5" => Some("1551360"),
        "halo-infinite" => Some("1240440"),
        "armored-core-vi-fires-of-rubicon" | "armored-core-vi" => Some("1888160"),
        "the-witcher-3-wild-hunt" | "the-witcher-3" => Some("292030"),
        "sekiro-shadows-die-twice" | "sekiro" => Some("814380"),
        "black-myth-wukong" => Some("2358720"),
        "rocket-league" => Some("252950"),
        "apex-legends" => Some("1172470"),
        "wallpaper-engine" => Some("431960"),
        "grand-theft-auto-v" | "gta-v" => Some("271590"),
        "red-dead-redemption-2" | "rdr2" => Some("1174180"),
        "baldurs-gate-3" => Some("1086940"),
        "helldivers-2" => Some("553850"),
        "palworld" => Some("1623730"),
        "hollow-knight" => Some("367520"),
        "hollow-knight-silksong" => Some("1030300"),
        "hades" => Some("1145360"),
        "hades-ii" => Some("1145350"),
        "stardew-valley" => Some("413150"),
        "terraria" => Some("105600"),
        "rust" => Some("252490"),
        "pubg-battlegrounds" | "pubg" => Some("578080"),
        "tom-clancys-rainbow-six-siege" | "rainbow-six-siege" => Some("359550"),
        "destiny-2" => Some("1085660"),
        "warframe" => Some("230410"),
        "path-of-exile" => Some("238960"),
        "path-of-exile-2" => Some("2694490"),
        "monster-hunter-world" => Some("582010"),
        "monster-hunter-wilds" => Some("2246340"),
        "god-of-war" => Some("1593500"),
        "god-of-war-ragnarok" => Some("2322010"),
        "ghost-of-tsushima" | "ghost-of-tsushima-directors-cut" => Some("2215430"),
        "marvels-spider-man-remastered" => Some("1817070"),
        "marvels-spider-man-2" => Some("2651280"),
        "the-last-of-us-part-i" => Some("1888930"),
        "horizon-zero-dawn" => Some("1151640"),
        "horizon-forbidden-west" => Some("2420110"),
        "resident-evil-4" => Some("2050650"),
        "resident-evil-village" => Some("1196590"),
        "doom-eternal" => Some("782330"),
        "doom-the-dark-ages" => Some("3017860"),
        "tekken-8" => Some("1778820"),
        "street-fighter-6" => Some("1364780"),
        "call-of-duty" | "call-of-duty-warzone" => Some("1938090"),
        "battlefield-2042" => Some("1517290"),
        "overwatch-2" => Some("2357570"),
        "marvel-rivals" => Some("2767030"),
        "dead-by-daylight" => Some("381210"),
        "dark-souls-iii" => Some("374320"),
        "dark-souls-remastered" | "dark-souls" => Some("570940"),
        "lies-of-p" => Some("1627720"),
        "persona-5-royal" => Some("1687950"),
        "final-fantasy-vii-remake" => Some("1462040"),
        "final-fantasy-vii-rebirth" => Some("2909400"),
        "the-finals" => Some("2073850"),
        "subnautica" => Some("264710"),
        "no-mans-sky" => Some("275850"),
        "beamng-drive" => Some("284160"),
        "assetto-corsa" => Some("244210"),
        "ea-sports-fc-25" => Some("2669320"),
        "nba-2k25" => Some("2878980"),
        "the-spike-cross" => Some("3983810"),
        _ => None,
    }
}

/// Identifies non-Steam live-service publisher slugs that have official seasonal APIs.
fn live_publisher_slug(catalog_id: Option<&str>, title: &str) -> Option<&'static str> {
    let hay = format!(
        "{} {}",
        catalog_id.unwrap_or_default().to_ascii_lowercase(),
        title.to_ascii_lowercase()
    );
    if hay.contains("genshin") {
        Some("genshin-impact")
    } else if hay.contains("honkai") && hay.contains("star rail") || hay.contains("honkai-star-rail") {
        Some("honkai-star-rail")
    } else if hay.contains("zenless") || hay.contains("zzz") {
        Some("zenless-zone-zero")
    } else if hay.contains("honkai impact") || hay.contains("honkai-impact") {
        Some("honkai-impact-3rd")
    } else if hay.contains("fortnite") {
        Some("fortnite")
    } else if hay.contains("valorant") {
        Some("valorant")
    } else if hay.contains("league of legends") || hay.contains("league-of-legends") {
        Some("league-of-legends")
    } else {
        None
    }
}

fn fetch_live_publisher_art(
    slug: &str,
) -> (Option<String>, Vec<GameWallpaperItem>, Option<String>, Option<String>) {
    let icon_url: Option<String> = None;
    let mut items: Vec<GameWallpaperItem> = Vec::new();
    let mut version_sig: Option<String> = None;
    let mut update_title: Option<String> = None;
    let now = now_epoch_secs();

    match slug {
        "genshin-impact" | "honkai-star-rail" | "zenless-zone-zero" | "honkai-impact-3rd" => {
            let biz = match slug {
                "genshin-impact" => "hk4e_global",
                "honkai-star-rail" => "hkrpg_global",
                "zenless-zone-zero" => "nap_global",
                _ => "bh3_global",
            };
            if let Some(json) = curl_json(
                "https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getAllGameBasicInfo?launcher_id=VYTpXlbWo8",
                4,
            ) {
                if let Some(list) = json
                    .get("data")
                    .and_then(|d| d.get("game_info_list"))
                    .and_then(|v| v.as_array())
                {
                    if let Some(game) = list.iter().find(|g| {
                        g.get("game")
                            .and_then(|gg| gg.get("biz"))
                            .and_then(|b| b.as_str())
                            == Some(biz)
                    }) {
                        if let Some(bgs) = game.get("backgrounds").and_then(|v| v.as_array()) {
                            // Use ONLY the clean full-bleed official version background (never text banner icons)
                            if let Some(u) = bgs
                                .first()
                                .and_then(|bg| bg.get("background"))
                                .and_then(|b| b.get("url"))
                                .and_then(|v| v.as_str())
                                .filter(|s| !s.is_empty())
                            {
                                version_sig = Some(format!("hoyo:{biz}:{u}"));
                                update_title = Some("Latest Official Version".into());
                                items.push(GameWallpaperItem {
                                    url: u.to_string(),
                                    thumb_url: u.to_string(),
                                    source_kind: WallpaperSourceKind::OfficialUpdate,
                                    width: 3840,
                                    height: 2160,
                                    label: "Official Version Key Art".into(),
                                    added_epoch: now,
                                });
                            }
                        }
                    }
                }
            }
        }
        "valorant" => {
            // Never use valorant-api.com/v1/maps overhead map layouts as dashboard hero art.
            // Keep Valorant anchored to official character/agent key art (bundled crisp 16:9 key art).
        }
        "league-of-legends" => {
            if let Some(vers) = curl_json("https://ddragon.leagueoflegends.com/api/versions.json", 4) {
                if let Some(latest_patch) = vers.as_array().and_then(|a| a.first()).and_then(|v| v.as_str()) {
                    version_sig = Some(format!("lol:{latest_patch}"));
                    update_title = Some(format!("Patch {latest_patch}"));
                    for cname in ["Ambessa", "Aurora", "Ahri"] {
                        let splash = format!(
                            "https://ddragon.leagueoflegends.com/cdn/img/champion/splash/{cname}_0.jpg"
                        );
                        items.push(GameWallpaperItem {
                            url: splash.clone(),
                            thumb_url: splash,
                            source_kind: WallpaperSourceKind::OfficialUpdate,
                            width: 1920,
                            height: 1080,
                            label: format!("Official Patch {latest_patch} · {cname}"),
                            added_epoch: now,
                        });
                    }
                }
            }
        }
        _ => {}
    }

    (icon_url, items, version_sig, update_title)
}

/// Strictly merges official wallpapers, deduplicating by canonical URL path.
pub fn merge_and_cap_wallpapers(
    official: Vec<GameWallpaperItem>,
    extra: Vec<GameWallpaperItem>,
    limit: usize,
) -> Vec<GameWallpaperItem> {
    let mut out = Vec::with_capacity(limit);
    let mut seen = HashSet::new();
    for item in official.into_iter().chain(extra.into_iter()) {
        if out.len() >= limit {
            break;
        }
        let canon = item
            .url
            .split('?')
            .next()
            .unwrap_or(&item.url)
            .to_ascii_lowercase();
        if canon.is_empty() || !seen.insert(canon) {
            continue;
        }
        out.push(item);
    }
    out
}

/// Resolves up to 10 unique high-res wallpapers (Official priority -> 4K Fanmade second) plus
/// auto-upgrading official icon/logo artwork for any installed or catalog game (including standalone/cracked).
pub fn resolve_game_art_pool(
    appid: Option<&str>,
    title: &str,
    catalog_id: Option<&str>,
    install_dir: Option<&str>,
    exe_path: Option<&str>,
    force_refresh: bool,
) -> GameArtPool {
    let now = now_epoch_secs();
    let clean_title = title.trim();

    // 1. Resolve Steam AppID (explicit -> local steam_appid.txt/ini -> 800-catalog map -> storesearch)
    let mut resolved_appid: Option<String> = appid
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_digit()))
        .map(str::to_string)
        .or_else(|| install_dir.and_then(detect_local_steam_appid))
        .or_else(|| known_steam_appid_for_catalog(catalog_id, clean_title).map(str::to_string));

    let cache_key = resolved_appid
        .as_ref()
        .map(|a| format!("app:{a}"))
        .or_else(|| catalog_id.map(|c| format!("cat:{}", c.to_ascii_lowercase())))
        .unwrap_or_else(|| format!("title:{}", clean_title.to_ascii_lowercase()));

    let local_fp = read_local_build_fingerprint(
        resolved_appid.as_deref(),
        install_dir.unwrap_or_default(),
        exe_path,
    );

    let cache_path = pool_cache_path();
    let mut disk_cache: HashMap<String, GameArtPool> = fs::read_to_string(&cache_path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();

    let prev_entry = disk_cache.get(&cache_key).cloned();
    if !force_refresh {
        if let Some(ref hit) = prev_entry {
            let age_ok = now.saturating_sub(hit.checked_at_epoch) < ARTWORK_REFRESH_TTL_SECS;
            let local_unchanged = hit.update_fingerprint.starts_with(&local_fp);
            if age_ok && local_unchanged && !hit.wallpapers.is_empty() {
                let mut cloned = hit.clone();
                cloned.has_fresh_update = false;
                return cloned;
            }
        }
    }

    let live_slug = live_publisher_slug(catalog_id, clean_title);

    // Search Steam Storefront for standalone/cracked/new titles without a known AppID
    if resolved_appid.is_none() && live_slug.is_none() && !clean_title.is_empty() {
        let search_url = format!(
            "https://store.steampowered.com/api/storesearch/?term={}&l=english&cc=US",
            url_encode_query(clean_title)
        );
        if let Some(json) = curl_json(&search_url, 5) {
            if let Some(items) = json.get("items").and_then(|v| v.as_array()) {
                let best = items
                    .iter()
                    .find(|it| {
                        let name = it.get("name").and_then(|v| v.as_str()).unwrap_or("").to_ascii_lowercase();
                        !name.contains("soundtrack") && !name.contains("demo") && !name.contains("artbook")
                    })
                    .or_else(|| items.first());
                if let Some(id_num) = best.and_then(|it| it.get("id")).and_then(|v| v.as_u64()) {
                    resolved_appid = Some(id_num.to_string());
                }
            }
        }
    }

    let mut official_items: Vec<GameWallpaperItem> = Vec::new();
    let mut icon_url: Option<String> = None;
    let mut header_url: Option<String> = None;
    let mut logo_url: Option<String> = None;
    let mut remote_sig_parts: Vec<String> = Vec::new();
    let mut update_title: Option<String> = None;

    // Tier 1A: Live-service publisher seasonal APIs (HoYoPlay 4 games, Fortnite, Valorant, LoL)
    if let Some(slug) = live_slug {
        let (live_icon, live_walls, live_sig, live_upd) = fetch_live_publisher_art(slug);
        if live_icon.is_some() {
            icon_url = live_icon;
        }
        if let Some(sig) = live_sig {
            remote_sig_parts.push(sig);
        }
        if live_upd.is_some() {
            update_title = live_upd;
        }
        official_items.extend(live_walls);
    }

    // Tier 1B: Steam Official Clean Key Art ONLY (library_hero_2x, background_raw, library_600x900_2x, logo_2x).
    // Never scrapes ISteamNews shop/raffle posts, in-game screenshots, or third-party fanmade galleries.
    if let Some(ref aid) = resolved_appid {
        let details_url = format!("https://store.steampowered.com/api/appdetails?appids={aid}");
        let mut bg_raw_url: Option<String> = None;
        if let Some(json) = curl_json(&details_url, 4) {
            if let Some(data) = json.get(aid).and_then(|v| v.get("data")) {
                let hdr = data
                    .get("header_image")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .map(str::to_string);
                if let Some(ref h) = hdr {
                    remote_sig_parts.push(format!(
                        "hdr:{}",
                        sha256_hex(h.as_bytes()).chars().take(12).collect::<String>()
                    ));
                    header_url = Some(h.clone());
                }
                bg_raw_url = data
                    .get("background_raw")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .map(str::to_string);
                if let Some(ref bg) = bg_raw_url {
                    remote_sig_parts.push(format!(
                        "bg:{}",
                        sha256_hex(bg.as_bytes()).chars().take(12).collect::<String>()
                    ));
                }
            }
        }

        // Compute cache-bust tag from local game build + official store hash so icons & wallpapers
        // automatically upgrade the instant a game pushes an update, without churning when unchanged.
        let version_tag: String = sha256_hex(
            format!("{}|{}", local_fp, remote_sig_parts.join("|")).as_bytes(),
        )
        .chars()
        .take(10)
        .collect();

        let hero_hash = find_steam_local_asset_hash(aid, install_dir, &["library_hero_2x", "library_hero"]);
        let icon_hash = find_steam_local_asset_hash(aid, install_dir, &["library_600x900_2x", "library_capsule"]);
        let logo_hash = find_steam_local_asset_hash(aid, install_dir, &["logo_2x", "logo"]);

        if icon_url.is_none() {
            icon_url = Some(match icon_hash {
                Some(ref h) => format!(
                    "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{aid}/{h}/library_capsule_2x.jpg?v={version_tag}"
                ),
                None => format!(
                    "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{aid}/library_600x900_2x.jpg?v={version_tag}"
                ),
            });
        }

        // Primary official clean textless key art (Steam 2x Library Hero, supporting modern hashed CDN paths)
        let hero_2x = match hero_hash {
            Some(ref h) => format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{aid}/{h}/library_hero_2x.jpg?v={version_tag}"
            ),
            None => format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{aid}/library_hero_2x.jpg?v={version_tag}"
            ),
        };
        official_items.push(GameWallpaperItem {
            url: hero_2x.clone(),
            thumb_url: hero_2x,
            source_kind: WallpaperSourceKind::OfficialStore,
            width: 3840,
            height: 1240,
            label: "Official Library Key Art".into(),
            added_epoch: now,
        });

        // Secondary official store backdrop ONLY when it is clean page_bg_raw (NEVER Steam's dark washed-out
        // storepagebackground which often contains faint gameplay/stat UI screenshots).
        if let Some(bg_raw) = bg_raw_url {
            if !bg_raw.to_ascii_lowercase().contains("storepagebackground") {
                official_items.push(GameWallpaperItem {
                    url: bg_raw.clone(),
                    thumb_url: bg_raw,
                    source_kind: WallpaperSourceKind::OfficialStore,
                    width: 1920,
                    height: 1080,
                    label: "Official Store Backdrop".into(),
                    added_epoch: now,
                });
            }
        }

        logo_url = Some(match logo_hash {
            Some(ref h) => format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{aid}/{h}/logo_2x.png?v={version_tag}"
            ),
            None => format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{aid}/logo_2x.png?v={version_tag}"
            ),
        });
    }

    // Tier 2: Multi-source game metadata & artwork databases
    // (LaunchBox GamesDB local index, SteamGridDB v2, TheGamesDB v1, IGDB v4, EmuMovies)
    let mut extra_db_items: Vec<GameWallpaperItem> = Vec::new();
    let db_cfg = crate::gamedb::load_gamedb_config();
    if db_cfg.enable_launchbox && !clean_title.is_empty() {
        if let Some(lb) = crate::gamedb::lookup_launchbox_local(clean_title) {
            if icon_url.is_none() {
                icon_url = lb.cover_url.or(lb.icon_url);
            }
            if logo_url.is_none() {
                logo_url = lb.logo_url;
            }
            extra_db_items.extend(lb.wallpapers);
        }
    }
    if db_cfg.enable_steamgriddb && !db_cfg.steamgriddb_api_key.trim().is_empty() {
        if let Some(sgdb) = crate::gamedb::query_steamgriddb(
            clean_title,
            resolved_appid.as_deref(),
            &db_cfg.steamgriddb_api_key,
        ) {
            if icon_url.is_none() {
                icon_url = sgdb.cover_url.or(sgdb.icon_url);
            }
            if logo_url.is_none() {
                logo_url = sgdb.logo_url;
            }
            extra_db_items.extend(sgdb.wallpapers);
        }
    }
    if db_cfg.enable_thegamesdb && !db_cfg.thegamesdb_api_key.trim().is_empty() {
        if let Some(tgdb) = crate::gamedb::query_thegamesdb(clean_title, &db_cfg.thegamesdb_api_key) {
            if icon_url.is_none() {
                icon_url = tgdb.cover_url.or(tgdb.icon_url);
            }
            if logo_url.is_none() {
                logo_url = tgdb.logo_url;
            }
            extra_db_items.extend(tgdb.wallpapers);
        }
    }
    if db_cfg.enable_igdb
        && !db_cfg.igdb_client_id.trim().is_empty()
        && !db_cfg.igdb_client_secret.trim().is_empty()
    {
        if let Some(igdb) = crate::gamedb::query_igdb(
            clean_title,
            &db_cfg.igdb_client_id,
            &db_cfg.igdb_client_secret,
        ) {
            if icon_url.is_none() {
                icon_url = igdb.cover_url.or(igdb.icon_url);
            }
            extra_db_items.extend(igdb.wallpapers);
        }
    }
    if db_cfg.enable_emumovies
        && (!db_cfg.emumovies_api_key.trim().is_empty() || !db_cfg.emumovies_sync_dir.trim().is_empty())
    {
        if let Some(emu) = crate::gamedb::query_emumovies(
            clean_title,
            &db_cfg.emumovies_api_key,
            &db_cfg.emumovies_sync_dir,
        ) {
            if icon_url.is_none() {
                icon_url = emu.cover_url.or(emu.icon_url);
            }
            if logo_url.is_none() {
                logo_url = emu.logo_url;
            }
            extra_db_items.extend(emu.wallpapers);
        }
    }

    let wallpapers = merge_and_cap_wallpapers(official_items, extra_db_items, MAX_WALLPAPERS_PER_GAME);

    let update_fingerprint = format!("{}|{}", local_fp, remote_sig_parts.join("|"));
    let has_fresh_update = prev_entry
        .as_ref()
        .map(|prev| !prev.update_fingerprint.is_empty() && prev.update_fingerprint != update_fingerprint)
        .unwrap_or(false);

    let pool = GameArtPool {
        cache_key: cache_key.clone(),
        appid: resolved_appid,
        catalog_id: catalog_id.map(str::to_string),
        icon_url,
        header_url,
        logo_url,
        wallpapers,
        update_fingerprint,
        update_title,
        checked_at_epoch: now,
        has_fresh_update,
    };

    if !pool.wallpapers.is_empty() || pool.icon_url.is_some() {
        disk_cache.insert(cache_key, pool.clone());
        if let Ok(raw) = serde_json::to_string(&disk_cache) {
            let _ = fs::write(&cache_path, raw);
        }
    }

    pool
}

fn detect_image_mime_and_ext(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    if bytes.len() < 12 {
        return None;
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some(("image/jpeg", "jpg"))
    } else if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some(("image/png", "png"))
    } else if &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some(("image/webp", "webp"))
    } else {
        None
    }
}

fn encode_base64_simple(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0];
        let b1 = *chunk.get(1).unwrap_or(&0);
        let b2 = *chunk.get(2).unwrap_or(&0);
        out.push(TABLE[(b0 >> 2) as usize] as char);
        out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[(((b1 & 0x0F) << 2) | (b2 >> 6)) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(b2 & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

/// Evicts oldest unused cached artwork files inside `dir` until total size <= `budget_bytes`.
pub fn evict_lru_cache_to_budget(dir: &Path, budget_bytes: u64, protect_filename: Option<&str>) -> u64 {
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    let mut files: Vec<(PathBuf, u64, u128)> = Vec::new();
    let mut total: u64 = 0;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if let Ok(meta) = entry.metadata() {
            let size = meta.len();
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            total = total.saturating_add(size);
            files.push((path, size, mtime));
        }
    }
    if total <= budget_bytes {
        return total;
    }
    // Sort oldest modified first (LRU)
    files.sort_by_key(|(_, _, mtime)| *mtime);
    for (path, size, _) in files {
        if total <= budget_bytes {
            break;
        }
        if let Some(keep) = protect_filename {
            if path.file_name().and_then(|s| s.to_str()) == Some(keep) {
                continue;
            }
        }
        if fs::remove_file(&path).is_ok() {
            total = total.saturating_sub(size);
        }
    }
    total
}

/// Reads an artwork URL from the 500 MB local LRU disk cache (downloading & caching with magic-byte
/// validation on cache miss) and returns a `data:image/...;base64,...` URI for instant WebView rendering.
pub fn cache_and_read_artwork_data_uri(url: &str) -> Result<String, String> {
    if let Some(local_raw) = url.strip_prefix("file:///") {
        let local_path = if cfg!(target_os = "windows") {
            PathBuf::from(local_raw.replace('/', "\\"))
        } else {
            PathBuf::from(format!("/{local_raw}"))
        };
        let bytes = fs::read(&local_path)
            .map_err(|e| format!("Failed reading local artwork file: {e}"))?;
        if bytes.len() > 14 * 1024 * 1024 {
            return Err("Artwork image exceeded 14 MiB safety cap".into());
        }
        let Some((mime, _)) = detect_image_mime_and_ext(&bytes) else {
            return Err("Local artwork failed magic-byte validation".into());
        };
        return Ok(format!("data:{mime};base64,{}", encode_base64_simple(&bytes)));
    }
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Unsupported artwork URL scheme".into());
    }
    let dir = wallpaper_cache_dir();
    let hash = sha256_hex(url.as_bytes());

    // Check local cache first
    for ext in ["jpg", "webp", "png"] {
        let p = dir.join(format!("{hash}.{ext}"));
        if let Ok(bytes) = fs::read(&p) {
            if let Some((mime, _)) = detect_image_mime_and_ext(&bytes) {
                return Ok(format!("data:{mime};base64,{}", encode_base64_simple(&bytes)));
            }
        }
    }

    // Download & validate magic bytes (max 14 MiB safety cap per single image)
    let bytes = curl_bytes(url, 10).ok_or_else(|| "Failed to download artwork image".to_string())?;
    if bytes.len() > 14 * 1024 * 1024 {
        return Err("Artwork image exceeded 14 MiB safety cap".into());
    }
    let Some((mime, ext)) = detect_image_mime_and_ext(&bytes) else {
        return Err("Downloaded artwork failed magic-byte image validation".into());
    };
    let filename = format!("{hash}.{ext}");
    let out_path = dir.join(&filename);
    let _ = fs::write(&out_path, &bytes);
    evict_lru_cache_to_budget(&dir, DEFAULT_ARTWORK_CACHE_BUDGET_BYTES, Some(&filename));
    Ok(format!("data:{mime};base64,{}", encode_base64_simple(&bytes)))
}

/// Silently pre-downloads a small list of wallpaper URLs into the 500 MB local disk cache so
/// switching games or booting offline renders immediately at Frame 0.
pub fn prefetch_artwork_urls(urls: &[String]) -> usize {
    let dir = wallpaper_cache_dir();
    let mut cached_count = 0usize;
    for url in urls.iter().take(4) {
        if !url.starts_with("http://") && !url.starts_with("https://") {
            continue;
        }
        let hash = sha256_hex(url.as_bytes());
        let already = ["jpg", "webp", "png"]
            .iter()
            .any(|ext| dir.join(format!("{hash}.{ext}")).is_file());
        if already {
            cached_count += 1;
            continue;
        }
        if let Some(bytes) = curl_bytes(url, 8) {
            if bytes.len() <= 14 * 1024 * 1024 {
                if let Some((_, ext)) = detect_image_mime_and_ext(&bytes) {
                    let filename = format!("{hash}.{ext}");
                    if fs::write(dir.join(&filename), &bytes).is_ok() {
                        evict_lru_cache_to_budget(
                            &dir,
                            DEFAULT_ARTWORK_CACHE_BUDGET_BYTES,
                            Some(&filename),
                        );
                        cached_count += 1;
                    }
                }
            }
        }
    }
    cached_count
}

pub fn get_artwork_cache_stats() -> ArtworkCacheStats {
    let dir = wallpaper_cache_dir();
    let mut file_count = 0usize;
    let mut total_bytes = 0u64;
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() {
                    file_count += 1;
                    total_bytes = total_bytes.saturating_add(meta.len());
                }
            }
        }
    }
    ArtworkCacheStats {
        file_count,
        total_bytes,
        budget_bytes: DEFAULT_ARTWORK_CACHE_BUDGET_BYTES,
        cache_dir: dir.to_string_lossy().into_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_standalone_steam_appid_from_txt_and_emu_ini() {
        let tmp = std::env::temp_dir().join(format!("x20_art_appid_{}", now_epoch_secs()));
        let _ = fs::create_dir_all(&tmp);
        fs::write(tmp.join("steam_emu.ini"), "# Release\nUserName=Player\nAppId=1091500\n").unwrap();
        assert_eq!(
            detect_local_steam_appid(tmp.to_str().unwrap()),
            Some("1091500".to_string())
        );
        fs::write(tmp.join("steam_appid.txt"), "1245620\n").unwrap();
        assert_eq!(
            detect_local_steam_appid(tmp.to_str().unwrap()),
            Some("1245620".to_string())
        );
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn parses_steam_acf_buildid_and_last_updated_fingerprint() {
        let acf = r#"
"AppState"
{
    "appid"        "730"
    "name"         "Counter-Strike 2"
    "LastUpdated"  "1795474927"
    "buildid"      "16429811"
}
"#;
        assert_eq!(
            parse_acf_build_fingerprint(acf),
            Some("acf:16429811:1795474927".to_string())
        );
    }

    #[test]
    fn merges_official_wallpapers_deduplicated_by_url_path() {
        let mk = |u: &str, k: WallpaperSourceKind| GameWallpaperItem {
            url: u.into(),
            thumb_url: u.into(),
            source_kind: k,
            width: 3840,
            height: 2160,
            label: "test".into(),
            added_epoch: 0,
        };
        let official = vec![
            mk("https://cdn.example/a.jpg?t=1", WallpaperSourceKind::OfficialUpdate),
            mk("https://cdn.example/a.jpg?t=2", WallpaperSourceKind::OfficialStore), // duplicate path
            mk("https://cdn.example/b.jpg", WallpaperSourceKind::OfficialStore),
            mk("https://cdn.example/c.jpg", WallpaperSourceKind::OfficialStore),
        ];
        let merged = merge_and_cap_wallpapers(official, Vec::new(), MAX_WALLPAPERS_PER_GAME);
        assert_eq!(merged.len(), 3);
        assert_eq!(merged[0].source_kind, WallpaperSourceKind::OfficialUpdate);
        assert_eq!(merged[1].source_kind, WallpaperSourceKind::OfficialStore);
        assert_eq!(merged[2].source_kind, WallpaperSourceKind::OfficialStore);
    }

    #[test]
    fn evicts_oldest_files_when_cache_exceeds_budget() {
        let tmp = std::env::temp_dir().join(format!("x20_art_lru_{}", now_epoch_secs()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let f1 = tmp.join("old.jpg");
        let f2 = tmp.join("mid.jpg");
        let f3 = tmp.join("new.jpg");
        fs::write(&f1, vec![1u8; 400]).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(25));
        fs::write(&f2, vec![2u8; 400]).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(25));
        fs::write(&f3, vec![3u8; 400]).unwrap();

        let remaining = evict_lru_cache_to_budget(&tmp, 850, Some("new.jpg"));
        assert!(remaining <= 850);
        assert!(!f1.exists());
        assert!(f3.exists());
        let _ = fs::remove_dir_all(&tmp);
    }
}
