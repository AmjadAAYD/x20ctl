//! Multi-source universal game metadata & artwork database engine for Voltgeist.
//!
//! Expands game recognition, canonical naming, genre/profile classification, icons, clear logos,
//! box art, and full-bleed wallpapers far beyond the built-in 800-game offline catalog by unifying:
//! 1. LaunchBox GamesDB (`https://gamesdb.launchbox-app.com/Metadata.zip` + `images.launchbox-app.com`)
//!    Zero-API-key bulk metadata sync indexing 100,000+ games locally for instant O(1) lookups.
//! 2. SteamGridDB API v2 (`https://www.steamgriddb.com/api/v2`)
//!    Heroes, vertical grids, transparent logos, and icons (via user API key).
//! 3. TheGamesDB API v1 (`https://api.thegamesdb.net/v1`)
//!    Fanart backdrops, box art, banners, and clear logos (via user API key).
//! 4. IGDB API v4 (`https://api.igdb.com/v4`)
//!    Canonical titles, genres, high-res covers, artworks, and screenshots (Twitch Client ID/Secret).
//! 5. EmuMovies (`https://emumovies.com/`)
//!    Local EmuMovies Sync media library scanner + API3 endpoint integration.
//! 6. Steam Storefront (`https://store.steampowered.com/api`)
//!    Zero-API-key lookup for 100,000+ PC games.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::artwork::{GameWallpaperItem, WallpaperSourceKind};
use crate::catalog800::{famous_800_games, normalize_title};

pub const LAUNCHBOX_METADATA_ZIP_URL: &str = "https://gamesdb.launchbox-app.com/Metadata.zip";
pub const LAUNCHBOX_IMAGES_BASE: &str = "https://images.launchbox-app.com/";
pub const STEAMGRIDDB_API_BASE: &str = "https://www.steamgriddb.com/api/v2";
pub const THEGAMESDB_API_BASE: &str = "https://api.thegamesdb.net/v1";
pub const IGDB_API_BASE: &str = "https://api.igdb.com/v4";
pub const EMUMOVIES_API_BASE: &str = "https://api3.emumovies.com/api";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameDbProviderConfig {
    pub enable_launchbox: bool,
    pub enable_steam_store: bool,
    pub enable_steamgriddb: bool,
    pub steamgriddb_api_key: String,
    pub enable_thegamesdb: bool,
    pub thegamesdb_api_key: String,
    pub enable_igdb: bool,
    pub igdb_client_id: String,
    pub igdb_client_secret: String,
    pub enable_emumovies: bool,
    pub emumovies_api_key: String,
    pub emumovies_sync_dir: String,
}

impl Default for GameDbProviderConfig {
    fn default() -> Self {
        Self {
            enable_launchbox: true,
            enable_steam_store: true,
            enable_steamgriddb: true,
            steamgriddb_api_key: String::new(),
            enable_thegamesdb: true,
            thegamesdb_api_key: String::new(),
            enable_igdb: true,
            igdb_client_id: String::new(),
            igdb_client_secret: String::new(),
            enable_emumovies: true,
            emumovies_api_key: String::new(),
            emumovies_sync_dir: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameDbStatus {
    pub launchbox_indexed_games: usize,
    pub launchbox_last_synced_epoch: u64,
    pub builtin_catalog_games: usize,
    pub total_known_games: usize,
    pub active_providers: Vec<String>,
    pub config: GameDbProviderConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameDbSearchResult {
    pub provider: String,
    pub external_id: String,
    pub title: String,
    pub platform: String,
    pub genre: String,
    pub release_year: Option<String>,
    pub icon_url: Option<String>,
    pub cover_url: Option<String>,
    pub logo_url: Option<String>,
    pub wallpapers: Vec<GameWallpaperItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaunchBoxCompactEntry {
    pub id: String,
    pub title: String,
    pub platform: String,
    pub genre: String,
    pub year: Option<String>,
    pub bg: Option<String>,
    pub cover: Option<String>,
    pub logo: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct LaunchBoxDiskIndex {
    synced_at_epoch: u64,
    entries: HashMap<String, LaunchBoxCompactEntry>,
}

static LAUNCHBOX_MEM_INDEX: OnceLock<Mutex<Option<LaunchBoxDiskIndex>>> = OnceLock::new();
static IGDB_TOKEN_CACHE: OnceLock<Mutex<Option<(String, Instant, u64)>>> = OnceLock::new();

fn now_epoch_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn gamedb_data_dir() -> PathBuf {
    let base = if let Ok(local) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(local).join("Voltgeist").join("gamedb")
    } else if let Ok(xdg) = std::env::var("XDG_CACHE_HOME") {
        PathBuf::from(xdg).join("voltgeist").join("gamedb")
    } else if let Ok(home) = std::env::var("HOME") {
        PathBuf::from(home).join(".cache").join("voltgeist").join("gamedb")
    } else {
        std::env::temp_dir().join("Voltgeist").join("gamedb")
    };
    let _ = fs::create_dir_all(&base);
    base
}

fn config_file_path() -> PathBuf {
    gamedb_data_dir().join("providers.json")
}

fn launchbox_index_path() -> PathBuf {
    gamedb_data_dir().join("launchbox-index.json")
}

pub fn load_gamedb_config() -> GameDbProviderConfig {
    fs::read_to_string(config_file_path())
        .ok()
        .and_then(|raw| serde_json::from_str::<GameDbProviderConfig>(&raw).ok())
        .unwrap_or_default()
}

pub fn save_gamedb_config(cfg: &GameDbProviderConfig) -> Result<GameDbStatus, String> {
    let raw = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Failed serializing game database config: {e}"))?;
    fs::write(config_file_path(), raw)
        .map_err(|e| format!("Failed saving game database config: {e}"))?;
    Ok(get_gamedb_status())
}

fn load_launchbox_index_cached() -> LaunchBoxDiskIndex {
    let lock = LAUNCHBOX_MEM_INDEX.get_or_init(|| Mutex::new(None));
    if let Ok(mut guard) = lock.lock() {
        if let Some(ref idx) = *guard {
            return idx.clone();
        }
        let loaded = fs::read_to_string(launchbox_index_path())
            .ok()
            .and_then(|raw| serde_json::from_str::<LaunchBoxDiskIndex>(&raw).ok())
            .unwrap_or_default();
        *guard = Some(loaded.clone());
        return loaded;
    }
    LaunchBoxDiskIndex::default()
}

fn set_launchbox_index_cache(index: LaunchBoxDiskIndex) {
    let lock = LAUNCHBOX_MEM_INDEX.get_or_init(|| Mutex::new(None));
    if let Ok(mut guard) = lock.lock() {
        *guard = Some(index);
    }
}

pub fn get_gamedb_status() -> GameDbStatus {
    let cfg = load_gamedb_config();
    let lb = load_launchbox_index_cached();
    let builtin = famous_800_games().len();
    let mut providers = Vec::new();
    if cfg.enable_steam_store {
        providers.push("Steam Storefront".to_string());
    }
    if cfg.enable_launchbox {
        if lb.entries.is_empty() {
            providers.push("LaunchBox GamesDB (Ready to Sync)".to_string());
        } else {
            providers.push(format!("LaunchBox GamesDB ({} games)", lb.entries.len()));
        }
    }
    if cfg.enable_steamgriddb && !cfg.steamgriddb_api_key.trim().is_empty() {
        providers.push("SteamGridDB v2".to_string());
    }
    if cfg.enable_thegamesdb && !cfg.thegamesdb_api_key.trim().is_empty() {
        providers.push("TheGamesDB v1".to_string());
    }
    if cfg.enable_igdb
        && !cfg.igdb_client_id.trim().is_empty()
        && !cfg.igdb_client_secret.trim().is_empty()
    {
        providers.push("IGDB v4".to_string());
    }
    if cfg.enable_emumovies
        && (!cfg.emumovies_api_key.trim().is_empty() || !cfg.emumovies_sync_dir.trim().is_empty())
    {
        providers.push("EmuMovies".to_string());
    }
    GameDbStatus {
        launchbox_indexed_games: lb.entries.len(),
        launchbox_last_synced_epoch: lb.synced_at_epoch,
        builtin_catalog_games: builtin,
        total_known_games: builtin.max(lb.entries.len()),
        active_providers: providers,
        config: cfg,
    }
}

fn url_encode(input: &str) -> String {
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

fn curl_request_json(
    url: &str,
    method: &str,
    headers: &[(&str, String)],
    body: Option<&str>,
    max_time_secs: u32,
) -> Option<serde_json::Value> {
    let mut cmd = Command::new("curl");
    cmd.args([
        "--fail",
        "--location",
        "--silent",
        "--max-time",
        &max_time_secs.to_string(),
        "-X",
        method,
        "-H",
        "User-Agent: Voltgeist/0.028",
    ]);
    for (k, v) in headers {
        cmd.arg("-H").arg(format!("{k}: {v}"));
    }
    if let Some(b) = body {
        cmd.arg("--data").arg(b);
    }
    cmd.arg(url);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let out = cmd.output().ok()?;
    if !out.status.success() || out.stdout.is_empty() {
        return None;
    }
    serde_json::from_slice(&out.stdout).ok()
}

fn extract_xml_tag_value(line: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = line.find(&open)? + open.len();
    let end = line[start..].find(&close)?;
    let raw = line[start..start + end].trim();
    if raw.is_empty() {
        return None;
    }
    Some(
        raw.replace("&amp;", "&")
            .replace("&apos;", "'")
            .replace("&quot;", "\"")
            .replace("&lt;", "<")
            .replace("&gt;", ">"),
    )
}

/// Streaming zero-DOM parser for LaunchBox GamesDB `Metadata.xml`.
/// Parses `<Game>` and `<GameImage>` blocks directly from any `BufRead` stream and constructs a
/// compact lookup index keyed by normalized title (prefers Windows / PC / modern console records
/// when multiple platforms share the same title).
pub fn parse_launchbox_metadata_xml<R: BufRead>(reader: R) -> HashMap<String, LaunchBoxCompactEntry> {
    let mut games_by_id: HashMap<String, LaunchBoxCompactEntry> = HashMap::new();
    let mut in_game = false;
    let mut in_image = false;

    let mut cur_id = String::new();
    let mut cur_name = String::new();
    let mut cur_platform = String::new();
    let mut cur_genre = String::new();
    let mut cur_year: Option<String> = None;

    let mut img_db_id = String::new();
    let mut img_type = String::new();
    let mut img_file = String::new();

    for line_res in reader.lines() {
        let Ok(line) = line_res else {
            continue;
        };
        let t = line.trim();
        if t == "<Game>" {
            in_game = true;
            cur_id.clear();
            cur_name.clear();
            cur_platform.clear();
            cur_genre.clear();
            cur_year = None;
            continue;
        }
        if t == "</Game>" && in_game {
            in_game = false;
            if !cur_id.is_empty() && !cur_name.is_empty() {
                games_by_id.insert(
                    cur_id.clone(),
                    LaunchBoxCompactEntry {
                        id: cur_id.clone(),
                        title: cur_name.clone(),
                        platform: if cur_platform.is_empty() {
                            "PC".into()
                        } else {
                            cur_platform.clone()
                        },
                        genre: cur_genre
                            .split(';')
                            .next()
                            .map(str::trim)
                            .filter(|s| !s.is_empty())
                            .unwrap_or("Action")
                            .to_string(),
                        year: cur_year.clone(),
                        bg: None,
                        cover: None,
                        logo: None,
                    },
                );
            }
            continue;
        }
        if in_game {
            if let Some(v) = extract_xml_tag_value(t, "DatabaseID") {
                cur_id = v;
            } else if let Some(v) = extract_xml_tag_value(t, "Name") {
                cur_name = v;
            } else if let Some(v) = extract_xml_tag_value(t, "Platform") {
                cur_platform = v;
            } else if let Some(v) = extract_xml_tag_value(t, "Genres") {
                cur_genre = v;
            } else if let Some(v) = extract_xml_tag_value(t, "ReleaseYear") {
                cur_year = Some(v);
            }
            continue;
        }

        if t == "<GameImage>" {
            in_image = true;
            img_db_id.clear();
            img_type.clear();
            img_file.clear();
            continue;
        }
        if t == "</GameImage>" && in_image {
            in_image = false;
            if !img_db_id.is_empty() && !img_file.is_empty() {
                if let Some(entry) = games_by_id.get_mut(&img_db_id) {
                    let typ_l = img_type.to_ascii_lowercase();
                    if (typ_l.contains("fanart") && typ_l.contains("background"))
                        || (entry.bg.is_none() && typ_l == "banner")
                    {
                        if entry.bg.is_none() || typ_l.contains("fanart") {
                            entry.bg = Some(img_file.clone());
                        }
                    } else if typ_l == "box - front" || (entry.cover.is_none() && typ_l.contains("box - front")) {
                        if entry.cover.is_none() {
                            entry.cover = Some(img_file.clone());
                        }
                    } else if typ_l == "clear logo" {
                        if entry.logo.is_none() {
                            entry.logo = Some(img_file.clone());
                        }
                    }
                }
            }
            continue;
        }
        if in_image {
            if let Some(v) = extract_xml_tag_value(t, "DatabaseID") {
                img_db_id = v;
            } else if let Some(v) = extract_xml_tag_value(t, "Type") {
                img_type = v;
            } else if let Some(v) = extract_xml_tag_value(t, "FileName") {
                img_file = v;
            }
        }
    }

    let platform_priority = |p: &str| -> u8 {
        let l = p.to_ascii_lowercase();
        if l == "windows" {
            4
        } else if l.contains("playstation 5") || l.contains("xbox series") || l.contains("pc") {
            3
        } else if l.contains("playstation 4") || l.contains("xbox one") || l.contains("switch") {
            2
        } else {
            1
        }
    };

    let mut by_norm: HashMap<String, LaunchBoxCompactEntry> = HashMap::with_capacity(games_by_id.len());
    for (_id, entry) in games_by_id {
        let key = normalize_title(&entry.title);
        if key.len() < 2 {
            continue;
        }
        let new_score = platform_priority(&entry.platform)
            + u8::from(entry.bg.is_some()) * 3
            + u8::from(entry.cover.is_some()) * 2
            + u8::from(entry.logo.is_some());
        let replace = match by_norm.get(&key) {
            None => true,
            Some(old) => {
                let old_score = platform_priority(&old.platform)
                    + u8::from(old.bg.is_some()) * 3
                    + u8::from(old.cover.is_some()) * 2
                    + u8::from(old.logo.is_some());
                new_score > old_score
            }
        };
        if replace {
            by_norm.insert(key, entry);
        }
    }
    by_norm
}

/// Downloads LaunchBox's public `Metadata.zip` (zero API key required), extracts `Metadata.xml`,
/// streams it into a compact local O(1) index covering 100,000+ games across PC and consoles,
/// and cleans up the temporary archive.
pub fn sync_launchbox_metadata_db() -> Result<GameDbStatus, String> {
    let dir = gamedb_data_dir();
    let zip_path = dir.join("launchbox-metadata.zip");
    let extract_dir = dir.join("lb-extract");
    let _ = fs::remove_dir_all(&extract_dir);
    fs::create_dir_all(&extract_dir)
        .map_err(|e| format!("Could not prepare LaunchBox extract directory: {e}"))?;

    let mut dl = Command::new("curl");
    dl.args([
        "--fail",
        "--location",
        "--silent",
        "--max-time",
        "120",
        "-H",
        "User-Agent: Voltgeist/0.028",
        "-o",
    ])
    .arg(&zip_path)
    .arg(LAUNCHBOX_METADATA_ZIP_URL);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        dl.creation_flags(0x0800_0000);
    }
    let dl_out = dl
        .output()
        .map_err(|e| format!("Failed launching curl for LaunchBox sync: {e}"))?;
    if !dl_out.status.success() || !zip_path.is_file() {
        return Err("Failed downloading LaunchBox Metadata.zip (check internet access)".into());
    }

    // Extract Metadata.xml using built-in OS tar (Windows 10/11 & Linux) with unzip/PowerShell fallback
    let mut extracted = false;
    let mut tar_cmd = Command::new("tar");
    tar_cmd.arg("-xf").arg(&zip_path).arg("-C").arg(&extract_dir);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        tar_cmd.creation_flags(0x0800_0000);
    }
    if tar_cmd.status().map(|s| s.success()).unwrap_or(false) {
        extracted = true;
    }
    #[cfg(not(target_os = "windows"))]
    if !extracted {
        if Command::new("unzip")
            .arg("-o")
            .arg(&zip_path)
            .arg("-d")
            .arg(&extract_dir)
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
        {
            extracted = true;
        }
    }
    if !extracted {
        let _ = fs::remove_file(&zip_path);
        let _ = fs::remove_dir_all(&extract_dir);
        return Err("Could not extract LaunchBox Metadata.zip".into());
    }

    let xml_path = extract_dir.join("Metadata.xml");
    if !xml_path.is_file() {
        let _ = fs::remove_file(&zip_path);
        let _ = fs::remove_dir_all(&extract_dir);
        return Err("Metadata.xml not found inside LaunchBox archive".into());
    }

    let file = File::open(&xml_path).map_err(|e| format!("Failed opening Metadata.xml: {e}"))?;
    let entries = parse_launchbox_metadata_xml(BufReader::with_capacity(256 * 1024, file));
    let _ = fs::remove_file(&zip_path);
    let _ = fs::remove_dir_all(&extract_dir);

    if entries.is_empty() {
        return Err("LaunchBox Metadata.xml contained no parseable game entries".into());
    }

    let disk = LaunchBoxDiskIndex {
        synced_at_epoch: now_epoch_secs(),
        entries,
    };
    let json = serde_json::to_string(&disk)
        .map_err(|e| format!("Failed encoding LaunchBox index: {e}"))?;
    fs::write(launchbox_index_path(), json)
        .map_err(|e| format!("Failed writing LaunchBox index: {e}"))?;
    set_launchbox_index_cache(disk);
    Ok(get_gamedb_status())
}

fn launchbox_entry_to_result(entry: &LaunchBoxCompactEntry) -> GameDbSearchResult {
    let now = now_epoch_secs();
    let img_url = |rel: &str| {
        let trimmed = rel.trim().trim_start_matches('/');
        if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
            trimmed.to_string()
        } else {
            format!("{LAUNCHBOX_IMAGES_BASE}{trimmed}")
        }
    };
    let cover_url = entry.cover.as_deref().map(img_url);
    let logo_url = entry.logo.as_deref().map(img_url);
    let mut wallpapers = Vec::new();
    if let Some(ref bg) = entry.bg {
        let u = img_url(bg);
        wallpapers.push(GameWallpaperItem {
            url: u.clone(),
            thumb_url: u,
            source_kind: WallpaperSourceKind::LaunchBox,
            width: 1920,
            height: 1080,
            label: format!("LaunchBox Fanart · {}", entry.platform),
            added_epoch: now,
        });
    }
    GameDbSearchResult {
        provider: "launchbox".into(),
        external_id: entry.id.clone(),
        title: entry.title.clone(),
        platform: entry.platform.clone(),
        genre: entry.genre.clone(),
        release_year: entry.year.clone(),
        icon_url: cover_url.clone(),
        cover_url,
        logo_url,
        wallpapers,
    }
}

/// Instant O(1) + prefix/substring lookup against the synced LaunchBox GamesDB local index.
pub fn lookup_launchbox_local(query: &str) -> Option<GameDbSearchResult> {
    let norm = normalize_title(query);
    if norm.len() < 2 {
        return None;
    }
    let idx = load_launchbox_index_cached();
    if idx.entries.is_empty() {
        return None;
    }
    if let Some(exact) = idx.entries.get(&norm) {
        return Some(launchbox_entry_to_result(exact));
    }
    let mut best: Option<(&LaunchBoxCompactEntry, usize)> = None;
    for (k, entry) in &idx.entries {
        if k.starts_with(&norm) || norm.starts_with(k) {
            let diff = k.len().abs_diff(norm.len());
            if best.map(|(_, d)| diff < d).unwrap_or(true) {
                best = Some((entry, diff));
            }
        }
    }
    best.filter(|(_, d)| *d <= 12)
        .map(|(e, _)| launchbox_entry_to_result(e))
}

pub fn search_launchbox_local_many(query: &str, limit: usize) -> Vec<GameDbSearchResult> {
    let norm = normalize_title(query);
    if norm.len() < 2 {
        return Vec::new();
    }
    let idx = load_launchbox_index_cached();
    if idx.entries.is_empty() {
        return Vec::new();
    }
    let mut scored: Vec<(&LaunchBoxCompactEntry, usize)> = Vec::new();
    for (k, entry) in &idx.entries {
        if k == &norm {
            scored.push((entry, 0));
        } else if k.starts_with(&norm) {
            scored.push((entry, 1 + k.len().saturating_sub(norm.len())));
        } else if k.contains(&norm) {
            scored.push((entry, 40 + k.len().saturating_sub(norm.len())));
        }
    }
    scored.sort_by_key(|(_, s)| *s);
    scored
        .into_iter()
        .take(limit)
        .map(|(e, _)| launchbox_entry_to_result(e))
        .collect()
}

/// Queries SteamGridDB API v2 for heroes, vertical grids, transparent logos, and icons.
pub fn query_steamgriddb(
    title: &str,
    steam_appid: Option<&str>,
    api_key: &str,
) -> Option<GameDbSearchResult> {
    let key = api_key.trim();
    if key.is_empty() {
        return None;
    }
    let auth = vec![("Authorization", format!("Bearer {key}"))];
    let mut game_id: Option<u64> = None;
    let mut matched_title = title.trim().to_string();

    if let Some(aid) = steam_appid.filter(|s| !s.trim().is_empty()) {
        let url = format!("{STEAMGRIDDB_API_BASE}/games/steam/{aid}");
        if let Some(json) = curl_request_json(&url, "GET", &auth, None, 5) {
            if let Some(id) = json.get("data").and_then(|d| d.get("id")).and_then(|v| v.as_u64()) {
                game_id = Some(id);
                if let Some(n) = json.get("data").and_then(|d| d.get("name")).and_then(|v| v.as_str()) {
                    matched_title = n.to_string();
                }
            }
        }
    }

    if game_id.is_none() && !matched_title.is_empty() {
        let url = format!(
            "{STEAMGRIDDB_API_BASE}/search/autocomplete/{}",
            url_encode(&matched_title)
        );
        if let Some(json) = curl_request_json(&url, "GET", &auth, None, 5) {
            if let Some(first) = json
                .get("data")
                .and_then(|d| d.as_array())
                .and_then(|a| a.first())
            {
                game_id = first.get("id").and_then(|v| v.as_u64());
                if let Some(n) = first.get("name").and_then(|v| v.as_str()) {
                    matched_title = n.to_string();
                }
            }
        }
    }

    let gid = game_id?;
    let now = now_epoch_secs();
    let mut wallpapers = Vec::new();

    if let Some(json) = curl_request_json(
        &format!("{STEAMGRIDDB_API_BASE}/heroes/game/{gid}?mimes=image/jpeg,image/png,image/webp"),
        "GET",
        &auth,
        None,
        5,
    ) {
        if let Some(arr) = json.get("data").and_then(|d| d.as_array()) {
            for item in arr.iter().take(6) {
                if let Some(u) = item.get("url").and_then(|v| v.as_str()) {
                    let thumb = item
                        .get("thumb")
                        .and_then(|v| v.as_str())
                        .unwrap_or(u);
                    let w = item.get("width").and_then(|v| v.as_u64()).unwrap_or(1920) as u32;
                    let h = item.get("height").and_then(|v| v.as_u64()).unwrap_or(620) as u32;
                    wallpapers.push(GameWallpaperItem {
                        url: u.to_string(),
                        thumb_url: thumb.to_string(),
                        source_kind: WallpaperSourceKind::SteamGridDb,
                        width: w,
                        height: h,
                        label: "SteamGridDB Hero".into(),
                        added_epoch: now,
                    });
                }
            }
        }
    }

    let cover_url = curl_request_json(
        &format!("{STEAMGRIDDB_API_BASE}/grids/game/{gid}?dimensions=600x900&mimes=image/jpeg,image/png,image/webp"),
        "GET",
        &auth,
        None,
        4,
    )
    .and_then(|j| {
        j.get("data")
            .and_then(|d| d.as_array())
            .and_then(|a| a.first())
            .and_then(|it| it.get("url"))
            .and_then(|v| v.as_str())
            .map(str::to_string)
    });

    let logo_url = curl_request_json(
        &format!("{STEAMGRIDDB_API_BASE}/logos/game/{gid}?mimes=image/png,image/webp"),
        "GET",
        &auth,
        None,
        4,
    )
    .and_then(|j| {
        j.get("data")
            .and_then(|d| d.as_array())
            .and_then(|a| a.first())
            .and_then(|it| it.get("url"))
            .and_then(|v| v.as_str())
            .map(str::to_string)
    });

    let icon_url = curl_request_json(
        &format!("{STEAMGRIDDB_API_BASE}/icons/game/{gid}"),
        "GET",
        &auth,
        None,
        4,
    )
    .and_then(|j| {
        j.get("data")
            .and_then(|d| d.as_array())
            .and_then(|a| a.first())
            .and_then(|it| it.get("url"))
            .and_then(|v| v.as_str())
            .map(str::to_string)
    })
    .or_else(|| cover_url.clone());

    Some(GameDbSearchResult {
        provider: "steamgriddb".into(),
        external_id: gid.to_string(),
        title: matched_title,
        platform: "PC".into(),
        genre: "Action".into(),
        release_year: None,
        icon_url,
        cover_url,
        logo_url,
        wallpapers,
    })
}

/// Queries TheGamesDB v1 API for game metadata, fanart wallpapers, boxart, and clear logos.
pub fn query_thegamesdb(title: &str, api_key: &str) -> Option<GameDbSearchResult> {
    let key = api_key.trim();
    let q = title.trim();
    if key.is_empty() || q.is_empty() {
        return None;
    }
    let search_url = format!(
        "{THEGAMESDB_API_BASE}/Games/ByGameName?apikey={}&name={}&include=boxart",
        url_encode(key),
        url_encode(q)
    );
    let json = curl_request_json(&search_url, "GET", &[], None, 6)?;
    let first = json
        .get("data")
        .and_then(|d| d.get("games"))
        .and_then(|g| g.as_array())
        .and_then(|a| a.first())?;
    let gid = first.get("id").and_then(|v| v.as_u64())?;
    let matched_title = first
        .get("game_title")
        .and_then(|v| v.as_str())
        .unwrap_or(q)
        .to_string();
    let release_year = first
        .get("release_date")
        .and_then(|v| v.as_str())
        .and_then(|s| s.get(0..4))
        .map(str::to_string);

    let img_url = format!(
        "{THEGAMESDB_API_BASE}/Games/Images?apikey={}&games_id={gid}",
        url_encode(key)
    );
    let img_json = curl_request_json(&img_url, "GET", &[], None, 6)?;
    let base_orig = img_json
        .get("data")
        .and_then(|d| d.get("base_url"))
        .and_then(|b| b.get("original"))
        .and_then(|v| v.as_str())
        .unwrap_or("https://cdn.thegamesdb.net/images/original/");
    let base_thumb = img_json
        .get("data")
        .and_then(|d| d.get("base_url"))
        .and_then(|b| b.get("medium"))
        .and_then(|v| v.as_str())
        .unwrap_or(base_orig);

    let mut wallpapers = Vec::new();
    let mut cover_url: Option<String> = None;
    let mut logo_url: Option<String> = None;
    let now = now_epoch_secs();

    if let Some(arr) = img_json
        .get("data")
        .and_then(|d| d.get("images"))
        .and_then(|m| m.get(&gid.to_string()))
        .and_then(|v| v.as_array())
    {
        for it in arr {
            let typ = it.get("type").and_then(|v| v.as_str()).unwrap_or("");
            let side = it.get("side").and_then(|v| v.as_str()).unwrap_or("");
            let Some(fname) = it.get("filename").and_then(|v| v.as_str()) else {
                continue;
            };
            let full = format!("{base_orig}{fname}");
            let thumb = format!("{base_thumb}{fname}");
            if typ == "fanart" || typ == "banner" {
                wallpapers.push(GameWallpaperItem {
                    url: full,
                    thumb_url: thumb,
                    source_kind: WallpaperSourceKind::TheGamesDb,
                    width: 1920,
                    height: 1080,
                    label: if typ == "fanart" {
                        "TheGamesDB Fanart".into()
                    } else {
                        "TheGamesDB Banner".into()
                    },
                    added_epoch: now,
                });
            } else if typ == "boxart" && (side == "front" || side.is_empty()) && cover_url.is_none() {
                cover_url = Some(full);
            } else if typ == "clearlogo" && logo_url.is_none() {
                logo_url = Some(full);
            }
        }
    }

    Some(GameDbSearchResult {
        provider: "thegamesdb".into(),
        external_id: gid.to_string(),
        title: matched_title,
        platform: "Multi-Platform".into(),
        genre: "Action".into(),
        release_year,
        icon_url: cover_url.clone(),
        cover_url,
        logo_url,
        wallpapers,
    })
}

fn fetch_igdb_bearer_token(client_id: &str, client_secret: &str) -> Option<String> {
    let lock = IGDB_TOKEN_CACHE.get_or_init(|| Mutex::new(None));
    if let Ok(guard) = lock.lock() {
        if let Some((ref tok, ref fetched, ttl)) = *guard {
            if fetched.elapsed().as_secs() + 120 < ttl {
                return Some(tok.clone());
            }
        }
    }
    let url = format!(
        "https://id.twitch.tv/oauth2/token?client_id={}&client_secret={}&grant_type=client_credentials",
        url_encode(client_id),
        url_encode(client_secret)
    );
    let json = curl_request_json(&url, "POST", &[], None, 6)?;
    let tok = json.get("access_token")?.as_str()?.to_string();
    let ttl = json.get("expires_in").and_then(|v| v.as_u64()).unwrap_or(3600);
    if let Ok(mut guard) = lock.lock() {
        *guard = Some((tok.clone(), Instant::now(), ttl));
    }
    Some(tok)
}

/// Queries IGDB API v4 using Twitch OAuth2 client credentials for canonical title, genre, cover,
/// and official high-resolution artworks.
pub fn query_igdb(
    title: &str,
    client_id: &str,
    client_secret: &str,
) -> Option<GameDbSearchResult> {
    let cid = client_id.trim();
    let sec = client_secret.trim();
    let q = title.trim();
    if cid.is_empty() || sec.is_empty() || q.is_empty() {
        return None;
    }
    let token = fetch_igdb_bearer_token(cid, sec)?;
    let headers = vec![
        ("Client-ID", cid.to_string()),
        ("Authorization", format!("Bearer {token}")),
        ("Accept", "application/json".to_string()),
    ];
    let escaped = q.replace('"', "");
    let body = format!(
        "search \"{escaped}\"; fields id,name,genres.name,cover.image_id,artworks.image_id,artworks.width,artworks.height,screenshots.image_id; limit 3;"
    );
    let json = curl_request_json(&format!("{IGDB_API_BASE}/games"), "POST", &headers, Some(&body), 6)?;
    let first = json.as_array()?.first()?;
    let gid = first.get("id").and_then(|v| v.as_u64())?;
    let matched_title = first.get("name").and_then(|v| v.as_str()).unwrap_or(q).to_string();
    let genre = first
        .get("genres")
        .and_then(|g| g.as_array())
        .and_then(|a| a.first())
        .and_then(|it| it.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("Action")
        .to_string();

    let cover_url = first
        .get("cover")
        .and_then(|c| c.get("image_id"))
        .and_then(|v| v.as_str())
        .map(|id| format!("https://images.igdb.com/igdb/image/upload/t_cover_big_2x/{id}.jpg"));

    let mut wallpapers = Vec::new();
    let now = now_epoch_secs();
    if let Some(arts) = first.get("artworks").and_then(|v| v.as_array()) {
        for art in arts.iter().take(5) {
            if let Some(id) = art.get("image_id").and_then(|v| v.as_str()) {
                wallpapers.push(GameWallpaperItem {
                    url: format!("https://images.igdb.com/igdb/image/upload/t_1080p/{id}.jpg"),
                    thumb_url: format!("https://images.igdb.com/igdb/image/upload/t_720p/{id}.jpg"),
                    source_kind: WallpaperSourceKind::Igdb,
                    width: art.get("width").and_then(|v| v.as_u64()).unwrap_or(1920) as u32,
                    height: art.get("height").and_then(|v| v.as_u64()).unwrap_or(1080) as u32,
                    label: "IGDB Official Artwork".into(),
                    added_epoch: now,
                });
            }
        }
    }

    Some(GameDbSearchResult {
        provider: "igdb".into(),
        external_id: gid.to_string(),
        title: matched_title,
        platform: "PC / Console".into(),
        genre,
        release_year: None,
        icon_url: cover_url.clone(),
        cover_url,
        logo_url: None,
        wallpapers,
    })
}

/// Scans a local EmuMovies Sync media folder (or EmuMovies API3 when an access token is supplied)
/// for matching backgrounds, clear logos/wheels, and box art.
pub fn query_emumovies(
    title: &str,
    api_key: &str,
    sync_dir: &str,
) -> Option<GameDbSearchResult> {
    let q = title.trim();
    let norm = normalize_title(q);
    if norm.len() < 2 {
        return None;
    }
    let now = now_epoch_secs();
    let mut wallpapers = Vec::new();
    let mut cover_url: Option<String> = None;
    let mut logo_url: Option<String> = None;

    // 1. Scan local EmuMovies Sync folder if configured
    let dir_trimmed = sync_dir.trim();
    if !dir_trimmed.is_empty() && Path::new(dir_trimmed).is_dir() {
        let mut stack = vec![(PathBuf::from(dir_trimmed), 0usize)];
        while let Some((cur, depth)) = stack.pop() {
            if depth > 3 {
                continue;
            }
            let Ok(entries) = fs::read_dir(&cur) else {
                continue;
            };
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_dir() {
                    stack.push((p, depth + 1));
                } else if p.is_file() {
                    let ext = p
                        .extension()
                        .and_then(|e| e.to_str())
                        .map(|e| e.to_ascii_lowercase())
                        .unwrap_or_default();
                    if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp") {
                        continue;
                    }
                    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
                    if normalize_title(stem) != norm {
                        continue;
                    }
                    let path_l = p.to_string_lossy().to_ascii_lowercase();
                    let file_url = format!("file:///{}", p.to_string_lossy().replace('\\', "/"));
                    if path_l.contains("background") || path_l.contains("fanart") || path_l.contains("snap") {
                        wallpapers.push(GameWallpaperItem {
                            url: file_url.clone(),
                            thumb_url: file_url,
                            source_kind: WallpaperSourceKind::EmuMovies,
                            width: 1920,
                            height: 1080,
                            label: "EmuMovies Sync Art".into(),
                            added_epoch: now,
                        });
                    } else if (path_l.contains("logo") || path_l.contains("wheel")) && logo_url.is_none() {
                        logo_url = Some(file_url);
                    } else if cover_url.is_none() {
                        cover_url = Some(file_url);
                    }
                }
            }
        }
    }

    // 2. EmuMovies API3 remote media query when bearer/session key is provided
    let key = api_key.trim();
    if !key.is_empty() && wallpapers.is_empty() {
        let url = format!(
            "{EMUMOVIES_API_BASE}/Media/Search?search={}",
            url_encode(q)
        );
        let headers = vec![("Authorization", format!("Bearer {key}"))];
        if let Some(json) = curl_request_json(&url, "GET", &headers, None, 5) {
            if let Some(arr) = json.get("data").and_then(|d| d.as_array()) {
                for it in arr.iter().take(4) {
                    if let Some(u) = it.get("url").and_then(|v| v.as_str()) {
                        wallpapers.push(GameWallpaperItem {
                            url: u.to_string(),
                            thumb_url: u.to_string(),
                            source_kind: WallpaperSourceKind::EmuMovies,
                            width: 1920,
                            height: 1080,
                            label: "EmuMovies Media".into(),
                            added_epoch: now,
                        });
                    }
                }
            }
        }
    }

    if wallpapers.is_empty() && cover_url.is_none() && logo_url.is_none() {
        return None;
    }

    Some(GameDbSearchResult {
        provider: "emumovies".into(),
        external_id: norm,
        title: q.to_string(),
        platform: "EmuMovies".into(),
        genre: "Retro / PC".into(),
        release_year: None,
        icon_url: cover_url.clone(),
        cover_url,
        logo_url,
        wallpapers,
    })
}

/// Queries Steam Storefront search (zero API key, 100,000+ PC titles) to return structured hits.
pub fn query_steam_store_search(query: &str, limit: usize) -> Vec<GameDbSearchResult> {
    let q = query.trim();
    if q.len() < 2 {
        return Vec::new();
    }
    let url = format!(
        "https://store.steampowered.com/api/storesearch/?term={}&l=english&cc=US",
        url_encode(q)
    );
    let Some(json) = curl_request_json(&url, "GET", &[], None, 5) else {
        return Vec::new();
    };
    let Some(items) = json.get("items").and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    let now = now_epoch_secs();
    items
        .iter()
        .take(limit)
        .filter_map(|it| {
            let id = it.get("id")?.as_u64()?.to_string();
            let name = it.get("name")?.as_str()?.to_string();
            let hero = format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/library_hero_2x.jpg"
            );
            let cover = format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/library_600x900_2x.jpg"
            );
            let logo = format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/logo_2x.png"
            );
            Some(GameDbSearchResult {
                provider: "steam".into(),
                external_id: id,
                title: name,
                platform: "Steam / PC".into(),
                genre: "PC Game".into(),
                release_year: None,
                icon_url: Some(cover.clone()),
                cover_url: Some(cover),
                logo_url: Some(logo),
                wallpapers: vec![GameWallpaperItem {
                    url: hero.clone(),
                    thumb_url: hero,
                    source_kind: WallpaperSourceKind::OfficialStore,
                    width: 3840,
                    height: 1240,
                    label: "Steam Official Hero".into(),
                    added_epoch: now,
                }],
            })
        })
        .collect()
}

/// Unified search across ALL enabled game metadata & artwork databases:
/// LaunchBox GamesDB, Steam Storefront, SteamGridDB, TheGamesDB, IGDB, and EmuMovies.
pub fn search_all_game_databases(
    query: &str,
    steam_appid: Option<&str>,
) -> Vec<GameDbSearchResult> {
    let cfg = load_gamedb_config();
    let mut results = Vec::new();

    if cfg.enable_launchbox {
        results.extend(search_launchbox_local_many(query, 6));
    }
    if cfg.enable_steam_store {
        results.extend(query_steam_store_search(query, 6));
    }
    if cfg.enable_steamgriddb && !cfg.steamgriddb_api_key.trim().is_empty() {
        if let Some(hit) = query_steamgriddb(query, steam_appid, &cfg.steamgriddb_api_key) {
            results.push(hit);
        }
    }
    if cfg.enable_thegamesdb && !cfg.thegamesdb_api_key.trim().is_empty() {
        if let Some(hit) = query_thegamesdb(query, &cfg.thegamesdb_api_key) {
            results.push(hit);
        }
    }
    if cfg.enable_igdb
        && !cfg.igdb_client_id.trim().is_empty()
        && !cfg.igdb_client_secret.trim().is_empty()
    {
        if let Some(hit) = query_igdb(query, &cfg.igdb_client_id, &cfg.igdb_client_secret) {
            results.push(hit);
        }
    }
    if cfg.enable_emumovies
        && (!cfg.emumovies_api_key.trim().is_empty() || !cfg.emumovies_sync_dir.trim().is_empty())
    {
        if let Some(hit) = query_emumovies(query, &cfg.emumovies_api_key, &cfg.emumovies_sync_dir) {
            results.push(hit);
        }
    }

    results
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn streaming_launchbox_xml_parser_indexes_games_and_artwork_preferring_windows() {
        let sample_xml = r#"
<LaunchBox>
  <Game>
    <Name>Hollow Knight</Name>
    <ReleaseYear>2017</ReleaseYear>
    <Platform>Nintendo Switch</Platform>
    <Genres>Action; Platform</Genres>
    <DatabaseID>101</DatabaseID>
  </Game>
  <Game>
    <Name>Hollow Knight</Name>
    <ReleaseYear>2017</ReleaseYear>
    <Platform>Windows</Platform>
    <Genres>Metroidvania; Action</Genres>
    <DatabaseID>202</DatabaseID>
  </Game>
  <GameImage>
    <DatabaseID>202</DatabaseID>
    <FileName>hk-bg-01.jpg</FileName>
    <Type>Fanart - Background</Type>
  </GameImage>
  <GameImage>
    <DatabaseID>202</DatabaseID>
    <FileName>hk-box-front.png</FileName>
    <Type>Box - Front</Type>
  </GameImage>
  <GameImage>
    <DatabaseID>202</DatabaseID>
    <FileName>hk-logo.png</FileName>
    <Type>Clear Logo</Type>
  </GameImage>
</LaunchBox>
"#;
        let idx = parse_launchbox_metadata_xml(Cursor::new(sample_xml));
        let hit = idx.get("hollow knight").expect("indexed hollow knight");
        assert_eq!(hit.id, "202");
        assert_eq!(hit.platform, "Windows");
        assert_eq!(hit.genre, "Metroidvania");
        assert_eq!(hit.bg.as_deref(), Some("hk-bg-01.jpg"));
        assert_eq!(hit.cover.as_deref(), Some("hk-box-front.png"));
        assert_eq!(hit.logo.as_deref(), Some("hk-logo.png"));
    }

    #[test]
    fn scans_local_emumovies_sync_directory_for_wallpapers_logos_and_covers() {
        let tmp = std::env::temp_dir().join(format!("x20_emumovies_{}", now_epoch_secs()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("Backgrounds")).unwrap();
        fs::create_dir_all(tmp.join("Clear Logos")).unwrap();
        fs::create_dir_all(tmp.join("Box Art")).unwrap();
        fs::write(tmp.join("Backgrounds").join("Celeste.jpg"), b"fake").unwrap();
        fs::write(tmp.join("Clear Logos").join("Celeste.png"), b"fake").unwrap();
        fs::write(tmp.join("Box Art").join("Celeste.webp"), b"fake").unwrap();

        let res = query_emumovies("Celeste", "", tmp.to_str().unwrap()).expect("found emumovies art");
        assert_eq!(res.provider, "emumovies");
        assert_eq!(res.wallpapers.len(), 1);
        assert!(res.logo_url.is_some());
        assert!(res.cover_url.is_some());
        let _ = fs::remove_dir_all(&tmp);
    }
}
