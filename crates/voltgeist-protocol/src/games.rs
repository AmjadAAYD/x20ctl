use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};

use crate::catalog800::fuzzy_match_game;
use crate::models::GameEntry;

const IGNORED_STEAM_APPIDS: &[&str] = &[
    "228980", "1070560", "1391110", "1628350", "961940", "1493710", "2180100", "250820", "1826330",
];

#[derive(Debug, Default, Serialize, Deserialize)]
struct AddedGamesStore {
    exes: Vec<String>,
    folders: Vec<String>,
}

pub fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0];
        let b1 = if chunk.len() > 1 { chunk[1] } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] } else { 0 };
        out.push(TABLE[(b0 >> 2) as usize] as char);
        out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[(((b1 & 0x0f) << 2) | (b2 >> 6)) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(b2 & 0x3f) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn is_valid_image_bytes(bytes: &[u8]) -> bool {
    if bytes.len() < 12 {
        return false;
    }
    // JPEG: FF D8 FF
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return true;
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        return true;
    }
    // WebP: RIFF....WEBP
    if &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return true;
    }
    // GIF: GIF87a / GIF89a
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return true;
    }
    // ICO: 00 00 01 00
    if bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]) {
        return true;
    }
    false
}

fn file_to_data_uri(path: &Path, max_bytes: usize) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    if meta.len() == 0 || meta.len() as usize > max_bytes {
        return None;
    }
    let bytes = fs::read(path).ok()?;
    if !is_valid_image_bytes(&bytes) {
        return None;
    }
    let mime = if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
        "image/png"
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else if bytes.starts_with(b"GIF8") {
        "image/gif"
    } else if bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]) {
        "image/x-icon"
    } else {
        "image/jpeg"
    };
    Some(format!("data:{mime};base64,{}", base64_encode(&bytes)))
}

fn fnv1a_hex(input: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in input.to_ascii_lowercase().as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

pub fn parse_steam_acf(content: &str) -> Option<(String, String)> {
    parse_steam_acf_full(content).map(|(id, title, _)| (id, title))
}

pub fn parse_steam_acf_full(content: &str) -> Option<(String, String, Option<String>)> {
    let mut appid: Option<String> = None;
    let mut name: Option<String> = None;
    let mut installdir: Option<String> = None;

    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("\"appid\"") {
            appid = extract_vdf_value(trimmed);
        } else if trimmed.starts_with("\"name\"") {
            name = extract_vdf_value(trimmed);
        } else if trimmed.starts_with("\"installdir\"") {
            installdir = extract_vdf_value(trimmed);
        }
    }

    match (appid, name) {
        (Some(id), Some(title))
            if !IGNORED_STEAM_APPIDS.contains(&id.as_str()) && !is_ignored_steam_app(&title) =>
        {
            Some((id, title, installdir))
        }
        _ => None,
    }
}

pub fn parse_epic_manifest(content: &str) -> Option<(String, String, String)> {
    parse_epic_manifest_full(content).map(|(app, title, dir, _)| (app, title, dir))
}

pub fn parse_epic_manifest_full(
    content: &str,
) -> Option<(String, String, String, Option<String>)> {
    let val: serde_json::Value = serde_json::from_str(content).ok()?;
    if val
        .get("bIsIncompleteInstall")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
    {
        return None;
    }
    let title = val.get("DisplayName")?.as_str()?.trim().to_string();
    let app_name = val
        .get("AppName")
        .and_then(|v| v.as_str())
        .unwrap_or(&title)
        .to_string();
    let install_dir = val
        .get("InstallLocation")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let launch_exe = val
        .get("LaunchExecutable")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    if title.is_empty() {
        return None;
    }
    Some((app_name, title, install_dir, launch_exe))
}

fn extract_vdf_value(line: &str) -> Option<String> {
    let mut parts = line.split('"');
    let _before = parts.next()?;
    let _key = parts.next()?;
    let _sep = parts.next()?;
    let val = parts.next()?;
    Some(val.trim().to_string())
}

fn is_ignored_steam_app(title: &str) -> bool {
    let lower = title.to_ascii_lowercase();
    lower.contains("redistributable")
        || lower.starts_with("proton ")
        || lower.starts_with("steam linux runtime")
        || lower.starts_with("steamvr")
}

fn is_non_game_exe(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    for bad in [
        "unins",
        "setup",
        "install",
        "crash",
        "redist",
        "dxsetup",
        "dotnet",
        "update",
        "patch",
        "helper",
        "report",
        "cef",
        "webview",
        "vc_redist",
        "easyanticheat",
        "_eac",
        "eac_",
        "battleye",
        "beservice",
        "zfgamebrowser",
        "unitycrashhandler",
        "ue4prereq",
        "ueprereq",
        "vconsole",
        "bootstrapper",
        "riotclient",
        "vanguard",
        "anticheat",
        "cleanup",
        "diagnostic",
        "telemetry",
        "overlay",
        "epicgameslauncher",
        "steamwebhelper",
        "ubisoftconnect",
        "eadesktop",
        "goggalaxy",
        "galaxyclient",
        "battle.net",
        "hoyoplay",
        "robloxplayerinstaller",
        "robloxstudioinstaller",
        "wallpaperui",
    ] {
        if lower.contains(bad) {
            return true;
        }
    }
    matches!(lower.as_str(), "steam.exe" | "upc.exe" | "hyp.exe" | "launcher.exe")
}

/// Checks whether a folder contains unmistakable real game-engine / runtime files
/// (Unity, Unreal, Steamworks, EOS, Godot, RPG Maker, Ren'Py, FMOD/Wwise/Bink/DLSS)
/// so standalone, indie, portable, and manually extracted games are discovered by their
/// actual game files without picking up desktop utilities or launchers.
pub fn has_game_engine_signature(dir: &Path) -> bool {
    fn walk_sig(dir: &Path, depth: usize) -> bool {
        let Ok(entries) = fs::read_dir(dir) else {
            return false;
        };
        let mut subdirs = Vec::new();
        for entry in entries.flatten() {
            let fname = entry.file_name().to_string_lossy().to_ascii_lowercase();
            let path = entry.path();
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_file() {
                if matches!(
                    fname.as_str(),
                    "unityplayer.dll"
                        | "gameassembly.dll"
                        | "steam_api64.dll"
                        | "steam_api.dll"
                        | "eossdk-win64-shipping.dll"
                        | "eossdk-win32-shipping.dll"
                        | "bink2w64.dll"
                        | "binkw32.dll"
                        | "fmod.dll"
                        | "fmodstudio.dll"
                        | "fmodex.dll"
                        | "crysystem.dll"
                        | "dstorage.dll"
                        | "nvngx_dlss.dll"
                        | "amd_ags_x64.dll"
                        | "sl.interposer.dll"
                        | "globalgamemanagers"
                        | "rpg_core.js"
                ) || fname.ends_with("-win64-shipping.exe")
                    || fname.ends_with("-win32-shipping.exe")
                    || fname.starts_with("gfsdk_")
                    || fname.starts_with("wwise")
                {
                    return true;
                }
                if fname.ends_with(".pck") {
                    if let Ok(meta) = entry.metadata() {
                        if meta.len() >= 8 * 1024 * 1024 {
                            return true;
                        }
                    }
                }
                if fname.ends_with(".pak") {
                    let in_paks_dir = dir
                        .file_name()
                        .and_then(|n| n.to_str())
                        .is_some_and(|n| n.eq_ignore_ascii_case("paks"));
                    if in_paks_dir {
                        if let Ok(meta) = entry.metadata() {
                            if meta.len() >= 8 * 1024 * 1024 {
                                return true;
                            }
                        }
                    }
                }
            } else if ft.is_dir() && depth < 3 {
                if fname.ends_with("_data") || fname == "renpy" || fname == "tagame" {
                    if path.join("globalgamemanagers").is_file()
                        || path.join("level0").is_file()
                        || fname == "renpy"
                        || fname == "tagame"
                    {
                        return true;
                    }
                }
                if !matches!(
                    fname.as_str(),
                    "node_modules" | ".git" | "logs" | "saved" | "cache" | "temp" | "tmp" | "__pycache__"
                ) {
                    subdirs.push(path);
                }
            }
        }
        for sub in subdirs {
            if walk_sig(&sub, depth + 1) {
                return true;
            }
        }
        false
    }
    walk_sig(dir, 0)
}

/// Finds the primary game executable inside a folder (largest .exe > 300 KB ignoring helpers).
pub fn best_exe_in_dir(dir: &Path, max_depth: usize) -> Option<PathBuf> {
    let mut best: Option<(u64, PathBuf)> = None;
    fn walk(dir: &Path, depth: usize, max_depth: usize, best: &mut Option<(u64, PathBuf)>) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if let Ok(ft) = entry.file_type() {
                if ft.is_dir() && depth < max_depth {
                    let dname = entry.file_name().to_string_lossy().to_ascii_lowercase();
                    if matches!(
                        dname.as_str(),
                        "easyanticheat"
                            | "battleye"
                            | "_commonredist"
                            | "directx"
                            | "vcredist"
                            | "redist"
                            | "logs"
                            | "saved"
                            | "node_modules"
                            | ".git"
                    ) {
                        continue;
                    }
                    walk(&path, depth + 1, max_depth, best);
                } else if ft.is_file() {
                    if path
                        .extension()
                        .and_then(|e| e.to_str())
                        .map(|e| e.eq_ignore_ascii_case("exe"))
                        .unwrap_or(false)
                    {
                        let fname = path
                            .file_name()
                            .and_then(|f| f.to_str())
                            .unwrap_or_default();
                        if is_non_game_exe(fname) {
                            continue;
                        }
                        if let Ok(meta) = entry.metadata() {
                            let size = meta.len();
                            if size > 300_000 {
                                if best.as_ref().map(|(s, _)| size > *s).unwrap_or(true) {
                                    *best = Some((size, path));
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    walk(dir, 0, max_depth, &mut best);
    best.map(|(_, p)| p)
}

pub fn parse_riot_client_installs(content: &str) -> Vec<(String, PathBuf, Option<String>)> {
    let Ok(val) = serde_json::from_str::<serde_json::Value>(content) else {
        return Vec::new();
    };
    let mut found = Vec::new();
    if let Some(map) = val.get("associated_client").and_then(|v| v.as_object()) {
        for (raw_dir, rc_exe) in map {
            let clean = raw_dir.trim_end_matches(['/', '\\']).replace('/', "\\");
            let p = PathBuf::from(&clean);
            let segments: Vec<&str> = clean
                .split(['/', '\\'])
                .filter(|s| !s.is_empty())
                .collect();
            let name = segments.last().copied().unwrap_or_default().to_string();
            let title = if name.eq_ignore_ascii_case("live") || name.eq_ignore_ascii_case("pbe") {
                segments
                    .iter()
                    .rev()
                    .nth(1)
                    .copied()
                    .unwrap_or(&name)
                    .to_string()
            } else {
                name
            };
            if !title.is_empty() && !title.eq_ignore_ascii_case("riot client") {
                let client = rc_exe.as_str().map(|s| s.replace('/', "\\"));
                found.push((title, p, client));
            }
        }
    }
    found
}

pub fn parse_windows_url_shortcut(content: &str) -> Option<(String, Option<String>)> {
    let mut url: Option<String> = None;
    let mut icon_file: Option<String> = None;
    for line in content.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("URL=") {
            if !rest.trim().is_empty() {
                url = Some(rest.trim().to_string());
            }
        } else if let Some(rest) = trimmed.strip_prefix("IconFile=") {
            if !rest.trim().is_empty() {
                icon_file = Some(rest.trim().to_string());
            }
        }
    }
    url.map(|u| (u, icon_file))
}

fn is_skipped_system_root_dir(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "windows"
            | "programdata"
            | "program files"
            | "program files (x86)"
            | "users"
            | "perflogs"
            | "recovery"
            | "system volume information"
            | "$recycle.bin"
            | "$windows.~bt"
            | "$windows.~ws"
            | "amd"
            | "nvidia"
            | "intel"
            | "drivers"
            | "esupport"
            | "symbols"
            | "inetpub"
            | "tmp"
            | "temp"
            | "licenses"
            | "sdkdata"
            | "dvcstore"
            | ".cache"
            | "common files"
            | "reference assemblies"
            | "windows defender"
            | "windows nt"
            | "windows mail"
            | "windows media player"
            | "windows photo viewer"
            | "windowspowershell"
            | "internet explorer"
            | "microsoft"
            | "microsoft office"
            | "microsoft office 15"
            | "microsoft visual studio"
            | "microsoft sdks"
            | "microsoft.net"
            | "msbuild"
            | "dotnet"
            | "java"
            | "nodejs"
            | "git"
            | "docker"
            | "google"
            | "bravesoftware"
            | "7-zip"
            | "winrar"
            | "videolan"
            | "obs-studio"
            | "nvidia corporation"
            | "riot vanguard"
            | "steam"
            | "epic games"
            | "hoyoplay"
            | "riot games"
            | "ubisoft"
            | "ea desktop"
            | "electronic arts"
            | "gog galaxy"
            | "battle.net"
            | "blizzard"
            | "playnite"
            | "voltgeist"
            | "discord"
            | "spotify"
            | "adobe"
            | "autodesk"
            | "blender foundation"
            | "jetbrains"
            | "cursor"
            | "microsoft vs code"
            | "python"
            | "python312"
            | "python311"
            | "mozilla firefox"
            | "opera"
            | "vmware"
            | "oracle"
            | "postgresql"
            | "mysql"
            | "xampp"
            | "msys64"
            | "mingw64"
            | "cygwin64"
            | "anaconda3"
            | "miniconda3"
            | "rust"
            | "cargo"
            | "study"
            | "projects"
            | "work"
            | "documents"
            | "pictures"
            | "videos"
            | "music"
    )
}

fn find_steam_root() -> Option<PathBuf> {
    #[cfg(target_os = "linux")]
    {
        if let Ok(home) = std::env::var("HOME") {
            let h = PathBuf::from(home);
            for c in [
                h.join(".local/share/Steam"),
                h.join(".steam/steam"),
                h.join(".steam/debian-installation"),
                h.join(".var/app/com.valvesoftware.Steam/.local/share/Steam"),
            ] {
                if c.join("steamapps").exists() {
                    return Some(c);
                }
            }
        }
    }
    let candidates = [
        PathBuf::from(r"C:\Program Files (x86)\Steam"),
        PathBuf::from(r"C:\Program Files\Steam"),
        PathBuf::from(r"D:\Steam"),
        PathBuf::from(r"E:\Steam"),
    ];
    for c in candidates {
        if c.join("steamapps").exists() {
            return Some(c);
        }
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        if let Ok(out) = Command::new("reg")
            .args([
                "query",
                r"HKCU\Software\Valve\Steam",
                "/v",
                "SteamPath",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                if line.contains("SteamPath") {
                    if let Some(idx) = line.find("REG_SZ") {
                        let raw = line[idx + 6..].trim().replace('/', "\\");
                        let p = PathBuf::from(raw);
                        if p.exists() {
                            return Some(p);
                        }
                    }
                }
            }
        }
    }
    None
}

fn steam_library_paths(steam_root: Option<&Path>) -> Vec<PathBuf> {
    let mut roots = Vec::new();
    let mut vdfs = vec![
        PathBuf::from(r"C:\Program Files (x86)\Steam\steamapps\libraryfolders.vdf"),
        PathBuf::from(r"C:\Program Files\Steam\steamapps\libraryfolders.vdf"),
    ];
    if let Some(root) = steam_root {
        let sa = root.join("steamapps");
        if sa.exists() {
            roots.push(sa.clone());
            vdfs.push(sa.join("libraryfolders.vdf"));
        }
    }

    for vdf in vdfs {
        if let Ok(text) = fs::read_to_string(&vdf) {
            if let Some(parent) = vdf.parent() {
                roots.push(parent.to_path_buf());
            }
            for line in text.lines() {
                let trimmed = line.trim();
                if trimmed.starts_with("\"path\"") {
                    if let Some(path_val) = extract_vdf_value(trimmed) {
                        let clean = path_val.replace("\\\\", "\\");
                        let steamapps = Path::new(&clean).join("steamapps");
                        if steamapps.exists() {
                            roots.push(steamapps);
                        }
                    }
                }
            }
        }
    }

    for drive in ['C', 'D', 'E', 'F', 'G'] {
        for sub in ["SteamLibrary\\steamapps", "Steam\\steamapps"] {
            let candidate = PathBuf::from(format!("{drive}:\\{sub}"));
            if candidate.exists() {
                roots.push(candidate);
            }
        }
    }

    let mut seen = HashSet::new();
    roots.retain(|p| seen.insert(p.to_string_lossy().to_ascii_lowercase()));
    roots
}

/// Locates Steam local cached artwork (`library_600x900`, `library_capsule`, `library_header`,
/// `header`, `library_hero`, `logo`) inside both nested `<cache>/<appid>/<hash>/` and flat layouts.
/// Explicitly avoids matching `*_blur` thumbnails when looking for sharp artwork.
fn find_steam_cached_art(cache_dir: &Path, appid: &str, kind: &str) -> Option<PathBuf> {
    if !cache_dir.exists() {
        return None;
    }
    let app_dir = cache_dir.join(appid);
    if app_dir.is_dir() {
        fn search_dir(dir: &Path, prefix: &str, depth: usize) -> Option<PathBuf> {
            let Ok(entries) = fs::read_dir(dir) else {
                return None;
            };
            let mut subdirs = Vec::new();
            let mut exact_match: Option<PathBuf> = None;
            let mut prefixed_match: Option<PathBuf> = None;
            for entry in entries.flatten() {
                let p = entry.path();
                if let Ok(ft) = entry.file_type() {
                    if ft.is_file() {
                        if let Some(stem) = p.file_stem().and_then(|s| s.to_str()) {
                            let lower = stem.to_ascii_lowercase();
                            if lower.contains("blur") && !prefix.contains("blur") {
                                continue;
                            }
                            if lower == prefix {
                                exact_match = Some(p);
                            } else if prefixed_match.is_none()
                                && lower.starts_with(&format!("{prefix}_"))
                            {
                                prefixed_match = Some(p);
                            }
                        }
                    } else if ft.is_dir() && depth < 3 {
                        subdirs.push(p);
                    }
                }
            }
            if exact_match.is_some() {
                return exact_match;
            }
            if prefixed_match.is_some() {
                return prefixed_match;
            }
            for sub in subdirs {
                if let Some(found) = search_dir(&sub, prefix, depth + 1) {
                    return Some(found);
                }
            }
            None
        }
        if let Some(found) = search_dir(&app_dir, kind, 0) {
            return Some(found);
        }
    }

    for ext in ["jpg", "png", "webp"] {
        let flat = cache_dir.join(format!("{appid}_{kind}.{ext}"));
        if flat.is_file() {
            return Some(flat);
        }
    }
    None
}

/// Finds any substantial non-blur, non-logo image inside `<cache>/<appid>/` as a last-resort local cover.
fn find_steam_any_cached_cover(cache_dir: &Path, appid: &str) -> Option<PathBuf> {
    let app_dir = cache_dir.join(appid);
    if !app_dir.is_dir() {
        return None;
    }
    fn collect_images(dir: &Path, depth: usize, out: &mut Vec<(u64, PathBuf)>) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if let Ok(ft) = entry.file_type() {
                if ft.is_file() {
                    let ext = p
                        .extension()
                        .and_then(|e| e.to_str())
                        .map(|s| s.to_ascii_lowercase())
                        .unwrap_or_default();
                    if matches!(ext.as_str(), "jpg" | "jpeg" | "png" | "webp") {
                        let stem = p
                            .file_stem()
                            .and_then(|s| s.to_str())
                            .map(|s| s.to_ascii_lowercase())
                            .unwrap_or_default();
                        if !stem.contains("blur") && !stem.contains("logo") {
                            if let Ok(meta) = entry.metadata() {
                                if meta.len() >= 4_096 {
                                    out.push((meta.len(), p));
                                }
                            }
                        }
                    }
                } else if ft.is_dir() && depth < 3 {
                    collect_images(&p, depth + 1, out);
                }
            }
        }
    }
    let mut found = Vec::new();
    collect_images(&app_dir, 0, &mut found);
    found.sort_by(|a, b| b.0.cmp(&a.0));
    found.into_iter().next().map(|(_, p)| p)
}

fn hydrate_steam_game_art(game: &mut GameEntry, cache: &Path, appid: &str) {
    if game.cover_data_uri.is_none() {
        let cover_path = find_steam_cached_art(cache, appid, "library_600x900_2x")
            .or_else(|| find_steam_cached_art(cache, appid, "library_600x900"))
            .or_else(|| find_steam_cached_art(cache, appid, "library_capsule"))
            .or_else(|| find_steam_cached_art(cache, appid, "library_header"))
            .or_else(|| find_steam_cached_art(cache, appid, "header"))
            .or_else(|| find_steam_cached_art(cache, appid, "capsule_616x353"))
            .or_else(|| find_steam_any_cached_cover(cache, appid));
        game.cover_data_uri = cover_path.as_deref().and_then(|p| file_to_data_uri(p, 2_500_000));
    }
    if game.hero_data_uri.is_none() {
        // Prefer high-res 2x hero; never use low-res 460x215 header.jpg as a fullscreen wallpaper.
        let hero_path = find_steam_cached_art(cache, appid, "library_hero_2x")
            .or_else(|| find_steam_cached_art(cache, appid, "library_hero"));
        game.hero_data_uri = hero_path.as_deref().and_then(|p| file_to_data_uri(p, 4_500_000));
    }
    if game.logo_data_uri.is_none() {
        let logo_path = find_steam_cached_art(cache, appid, "logo_2x")
            .or_else(|| find_steam_cached_art(cache, appid, "logo"));
        game.logo_data_uri = logo_path.as_deref().and_then(|p| file_to_data_uri(p, 2_200_000));
    }
}

/// Extracts high-resolution 256x256 PNG icons from Windows executables in a single fast batch.
#[cfg(target_os = "windows")]
fn batch_extract_exe_icons(requests: &[(PathBuf, PathBuf)]) {
    let pending: Vec<&(PathBuf, PathBuf)> = requests
        .iter()
        .filter(|(exe, png)| exe.is_file() && !png.is_file())
        .collect();
    if pending.is_empty() {
        return;
    }
    let cache_dir = icon_cache_dir();
    let _ = fs::create_dir_all(&cache_dir);

    let pairs_json: Vec<serde_json::Value> = pending
        .iter()
        .map(|(exe, png)| {
            serde_json::json!({
                "exe": exe.to_string_lossy(),
                "png": png.to_string_lossy(),
            })
        })
        .collect();
    let manifest_path = cache_dir.join("_extract_queue.json");
    if fs::write(
        &manifest_path,
        serde_json::to_string(&pairs_json).unwrap_or_default(),
    )
    .is_err()
    {
        return;
    }

    let script = format!(
        r#"
Add-Type -AssemblyName System.Drawing
$code = @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class ShellIconHelper {{
    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItemImageFactory {{
        [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr phbm);
    }}
    [StructLayout(LayoutKind.Sequential)] struct SIZE {{ public int cx; public int cy; }}
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern int SHCreateItemFromParsingName(string path, IntPtr pbc, ref Guid riid, out IShellItemImageFactory ppv);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
    public static void SaveIcon(string exe, string png) {{
        try {{
            Guid iid = typeof(IShellItemImageFactory).GUID;
            IShellItemImageFactory factory;
            if (SHCreateItemFromParsingName(exe, IntPtr.Zero, ref iid, out factory) == 0 && factory != null) {{
                IntPtr hbmp;
                if (factory.GetImage(new SIZE {{ cx = 256, cy = 256 }}, 0x4 | 0x1, out hbmp) == 0 && hbmp != IntPtr.Zero) {{
                    try {{
                        using (var bmp = Image.FromHbitmap(hbmp)) {{
                            bmp.Save(png, ImageFormat.Png);
                            return;
                        }}
                    }} finally {{ DeleteObject(hbmp); }}
                }}
            }}
        }} catch {{}}
        try {{
            using (var ico = Icon.ExtractAssociatedIcon(exe)) {{
                if (ico != null) {{
                    using (var bmp = ico.ToBitmap()) {{ bmp.Save(png, ImageFormat.Png); }}
                }}
            }}
        }} catch {{}}
    }}
}}
"@
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing
$items = Get-Content -Raw -Path '{}' | ConvertFrom-Json
foreach ($it in $items) {{
    if (Test-Path $it.exe) {{ [ShellIconHelper]::SaveIcon($it.exe, $it.png) }}
}}
"#,
        manifest_path.to_string_lossy().replace('\'', "''")
    );

    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let _ = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            &script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    let _ = fs::remove_file(&manifest_path);
}

#[cfg(not(target_os = "windows"))]
fn batch_extract_exe_icons(_requests: &[(PathBuf, PathBuf)]) {}

fn added_games_store_path() -> PathBuf {
    if let Ok(appdata) = std::env::var("APPDATA") {
        let dir = PathBuf::from(appdata).join("Voltgeist");
        let _ = fs::create_dir_all(&dir);
        return dir.join("added-games.json");
    }
    if let Ok(xdg) = std::env::var("XDG_CONFIG_HOME") {
        let dir = PathBuf::from(xdg).join("voltgeist");
        let _ = fs::create_dir_all(&dir);
        return dir.join("added-games.json");
    }
    if let Ok(home) = std::env::var("HOME") {
        let dir = PathBuf::from(home).join(".config").join("voltgeist");
        let _ = fs::create_dir_all(&dir);
        return dir.join("added-games.json");
    }
    std::env::temp_dir().join("Voltgeist").join("added-games.json")
}

fn load_added_store() -> AddedGamesStore {
    let path = added_games_store_path();
    fs::read_to_string(&path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

fn save_added_store(store: &AddedGamesStore) {
    let path = added_games_store_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(store) {
        let _ = fs::write(path, json);
    }
}

pub fn add_custom_game_exe(exe_path: &str) -> Result<(), String> {
    let p = Path::new(exe_path.trim());
    if !p.is_file() {
        return Err(format!("Executable not found: {}", exe_path.trim()));
    }
    let mut store = load_added_store();
    if !store
        .exes
        .iter()
        .any(|e| e.eq_ignore_ascii_case(&p.to_string_lossy()))
    {
        store.exes.push(p.to_string_lossy().to_string());
        save_added_store(&store);
    }
    Ok(())
}

pub fn add_custom_game_folder(folder_path: &str) -> Result<(), String> {
    let p = Path::new(folder_path.trim());
    if !p.is_dir() {
        return Err(format!("Folder not found: {}", folder_path.trim()));
    }
    let mut store = load_added_store();
    if !store
        .folders
        .iter()
        .any(|f| f.eq_ignore_ascii_case(&p.to_string_lossy()))
    {
        store.folders.push(p.to_string_lossy().to_string());
        save_added_store(&store);
    }
    Ok(())
}

fn split_quoted_command(input: &str) -> (String, Option<String>) {
    let s = input.trim();
    if let Some(after_quote) = s.strip_prefix('"') {
        if let Some(end_idx) = after_quote.find('"') {
            let exe = after_quote[..end_idx].trim().to_string();
            let rest = after_quote[end_idx + 1..].trim();
            let params = if rest.is_empty() {
                None
            } else {
                Some(rest.to_string())
            };
            return (exe, params);
        }
    }
    (s.to_string(), None)
}

fn find_riot_client_services_exe() -> Option<PathBuf> {
    if let Ok(raw) = fs::read_to_string(r"C:\ProgramData\Riot Games\RiotClientInstalls.json") {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            for key in ["rc_live", "rc_default"] {
                if let Some(p) = v.get(key).and_then(|x| x.as_str()) {
                    let pb = PathBuf::from(p.replace('/', "\\"));
                    if pb.is_file() {
                        return Some(pb);
                    }
                }
            }
        }
    }
    for drive in ['C', 'D', 'E', 'F'] {
        let candidate = PathBuf::from(format!(r"{drive}:\Riot Games\Riot Client\RiotClientServices.exe"));
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn riot_product_slug(title_or_path: &str) -> Option<&'static str> {
    let lower = title_or_path.to_ascii_lowercase();
    if lower.contains("valorant") {
        Some("valorant")
    } else if lower.contains("league of legends") || lower.contains("leagueclient") {
        Some("league_of_legends")
    } else if lower.contains("runeterra") || lower.contains("bacon") {
        Some("bacon")
    } else if lower.contains("2xko") || lower.contains("lion") {
        Some("lion")
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
fn is_epic_protocol_installed() -> bool {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        if PathBuf::from(&local)
            .join("Epic Games")
            .join("Launcher")
            .join("EpicGamesLauncher.exe")
            .is_file()
        {
            return true;
        }
    }
    for candidate in [
        r"C:\Program Files (x86)\Epic Games\Launcher\Portal\Binaries\Win64\EpicGamesLauncher.exe",
        r"C:\Program Files (x86)\Epic Games\Launcher\Portal\Binaries\Win32\EpicGamesLauncher.exe",
        r"C:\Program Files\Epic Games\Launcher\Portal\Binaries\Win64\EpicGamesLauncher.exe",
    ] {
        if Path::new(candidate).is_file() {
            return true;
        }
    }
    false
}

/// Resolves a raw launch URI / executable path into `(target, optional_args, optional_working_dir)`
/// so games with mandatory anti-cheat/auth bootstrappers (Riot Vanguard, Roblox Desktop App,
/// Epic EOS) launch cleanly while all standalone/direct game `.exe` files run directly with
/// proper working directory and UAC support.
pub fn resolve_launch_plan(
    launch_uri: &str,
    install_dir: Option<&str>,
) -> (String, Option<String>, Option<String>) {
    let (base, explicit_args) = split_quoted_command(launch_uri);
    let lower_base = base.to_ascii_lowercase();

    if base.contains("://") || lower_base.starts_with("shell:") {
        return (base, explicit_args, None);
    }

    let path = Path::new(&base);
    let fname = base
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();

    if explicit_args.is_none()
        && matches!(
            fname.as_str(),
            "valorant-win64-shipping.exe" | "valorant.exe" | "league of legends.exe"
        )
    {
        if let (Some(rc), Some(slug)) = (find_riot_client_services_exe(), riot_product_slug(&base)) {
            let dir = rc.parent().map(|p| p.to_string_lossy().to_string());
            return (
                rc.to_string_lossy().to_string(),
                Some(format!("--launch-product={slug} --launch-patchline=live")),
                dir,
            );
        }
    }

    if explicit_args.is_none() && fname == "robloxplayerbeta.exe" {
        let dir = path.parent().map(|p| p.to_string_lossy().to_string());
        return (base, Some("--app".to_string()), dir);
    }

    #[cfg(target_os = "windows")]
    if explicit_args.is_none() && is_epic_protocol_installed() {
        if fname == "fortniteclient-win64-shipping.exe" || fname == "fortnitelauncher.exe" {
            return (
                "com.epicgames.launcher://apps/Fortnite?action=launch&silent=true".to_string(),
                None,
                None,
            );
        }
        if fname == "rocketleague.exe" && lower_base.contains("epic games") {
            return (
                "com.epicgames.launcher://apps/Sugar?action=launch&silent=true".to_string(),
                None,
                None,
            );
        }
    }

    let work_dir = path
        .parent()
        .filter(|p| p.is_dir())
        .map(|p| p.to_string_lossy().to_string())
        .or_else(|| {
            install_dir
                .filter(|d| !d.is_empty() && Path::new(d).is_dir())
                .map(|d| d.to_string())
        });

    (base, explicit_args, work_dir)
}

#[cfg(target_os = "windows")]
fn win_shell_execute_open(
    target: &str,
    params: Option<&str>,
    work_dir: Option<&str>,
) -> Result<(), String> {
    use core::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;

    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteW(
            hwnd: *mut c_void,
            lp_operation: *const u16,
            lp_file: *const u16,
            lp_parameters: *const u16,
            lp_directory: *const u16,
            n_show_cmd: i32,
        ) -> isize;
    }

    fn to_wide(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    let verb = to_wide("open");
    let file = to_wide(target);
    let params_w = params.map(to_wide);
    let dir_w = work_dir.map(to_wide);

    const SW_SHOWNORMAL: i32 = 1;
    let res = unsafe {
        ShellExecuteW(
            core::ptr::null_mut(),
            verb.as_ptr(),
            file.as_ptr(),
            params_w
                .as_ref()
                .map_or(core::ptr::null(), |v| v.as_ptr()),
            dir_w.as_ref().map_or(core::ptr::null(), |v| v.as_ptr()),
            SW_SHOWNORMAL,
        )
    };
    if res > 32 {
        Ok(())
    } else {
        let reason = match res {
            2 => "File not found",
            3 => "Path not found",
            5 => "Access denied",
            8 => "Out of memory",
            27 | 31 => "No application registered to open this launch URI",
            _ => "Windows ShellExecute failed",
        };
        Err(format!("{reason} (code {res}) for {target}"))
    }
}

pub fn launch_game_entry(launch_uri: &str, install_dir: Option<&str>) -> Result<String, String> {
    let trimmed = launch_uri.trim();
    if trimmed.is_empty() {
        return Err("This title has no local launch path configured.".into());
    }
    let (target, params, work_dir) = resolve_launch_plan(trimmed, install_dir);

    #[cfg(target_os = "windows")]
    {
        let is_uri = target.contains("://") || target.to_ascii_lowercase().starts_with("shell:");
        if !is_uri && !Path::new(&target).exists() {
            return Err(format!("Game file not found: {target}"));
        }
        win_shell_execute_open(&target, params.as_deref(), work_dir.as_deref())?;
        let label = if is_uri {
            target
        } else {
            Path::new(&target)
                .file_name()
                .map(|f| f.to_string_lossy().to_string())
                .unwrap_or(target)
        };
        Ok(format!("Launched {label}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        if target.contains("://") {
            Command::new("xdg-open")
                .arg(&target)
                .spawn()
                .map_err(|e| format!("Failed to open launch URI: {e}"))?;
            return Ok(format!("Launching {target}"));
        }
        let path = Path::new(&target);
        if !path.exists() {
            return Err(format!("Game file not found: {target}"));
        }
        let mut cmd = Command::new(path);
        if let Some(p) = params {
            for arg in p.split_whitespace() {
                cmd.arg(arg);
            }
        }
        if let Some(dir) = work_dir {
            cmd.current_dir(dir);
        }
        cmd.spawn()
            .map_err(|e| format!("Failed to launch executable: {e}"))?;
        Ok(format!(
            "Launched {}",
            path.file_name().unwrap_or_default().to_string_lossy()
        ))
    }
}

pub fn sanitize_release_title(raw: &str) -> String {
    // Strip bracketed or parenthesized tags like [FitGirl Repack], (DODI), [Multi14], (2024)
    let mut cleaned = String::with_capacity(raw.len());
    let mut depth_sq = 0usize;
    let mut depth_paren = 0usize;
    for ch in raw.chars() {
        match ch {
            '[' => depth_sq += 1,
            ']' => depth_sq = depth_sq.saturating_sub(1),
            '(' => depth_paren += 1,
            ')' => depth_paren = depth_paren.saturating_sub(1),
            _ if depth_sq == 0 && depth_paren == 0 => cleaned.push(ch),
            _ => {}
        }
    }
    let noise = [
        "fitgirl",
        "dodi",
        "elamigos",
        "codex",
        "empress",
        "rune",
        "tenoke",
        "goldberg",
        "skidrow",
        "reloaded",
        "plaza",
        "cpy",
        "flt",
        "razor1911",
        "steamrip",
        "ovagames",
        "repack",
        "repacks",
        "cracked",
        "crack",
        "portable",
        "unlocked",
        "full",
        "build",
        "hotfix",
        "update",
        "multi",
        "win64",
        "x64",
        "setup",
        "game",
    ];
    // Remove dotted version segments like v1.0.3095 or 1.41.2 before splitting punctuation
    let pre_cleaned: Vec<&str> = cleaned
        .split_whitespace()
        .filter(|w| {
            let lw = w.to_ascii_lowercase();
            let core = lw.trim_start_matches(['v', 'b']);
            let is_dotted_version = core.contains('.')
                && core.chars().all(|c| c.is_ascii_digit() || c == '.');
            !is_dotted_version
        })
        .collect();
    let pre_joined = pre_cleaned.join(" ");
    let tokens: Vec<String> = pre_joined
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter_map(|tok| {
            let t = tok.trim();
            if t.is_empty() {
                return None;
            }
            let lower = t.to_ascii_lowercase();
            if noise.contains(&lower.as_str()) {
                return None;
            }
            // Drop version tokens like v1, v103, b12345, or 4-digit build/year numbers >= 1990
            if (lower.starts_with('v') || lower.starts_with('b'))
                && lower.len() >= 2
                && lower[1..].chars().all(|c| c.is_ascii_digit())
            {
                return None;
            }
            if lower.len() >= 4
                && lower.chars().all(|c| c.is_ascii_digit())
                && lower != "2077"
                && lower != "2042"
                && lower != "1942"
            {
                return None;
            }
            Some(t.to_string())
        })
        .collect();
    if tokens.is_empty() {
        raw.trim().to_string()
    } else {
        tokens.join(" ")
    }
}

fn match_exe_stem_to_catalog_query(exe_stem: &str) -> Option<&'static str> {
    let key: String = exe_stem
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect();
    match key.as_str() {
        "gta5" | "gtav" | "playgtav" | "gtavlauncher" | "gta5enhanced" => Some("Grand Theft Auto V"),
        "gtasa" | "sanandreas" => Some("Grand Theft Auto: San Andreas"),
        "rdr2" | "playrdr2" => Some("Red Dead Redemption 2"),
        "cyberpunk2077" => Some("Cyberpunk 2077"),
        "eldenring" => Some("Elden Ring"),
        "witcher3" => Some("The Witcher 3: Wild Hunt"),
        "sekiro" => Some("Sekiro: Shadows Die Twice"),
        "forzahorizon5" => Some("Forza Horizon 5"),
        "forzahorizon4" => Some("Forza Horizon 4"),
        "haloinfinite" => Some("Halo Infinite"),
        "cs2" => Some("Counter-Strike 2"),
        "valorant" | "valorantwin64shipping" => Some("VALORANT"),
        "rocketleague" => Some("Rocket League"),
        "fortniteclientwin64shipping" | "fortnite" => Some("Fortnite"),
        "genshinimpact" | "yuanshen" => Some("Genshin Impact"),
        "starrail" => Some("Honkai: Star Rail"),
        "bg3" | "bg3dx11" => Some("Baldur's Gate 3"),
        "hogwartslegacy" => Some("Hogwarts Legacy"),
        "spiderman" | "spidermanremastered" => Some("Marvel's Spider-Man Remastered"),
        "milesmorales" => Some("Marvel's Spider-Man: Miles Morales"),
        "ghostoftsushima" => Some("Ghost of Tsushima"),
        "gow" | "godofwar" => Some("God of War"),
        "gowr" | "godofwarragnarok" => Some("God of War Ragnarok"),
        "b1win64shipping" | "blackmythwukong" => Some("Black Myth: Wukong"),
        "palworld" | "palworldwin64shipping" => Some("Palworld"),
        "re4" => Some("Resident Evil 4"),
        "streetfighter6" => Some("Street Fighter 6"),
        "polariswin64shipping" | "tekken8" => Some("TEKKEN 8"),
        "starfield" => Some("Starfield"),
        "skyrimse" | "tesv" => Some("The Elder Scrolls V: Skyrim"),
        "fallout4" => Some("Fallout 4"),
        "doometernalx64vk" | "doometernal" => Some("DOOM Eternal"),
        "r5apex" => Some("Apex Legends"),
        "rainbowsix" | "rainbowsixvulkan" => Some("Tom Clancy's Rainbow Six Siege"),
        "helldivers2" => Some("HELLDIVERS 2"),
        "armoredcore6" => Some("ARMORED CORE VI FIRES OF RUBICON"),
        "monsterhunterworld" => Some("Monster Hunter: World"),
        "hollowknight" => Some("Hollow Knight"),
        "hades" => Some("Hades"),
        "darksoulsiii" => Some("Dark Souls III"),
        "tloui" | "tlou1" => Some("The Last of Us Part I"),
        "acvalhalla" => Some("Assassin's Creed Valhalla"),
        "acodyssey" => Some("Assassin's Creed Odyssey"),
        "acmirage" => Some("Assassin's Creed Mirage"),
        "fc24" | "fc25" => Some("EA SPORTS FC 24"),
        "nfsunbound" => Some("Need for Speed Unbound"),
        "needforspeedheat" => Some("Need for Speed Heat"),
        "dmc5" | "devilmaycry5" => Some("Devil May Cry 5"),
        "liesofp" | "lopwin64shipping" => Some("Lies of P"),
        "beamngdrive" => Some("BeamNG.drive"),
        "eurotrucks2" => Some("Euro Truck Simulator 2"),
        _ => None,
    }
}

fn cross_platform_file_stem(path: &str) -> Option<&str> {
    let fname = path.trim().rsplit(['/', '\\']).next()?.trim();
    if fname.is_empty() {
        return None;
    }
    Some(match fname.rsplit_once('.') {
        Some((stem, _)) if !stem.is_empty() => stem,
        _ => fname,
    })
}

fn genre_to_profile_and_accent(genre: &str) -> (&'static str, &'static str) {
    let g = genre.to_ascii_lowercase();
    if g.contains("shoot") || g.contains("fps") {
        ("FPS Precision", "#EF4444")
    } else if g.contains("rac") || g.contains("driv") {
        ("Racing Linear", "#F59E0B")
    } else if g.contains("fight") {
        ("Fighting Fast", "#EC4899")
    } else if g.contains("sport") {
        ("Sports Responsive", "#22C55E")
    } else if g.contains("role") || g.contains("rpg") {
        ("RPG Balanced", "#A855F7")
    } else if g.contains("plat") || g.contains("metroid") {
        ("Platformer Tight", "#38BDF8")
    } else {
        ("Default Auto-Switch", "#3D8BFF")
    }
}

fn enrich_with_catalog(
    id: String,
    raw_title: String,
    platform: &str,
    install_dir: String,
    launch_uri: String,
    exe_path: Option<String>,
) -> GameEntry {
    let cleaned_title = sanitize_release_title(&raw_title);
    let direct_match = fuzzy_match_game(&cleaned_title).or_else(|| fuzzy_match_game(&raw_title));

    let exe_match = if direct_match.is_none() {
        exe_path
            .as_deref()
            .and_then(cross_platform_file_stem)
            .and_then(|stem| {
                if let Some(mapped) = match_exe_stem_to_catalog_query(stem) {
                    fuzzy_match_game(mapped)
                } else {
                    fuzzy_match_game(&sanitize_release_title(stem)).filter(|(_, s)| *s >= 0.85)
                }
            })
    } else {
        None
    };

    if let Some((matched, _score)) = direct_match.or(exe_match) {
        GameEntry {
            id,
            title: matched.title,
            platform: platform.to_string(),
            install_dir,
            profile_name: matched.recommended_profile,
            genre: matched.genre,
            accent_hex: matched.accent_hex,
            matched_catalog_id: Some(matched.id),
            launch_uri,
            exe_path,
            cover_data_uri: None,
            hero_data_uri: None,
            logo_data_uri: None,
        }
    } else if let Some(lb) = crate::gamedb::lookup_launchbox_local(&cleaned_title)
        .or_else(|| crate::gamedb::lookup_launchbox_local(&raw_title))
    {
        let (profile_name, accent_hex) = genre_to_profile_and_accent(&lb.genre);
        GameEntry {
            id,
            title: lb.title,
            platform: platform.to_string(),
            install_dir,
            profile_name: profile_name.into(),
            genre: lb.genre,
            accent_hex: accent_hex.into(),
            matched_catalog_id: Some(format!("lb-{}", lb.external_id)),
            launch_uri,
            exe_path,
            cover_data_uri: None,
            hero_data_uri: None,
            logo_data_uri: None,
        }
    } else {
        GameEntry {
            id,
            title: if cleaned_title.len() >= 2 { cleaned_title } else { raw_title },
            platform: platform.to_string(),
            install_dir,
            profile_name: "Default Auto-Switch".into(),
            genre: "PC Title".into(),
            accent_hex: "#3D8BFF".into(),
            matched_catalog_id: None,
            launch_uri,
            exe_path,
            cover_data_uri: None,
            hero_data_uri: None,
            logo_data_uri: None,
        }
    }
}

fn compact_game_key(input: &str) -> String {
    input
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

fn push_unique_game(
    games: &mut Vec<GameEntry>,
    seen_keys: &mut HashSet<String>,
    seen_dirs: &mut HashSet<String>,
    entry: GameEntry,
) {
    let key = entry
        .matched_catalog_id
        .clone()
        .unwrap_or_else(|| compact_game_key(&entry.title));
    let dir_key = entry
        .install_dir
        .trim_end_matches(['\\', '/'])
        .to_ascii_lowercase();
    if !dir_key.is_empty() && seen_dirs.contains(&dir_key) {
        return;
    }
    if seen_keys.insert(key) {
        if !dir_key.is_empty() {
            seen_dirs.insert(dir_key);
        }
        games.push(entry);
    }
}

/// Scans locally installed games across Steam, Epic, HoYoPlay, Xbox, EA, Ubisoft, GOG, Riot,
/// Roblox, repacks, and catalog-matched folders on all drives, hydrating real local artwork and `.exe` icons.
pub fn scan_installed_games(limit: usize) -> Vec<GameEntry> {
    let mut games: Vec<GameEntry> = Vec::new();
    let mut seen_keys = HashSet::new();
    let mut seen_dirs = HashSet::new();
    let steam_root = find_steam_root();
    let steam_cache = steam_root
        .as_ref()
        .map(|r| r.join("appcache").join("librarycache"));

    // 1. Steam library manifests + real local librarycache artwork + loose steamapps/common titles
    let steam_paths = steam_library_paths(steam_root.as_deref());
    for steamapps in &steam_paths {
        if let Ok(entries) = fs::read_dir(steamapps) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with("appmanifest_") && name.ends_with(".acf") {
                    if let Ok(content) = fs::read_to_string(entry.path()) {
                        if let Some((appid, title, installdir)) = parse_steam_acf_full(&content) {
                            let full_dir = installdir
                                .map(|d| steamapps.join("common").join(d))
                                .unwrap_or_else(|| steamapps.clone());
                            let exe = best_exe_in_dir(&full_dir, 4)
                                .map(|p| p.to_string_lossy().to_string());
                            let mut enriched = enrich_with_catalog(
                                format!("steam-{appid}"),
                                title,
                                "Steam",
                                full_dir.to_string_lossy().to_string(),
                                format!("steam://rungameid/{appid}"),
                                exe,
                            );

                            if let Some(cache) = steam_cache.as_deref() {
                                hydrate_steam_game_art(&mut enriched, cache, &appid);
                            }

                            push_unique_game(&mut games, &mut seen_keys, &mut seen_dirs, enriched);
                        }
                    }
                }
            }
        }
        // Inspect steamapps/common for non-manifest or portable Steam titles that have a real game .exe
        let common_dir = steamapps.join("common");
        if let Ok(subfolders) = fs::read_dir(&common_dir) {
            for folder in subfolders.flatten() {
                if !folder.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                    continue;
                }
                let raw_name = folder.file_name().to_string_lossy().to_string();
                if is_ignored_steam_app(&raw_name)
                    || raw_name.eq_ignore_ascii_case("Steamworks Shared")
                    || raw_name.eq_ignore_ascii_case("Steam Controller Configs")
                {
                    continue;
                }
                let Some(exe_pb) = best_exe_in_dir(&folder.path(), 4) else {
                    continue;
                };
                let exe_str = exe_pb.to_string_lossy().to_string();
                let enriched = enrich_with_catalog(
                    format!("steamdir-{}", fnv1a_hex(&exe_str)),
                    raw_name,
                    "Steam",
                    folder.path().to_string_lossy().to_string(),
                    exe_str.clone(),
                    Some(exe_str),
                );
                push_unique_game(&mut games, &mut seen_keys, &mut seen_dirs, enriched);
            }
        }
    }

    // 2. Epic Games manifests (system ProgramData + per-user LocalAppData)
    let mut epic_manifest_dirs = vec![PathBuf::from(
        r"C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests",
    )];
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        epic_manifest_dirs.push(
            PathBuf::from(&local)
                .join("EpicGamesLauncher")
                .join("Data")
                .join("Manifests"),
        );
    }
    for epic_dir in epic_manifest_dirs {
        if let Ok(entries) = fs::read_dir(&epic_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) == Some("item") {
                    if let Ok(content) = fs::read_to_string(&path) {
                        if let Some((app_name, title, install_dir, launch_rel)) =
                            parse_epic_manifest_full(&content)
                        {
                            if !Path::new(&install_dir).is_dir() {
                                continue;
                            }
                            let exe = launch_rel
                                .map(|r| Path::new(&install_dir).join(r))
                                .filter(|p| p.is_file())
                                .or_else(|| best_exe_in_dir(Path::new(&install_dir), 4))
                                .map(|p| p.to_string_lossy().to_string());
                            let enriched = enrich_with_catalog(
                                format!("epic-{app_name}"),
                                title,
                                "Epic Games",
                                install_dir,
                                format!("com.epicgames.launcher://apps/{app_name}?action=launch&silent=true"),
                                exe,
                            );
                            push_unique_game(&mut games, &mut seen_keys, &mut seen_dirs, enriched);
                        }
                    }
                }
            }
        }
    }

    // 2b. Riot Games (RiotClientInstalls.json)
    let riot_installs_path = Path::new(r"C:\ProgramData\Riot Games\RiotClientInstalls.json");
    if let Ok(content) = fs::read_to_string(riot_installs_path) {
        for (title, install_dir, client_exe) in parse_riot_client_installs(&content) {
            if !install_dir.is_dir() {
                continue;
            }
            let exe = best_exe_in_dir(&install_dir, 4).map(|p| p.to_string_lossy().to_string());
            let launch = if let (Some(rc), Some(slug)) = (
                client_exe.as_deref().filter(|p| Path::new(p).is_file()),
                riot_product_slug(&title).or_else(|| riot_product_slug(&install_dir.to_string_lossy())),
            ) {
                format!("\"{rc}\" --launch-product={slug} --launch-patchline=live")
            } else {
                exe.clone()
                    .unwrap_or_else(|| install_dir.to_string_lossy().to_string())
            };
            let enriched = enrich_with_catalog(
                format!("riot-{}", fnv1a_hex(&install_dir.to_string_lossy())),
                title,
                "Riot",
                install_dir.to_string_lossy().to_string(),
                launch,
                exe,
            );
            push_unique_game(&mut games, &mut seen_keys, &mut seen_dirs, enriched);
        }
    }

    // 3. Known launcher & standalone folders (HoYoPlay, Epic Games, Riot Games, Xbox, EA, Ubisoft, GOG, DODI/FitGirl Repacks, Games)
    let mut scan_roots: Vec<(PathBuf, &str)> = vec![
        (PathBuf::from(r"C:\Program Files\HoYoPlay\games"), "HoYoPlay"),
        (PathBuf::from(r"C:\Program Files\Epic Games"), "Epic Games"),
        (PathBuf::from(r"C:\Program Files (x86)\Epic Games"), "Epic Games"),
        (PathBuf::from(r"C:\Program Files\EA Games"), "EA"),
        (
            PathBuf::from(r"C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games"),
            "Ubisoft",
        ),
        (PathBuf::from(r"C:\Program Files (x86)\GOG Galaxy\Games"), "GOG"),
        (PathBuf::from(r"C:\Program Files (x86)\DODI-Repacks"), "Repack"),
        (PathBuf::from(r"C:\Program Files\DODI-Repacks"), "Repack"),
    ];
    if let Ok(user_profile) = std::env::var("USERPROFILE") {
        let up = PathBuf::from(&user_profile);
        scan_roots.push((up.join("Epic Games"), "Epic Games"));
        scan_roots.push((up.join("Games"), "Local"));
        scan_roots.push((up.join("Desktop").join("Games"), "Local"));
        scan_roots.push((up.join("Downloads").join("Games"), "Local"));
        scan_roots.push((up.join("Downloads").join("Repacks"), "Standalone"));
    }
    for drive in 'C'..='Z' {
        let root_str = format!(r"{drive}:\");
        if !Path::new(&root_str).is_dir() {
            continue;
        }
        scan_roots.push((PathBuf::from(format!(r"{drive}:\Riot Games")), "Riot"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\Epic Games")), "Epic Games"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\XboxGames")), "Xbox"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\HoYoPlay\games")), "HoYoPlay"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\Games")), "Local"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\PC Games")), "Local"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\Standalone Games")), "Standalone"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\GOG Games")), "GOG"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\DODI-Repacks")), "Standalone"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\FitGirl Repacks")), "Standalone"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\ElAmigos")), "Standalone"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\SteamRip")), "Standalone"));
        scan_roots.push((PathBuf::from(format!(r"{drive}:\Repacks")), "Standalone"));
    }

    let added = load_added_store();
    for f in &added.folders {
        scan_roots.push((PathBuf::from(f), "Folder"));
    }

    let mut visited_roots = HashSet::new();
    for (root, platform) in scan_roots {
        if !root.is_dir() {
            continue;
        }
        let norm_root = root.to_string_lossy().to_ascii_lowercase();
        if !visited_roots.insert(norm_root) {
            continue;
        }
        if let Ok(subfolders) = fs::read_dir(&root) {
            for folder in subfolders.flatten() {
                let fpath = folder.path();
                if folder.file_type().map(|t| t.is_file()).unwrap_or(false) {
                    if fpath
                        .extension()
                        .and_then(|e| e.to_str())
                        .map(|e| e.eq_ignore_ascii_case("url"))
                        .unwrap_or(false)
                    {
                        if let Ok(text) = fs::read_to_string(&fpath) {
                            if let Some((url, icon_file)) = parse_windows_url_shortcut(&text) {
                                let icon_exists = icon_file
                                    .as_deref()
                                    .map(|p| Path::new(p).is_file())
                                    .unwrap_or(false);
                                if icon_exists {
                                    let stem = fpath
                                        .file_stem()
                                        .and_then(|s| s.to_str())
                                        .unwrap_or("Game")
                                        .trim_end_matches(['®', '™'])
                                        .trim()
                                        .to_string();
                                    let shortcut_platform = if url.starts_with("com.epicgames.launcher://") {
                                        "Epic Games"
                                    } else if url.starts_with("steam://") {
                                        "Steam"
                                    } else {
                                        platform
                                    };
                                    let install_dir = icon_file
                                        .as_deref()
                                        .and_then(|p| Path::new(p).parent())
                                        .map(|d| d.to_string_lossy().to_string())
                                        .unwrap_or_default();
                                    let enriched = enrich_with_catalog(
                                        format!("url-{}", fnv1a_hex(&url)),
                                        stem,
                                        shortcut_platform,
                                        install_dir,
                                        url,
                                        icon_file,
                                    );
                                    push_unique_game(&mut games, &mut seen_keys, &mut seen_dirs, enriched);
                                }
                            }
                        }
                    }
                    continue;
                }
                if !folder.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                    continue;
                }
                let raw_name = folder.file_name().to_string_lossy().to_string();
                if raw_name.eq_ignore_ascii_case("Riot Client")
                    || raw_name.eq_ignore_ascii_case("HYP")
                    || raw_name.eq_ignore_ascii_case("GameSave")
                    || raw_name.eq_ignore_ascii_case("DirectX")
                    || raw_name.eq_ignore_ascii_case("Launcher")
                {
                    continue;
                }
                let clean_name = raw_name
                    .trim_end_matches(" game")
                    .trim_end_matches(" Game")
                    .trim()
                    .to_string();
                let Some(exe_pb) = best_exe_in_dir(&fpath, 4) else {
                    continue;
                };
                let exe_str = exe_pb.to_string_lossy().to_string();
                let enriched = enrich_with_catalog(
                    format!("dir-{}", fnv1a_hex(&exe_str)),
                    clean_name,
                    platform,
                    fpath.to_string_lossy().to_string(),
                    exe_str.clone(),
                    Some(exe_str),
                );
                push_unique_game(&mut games, &mut seen_keys, &mut seen_dirs, enriched);
            }
        }
    }

    // 3b. Roblox player installation check
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let roblox_vers = PathBuf::from(&local_app_data).join("Roblox").join("Versions");
        if let Ok(entries) = fs::read_dir(&roblox_vers) {
            for entry in entries.flatten() {
                let candidate = entry.path().join("RobloxPlayerBeta.exe");
                if candidate.is_file() {
                    let exe_str = candidate.to_string_lossy().to_string();
                    let launch_str = format!("\"{exe_str}\" --app");
                    let enriched = enrich_with_catalog(
                        format!("roblox-{}", fnv1a_hex(&exe_str)),
                        "Roblox".into(),
                        "Roblox",
                        entry.path().to_string_lossy().to_string(),
                        launch_str,
                        Some(exe_str),
                    );
                    push_unique_game(&mut games, &mut seen_keys, &mut seen_dirs, enriched);
                    break;
                }
            }
        }
    }

    // 3c. Broad Catalog-Matched Drive Sweep across C:\..Z:\ + Desktop/Downloads (catches cracked/portable/custom
    // folders matching the embedded catalog by sanitized folder name OR primary game .exe name)
    let mut broad_parents: Vec<PathBuf> = vec![
        PathBuf::from(r"C:\Program Files"),
        PathBuf::from(r"C:\Program Files (x86)"),
    ];
    if let Ok(user_profile) = std::env::var("USERPROFILE") {
        let up = PathBuf::from(&user_profile);
        broad_parents.push(up.join("Desktop"));
        broad_parents.push(up.join("Downloads"));
        broad_parents.push(up.join("Documents"));
    }
    for drive in 'C'..='Z' {
        let d = PathBuf::from(format!(r"{drive}:\"));
        if d.is_dir() {
            broad_parents.push(d);
        }
    }
    for parent in broad_parents {
        let Ok(entries) = fs::read_dir(&parent) else {
            continue;
        };
        for entry in entries.flatten() {
            if !entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                continue;
            }
            let dir_name = entry.file_name().to_string_lossy().to_string();
            if dir_name.starts_with('.') || dir_name.starts_with('$') || is_skipped_system_root_dir(&dir_name) {
                continue;
            }
            let sanitized_dir = sanitize_release_title(&dir_name);
            let folder_match = fuzzy_match_game(&sanitized_dir)
                .filter(|(_, s)| *s >= 0.84)
                .or_else(|| fuzzy_match_game(&dir_name).filter(|(_, s)| *s >= 0.86));

            if let Some((matched, _score)) = folder_match {
                if let Some(exe_pb) = best_exe_in_dir(&entry.path(), 4) {
                    let exe_str = exe_pb.to_string_lossy().to_string();
                    push_unique_game(
                        &mut games,
                        &mut seen_keys,
                        &mut seen_dirs,
                        GameEntry {
                            id: format!("scan-{}", fnv1a_hex(&exe_str)),
                            title: matched.title,
                            platform: "Standalone".into(),
                            install_dir: entry.path().to_string_lossy().to_string(),
                            profile_name: matched.recommended_profile,
                            genre: matched.genre,
                            accent_hex: matched.accent_hex,
                            matched_catalog_id: Some(matched.id),
                            launch_uri: exe_str.clone(),
                            exe_path: Some(exe_str),
                            cover_data_uri: None,
                            hero_data_uri: None,
                            logo_data_uri: None,
                        },
                    );
                }
            } else if let Some(exe_pb) = best_exe_in_dir(&entry.path(), 3) {
                // Fallback 1: catch standalone/cracked folders whose folder name is generic (e.g. "Rockstar_Backup")
                // by matching the primary .exe stem against known game executables (e.g. GTA5.exe -> Grand Theft Auto V)
                let mut matched_by_stem = false;
                if let Some(stem) = exe_pb.file_stem().and_then(|s| s.to_str()) {
                    if let Some(mapped_title) = match_exe_stem_to_catalog_query(stem) {
                        if let Some((matched, _)) = fuzzy_match_game(mapped_title) {
                            let exe_str = exe_pb.to_string_lossy().to_string();
                            push_unique_game(
                                &mut games,
                                &mut seen_keys,
                                &mut seen_dirs,
                                GameEntry {
                                    id: format!("scan-{}", fnv1a_hex(&exe_str)),
                                    title: matched.title,
                                    platform: "Standalone".into(),
                                    install_dir: entry.path().to_string_lossy().to_string(),
                                    profile_name: matched.recommended_profile,
                                    genre: matched.genre,
                                    accent_hex: matched.accent_hex,
                                    matched_catalog_id: Some(matched.id),
                                    launch_uri: exe_str.clone(),
                                    exe_path: Some(exe_str),
                                    cover_data_uri: None,
                                    hero_data_uri: None,
                                    logo_data_uri: None,
                                },
                            );
                            matched_by_stem = true;
                        }
                    }
                }
                // Fallback 2: direct game-file discovery (Unity, Unreal, Steamworks, EOS, Godot, RPG Maker, Ren'Py)
                if !matched_by_stem && has_game_engine_signature(&entry.path()) {
                    let exe_str = exe_pb.to_string_lossy().to_string();
                    let display = if sanitized_dir.len() >= 2 {
                        sanitized_dir
                    } else {
                        dir_name
                    };
                    let enriched = enrich_with_catalog(
                        format!("gamefile-{}", fnv1a_hex(&exe_str)),
                        display,
                        "Standalone",
                        entry.path().to_string_lossy().to_string(),
                        exe_str.clone(),
                        Some(exe_str),
                    );
                    push_unique_game(&mut games, &mut seen_keys, &mut seen_dirs, enriched);
                }
            }
        }
    }

    // 4. User-added individual executables
    for exe in added.exes {
        let p = PathBuf::from(&exe);
        if !p.is_file() {
            continue;
        }
        let title = p
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Game")
            .to_string();
        let dir = p
            .parent()
            .map(|d| d.to_string_lossy().to_string())
            .unwrap_or_default();
        let enriched = enrich_with_catalog(
            format!("exe-{}", fnv1a_hex(&exe)),
            title,
            "Added",
            dir,
            exe.clone(),
            Some(exe),
        );
        push_unique_game(&mut games, &mut seen_keys, &mut seen_dirs, enriched);
    }

    games.sort_by(|a, b| a.title.to_ascii_lowercase().cmp(&b.title.to_ascii_lowercase()));
    games.truncate(limit);

    // 5. Batch-extract real .exe icons as portrait fallback ONLY (NEVER overwrite logo_data_uri
    // with small square .exe icons so Games Home hero titles stay crisp high-res wordmarks/type)
    let cache = icon_cache_dir();
    let mut icon_jobs: Vec<(PathBuf, PathBuf)> = Vec::new();
    let mut idx_to_png: HashMap<usize, PathBuf> = HashMap::new();
    for (idx, g) in games.iter().enumerate() {
        if g.cover_data_uri.is_some() {
            continue;
        }
        if let Some(exe) = g.exe_path.as_ref() {
            let exe_pb = PathBuf::from(exe);
            if exe_pb.is_file() {
                let png = cache.join(format!("exe-{}.png", fnv1a_hex(exe)));
                icon_jobs.push((exe_pb, png.clone()));
                idx_to_png.insert(idx, png);
            }
        }
    }
    batch_extract_exe_icons(&icon_jobs);
    for (idx, png) in idx_to_png {
        if let Some(uri) = file_to_data_uri(&png, 800_000) {
            if games[idx].cover_data_uri.is_none() {
                games[idx].cover_data_uri = Some(uri);
            }
        }
    }

    save_cached_games(&games);
    games
}

fn games_cache_path() -> PathBuf {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let dir = PathBuf::from(local_app_data).join("Voltgeist");
        let _ = fs::create_dir_all(&dir);
        return dir.join("games-cache.json");
    }
    if let Ok(xdg) = std::env::var("XDG_CACHE_HOME") {
        let dir = PathBuf::from(xdg).join("voltgeist");
        let _ = fs::create_dir_all(&dir);
        return dir.join("games-cache.json");
    }
    if let Ok(home) = std::env::var("HOME") {
        let dir = PathBuf::from(home).join(".cache").join("voltgeist");
        let _ = fs::create_dir_all(&dir);
        return dir.join("games-cache.json");
    }
    std::env::temp_dir().join("Voltgeist").join("games-cache.json")
}

/// Loads previously discovered games instantaneously and immediately hydrates local Steam
/// `librarycache` covers, heroes, and wordmark logos so Frame 0 never renders missing tiles.
pub fn load_cached_games_fast() -> Vec<GameEntry> {
    let path = games_cache_path();
    let mut games: Vec<GameEntry> = fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Vec<GameEntry>>(&raw).ok())
        .unwrap_or_default();

    if let Some(steam_root) = find_steam_root() {
        let steam_cache = steam_root.join("appcache").join("librarycache");
        if steam_cache.is_dir() {
            for g in &mut games {
                let appid = g
                    .id
                    .strip_prefix("steam-")
                    .filter(|id| !id.is_empty() && id.chars().all(|c| c.is_ascii_digit()))
                    .map(str::to_string);
                if let Some(appid) = appid {
                    hydrate_steam_game_art(g, &steam_cache, &appid);
                }
            }
        }
    }
    games
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ResolvedGameArt {
    pub appid: Option<String>,
    pub portrait_url: Option<String>,
    pub header_url: Option<String>,
    pub hero_url: Option<String>,
    pub logo_url: Option<String>,
    #[serde(default)]
    pub hero_urls: Vec<String>,
    #[serde(default)]
    pub wallpapers: Vec<crate::artwork::GameWallpaperItem>,
    #[serde(default)]
    pub update_fingerprint: String,
    #[serde(default)]
    pub update_title: Option<String>,
    #[serde(default)]
    pub has_fresh_update: bool,
}

/// Resolves official hashed Steam Storefront cover/header artwork and up to 10 update-aware
/// wallpapers for any Steam AppID or PC game title via the unified artwork pool engine.
pub fn resolve_steam_store_art(appid: Option<&str>, title: &str) -> ResolvedGameArt {
    let pool = crate::artwork::resolve_game_art_pool(appid, title, None, None, None, false);
    let hero_urls: Vec<String> = pool.wallpapers.iter().map(|w| w.url.clone()).collect();
    let first_hero = hero_urls.first().cloned();
    ResolvedGameArt {
        appid: pool.appid,
        portrait_url: pool.icon_url,
        header_url: pool.header_url,
        hero_url: first_hero,
        logo_url: pool.logo_url,
        hero_urls,
        wallpapers: pool.wallpapers,
        update_fingerprint: pool.update_fingerprint,
        update_title: pool.update_title,
        has_fresh_update: pool.has_fresh_update,
    }
}

pub fn save_cached_games(games: &[GameEntry]) {
    let light: Vec<GameEntry> = games
        .iter()
        .map(|g| GameEntry {
            id: g.id.clone(),
            title: g.title.clone(),
            platform: g.platform.clone(),
            install_dir: g.install_dir.clone(),
            profile_name: g.profile_name.clone(),
            genre: g.genre.clone(),
            accent_hex: g.accent_hex.clone(),
            matched_catalog_id: g.matched_catalog_id.clone(),
            launch_uri: g.launch_uri.clone(),
            exe_path: g.exe_path.clone(),
            cover_data_uri: None,
            hero_data_uri: None,
            logo_data_uri: None,
        })
        .collect();
    if let Ok(json) = serde_json::to_string(&light) {
        let _ = fs::write(games_cache_path(), json);
    }
}

pub fn icon_cache_dir() -> PathBuf {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let dir = PathBuf::from(local_app_data).join("Voltgeist").join("game-icons");
        let _ = fs::create_dir_all(&dir);
        return dir;
    }
    std::env::temp_dir().join("Voltgeist").join("game-icons")
}

pub fn list_cached_game_icons() -> Vec<String> {
    let dir = icon_cache_dir();
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut files: Vec<String> = entries
        .flatten()
        .filter_map(|entry| entry.file_name().to_str().map(|s| s.to_string()))
        .collect();
    files.sort();
    files
}

pub fn search_and_add_game_match(query: &str) -> Option<GameEntry> {
    if let Some((matched, _score)) = fuzzy_match_game(query) {
        return Some(GameEntry {
            id: format!("cat-{}", matched.id),
            title: matched.title,
            platform: "Library Match".into(),
            install_dir: String::new(),
            profile_name: matched.recommended_profile,
            genre: matched.genre,
            accent_hex: matched.accent_hex,
            matched_catalog_id: Some(matched.id),
            launch_uri: String::new(),
            exe_path: None,
            cover_data_uri: None,
            hero_data_uri: None,
            logo_data_uri: None,
        });
    }
    if let Some(lb) = crate::gamedb::lookup_launchbox_local(query) {
        let (profile_name, accent_hex) = genre_to_profile_and_accent(&lb.genre);
        return Some(GameEntry {
            id: format!("lb-{}", lb.external_id),
            title: lb.title,
            platform: format!("LaunchBox · {}", lb.platform),
            install_dir: String::new(),
            profile_name: profile_name.into(),
            genre: lb.genre,
            accent_hex: accent_hex.into(),
            matched_catalog_id: Some(format!("lb-{}", lb.external_id)),
            launch_uri: String::new(),
            exe_path: None,
            cover_data_uri: None,
            hero_data_uri: None,
            logo_data_uri: None,
        });
    }
    if let Some(steam_hit) = crate::gamedb::query_steam_store_search(query, 1).into_iter().next() {
        return Some(GameEntry {
            id: format!("steam-{}", steam_hit.external_id),
            title: steam_hit.title,
            platform: "Steam".into(),
            install_dir: String::new(),
            profile_name: "Default Auto-Switch".into(),
            genre: steam_hit.genre,
            accent_hex: "#3D8BFF".into(),
            matched_catalog_id: None,
            launch_uri: format!("steam://rungameid/{}", steam_hit.external_id),
            exe_path: None,
            cover_data_uri: None,
            hero_data_uri: None,
            logo_data_uri: None,
        });
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_steam_acf_and_skips_redist() {
        let acf = r#"
        "AppState"
        {
            "appid" "1245620"
            "name"  "ELDEN RING"
            "installdir" "ELDEN RING"
        }"#;
        assert_eq!(
            parse_steam_acf(acf),
            Some(("1245620".into(), "ELDEN RING".into()))
        );

        let redist = r#"
        "AppState"
        {
            "appid" "228980"
            "name"  "Steamworks Common Redistributables"
        }"#;
        assert_eq!(parse_steam_acf(redist), None);
    }

    #[test]
    fn parses_epic_manifest_json() {
        let json = r#"{"AppName":"Sugar","DisplayName":"Rocket League","InstallLocation":"D:\\Games\\RocketLeague"}"#;
        assert_eq!(
            parse_epic_manifest(json),
            Some((
                "Sugar".into(),
                "Rocket League".into(),
                r"D:\Games\RocketLeague".into()
            ))
        );
    }

    #[test]
    fn search_and_add_resolves_short_names_without_800_label() {
        let entry = search_and_add_game_match("fh5").expect("matches Forza Horizon 5");
        assert_eq!(entry.title, "Forza Horizon 5");
        assert_eq!(entry.genre, "Racing");
        assert!(!entry.platform.contains("800"));
    }

    #[test]
    fn parses_riot_client_installs_and_windows_url_shortcuts() {
        let riot_json = r#"{
            "associated_client": {
                "C:/Riot Games/VALORANT/live/": "C:/Riot Games/Riot Client/RiotClientServices.exe"
            }
        }"#;
        let riot = parse_riot_client_installs(riot_json);
        assert_eq!(riot.len(), 1);
        assert_eq!(riot[0].0, "VALORANT");

        let url_text = "[InternetShortcut]\nURL=com.epicgames.launcher://apps/fn:Fortnite?action=launch\nIconFile=C:\\Users\\test\\Epic Games\\Fortnite\\Fortnite.exe\n";
        let (url, icon) = parse_windows_url_shortcut(url_text).unwrap();
        assert!(url.starts_with("com.epicgames.launcher://"));
        assert!(icon.unwrap().ends_with("Fortnite.exe"));
    }

    #[test]
    fn live_scan_smoke_has_no_duplicates() {
        let games = scan_installed_games(128);
        let mut keys = HashSet::new();
        for g in &games {
            let k = compact_game_key(&g.title);
            assert!(keys.insert(k), "duplicate game detected: {}", g.title);
            eprintln!("GAME: {} | {} | cover={}", g.title, g.platform, g.cover_data_uri.is_some());
        }
    }

    #[test]
    fn base64_encodes_rfc4648_vectors() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn sanitizes_cracked_and_repack_titles_and_matches_exe_stems() {
        let cleaned = sanitize_release_title("Grand Theft Auto V [FitGirl Repack] v1.0.3095");
        assert_eq!(cleaned, "Grand Theft Auto V");
        let enriched = enrich_with_catalog(
            "test-gta".into(),
            "Grand Theft Auto V [FitGirl Repack] (DODI) v1.0.3095".into(),
            "Standalone",
            r"D:\Games\GTA5".into(),
            r"D:\Games\GTA5\GTA5.exe".into(),
            Some(r"D:\Games\GTA5\GTA5.exe".into()),
        );
        assert_eq!(enriched.title, "Grand Theft Auto V");
        assert!(enriched.matched_catalog_id.is_some());
        assert!(enriched.logo_data_uri.is_none());

        let exe_fallback = enrich_with_catalog(
            "test-generic".into(),
            "Backup_Folder_01".into(),
            "Standalone",
            r"D:\Games\Backup_Folder_01".into(),
            r"D:\Games\Backup_Folder_01\GTA5.exe".into(),
            Some(r"D:\Games\Backup_Folder_01\GTA5.exe".into()),
        );
        assert_eq!(exe_fallback.title, "Grand Theft Auto V");
    }

    #[test]
    fn finds_nested_hashed_steam_librarycache_art_and_validates_magic_bytes() {
        let base = std::env::temp_dir().join(format!("x20_steam_art_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let app = base.join("3983810");
        let h_hero = app.join("3048c0ef119bf6a79ee1d99655bd8895567b68f5");
        let h_cap = app.join("9c968643ebf82a59f11141e373f9cebbef9d39db");
        let h_logo = app.join("a2129d585e4e58577d918dacfd69cd90804a48f0");
        fs::create_dir_all(&h_hero).unwrap();
        fs::create_dir_all(&h_cap).unwrap();
        fs::create_dir_all(&h_logo).unwrap();

        let fake_jpg = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, b'J', b'F', b'I', b'F', 0x00, 0x01];
        let fake_png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D];
        fs::write(h_hero.join("library_hero_blur.jpg"), &fake_jpg).unwrap();
        fs::write(h_hero.join("library_hero.jpg"), &fake_jpg).unwrap();
        fs::write(h_cap.join("library_capsule.jpg"), &fake_jpg).unwrap();
        fs::write(h_logo.join("logo.png"), &fake_png).unwrap();
        fs::write(app.join("corrupt.jpg"), b"not an image").unwrap();

        let hero = find_steam_cached_art(&base, "3983810", "library_hero").unwrap();
        assert!(hero.ends_with("library_hero.jpg"), "Must skip library_hero_blur.jpg");
        let cap = find_steam_cached_art(&base, "3983810", "library_capsule").unwrap();
        assert!(cap.ends_with("library_capsule.jpg"));
        let logo = find_steam_cached_art(&base, "3983810", "logo").unwrap();
        assert!(logo.ends_with("logo.png"));

        assert!(file_to_data_uri(&cap, 1_500_000).unwrap().starts_with("data:image/jpeg;base64,"));
        assert!(file_to_data_uri(&logo, 1_500_000).unwrap().starts_with("data:image/png;base64,"));
        assert!(file_to_data_uri(&app.join("corrupt.jpg"), 1_500_000).is_none());

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn resolves_launch_plans_for_direct_exes_riot_roblox_and_quoted_args() {
        let (exe, args, _) = resolve_launch_plan(
            r#""C:\Riot Games\Riot Client\RiotClientServices.exe" --launch-product=valorant --launch-patchline=live"#,
            None,
        );
        assert!(exe.ends_with("RiotClientServices.exe"));
        assert_eq!(
            args.as_deref(),
            Some("--launch-product=valorant --launch-patchline=live")
        );

        let (rb_exe, rb_args, _) = resolve_launch_plan(
            r"C:\Users\test\AppData\Local\Roblox\Versions\version-1\RobloxPlayerBeta.exe",
            None,
        );
        assert!(rb_exe.ends_with("RobloxPlayerBeta.exe"));
        assert_eq!(rb_args.as_deref(), Some("--app"));

        let (steam_uri, steam_args, _) = resolve_launch_plan("steam://rungameid/730", None);
        assert_eq!(steam_uri, "steam://rungameid/730");
        assert!(steam_args.is_none());

        let (direct_exe, direct_args, _) =
            resolve_launch_plan(r"C:\Games\Hades\Hades.exe", Some(r"C:\Games\Hades"));
        assert_eq!(direct_exe, r"C:\Games\Hades\Hades.exe");
        assert!(direct_args.is_none());
    }

    #[test]
    fn detects_real_game_engine_files_and_skips_plain_folders() {
        let base = std::env::temp_dir().join(format!("x20_gamesig_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let unity_dir = base.join("HollowKnight");
        let plain_dir = base.join("RandomNotes");
        fs::create_dir_all(&unity_dir).unwrap();
        fs::create_dir_all(&plain_dir).unwrap();
        fs::write(unity_dir.join("UnityPlayer.dll"), b"MZ").unwrap();
        fs::write(plain_dir.join("notes.txt"), b"hello").unwrap();
        assert!(has_game_engine_signature(&unity_dir));
        assert!(!has_game_engine_signature(&plain_dir));
        let _ = fs::remove_dir_all(&base);
    }
}
