use std::cmp::Ordering;
use std::fs;
use std::path::Path;
use std::process::Command;

use serde::{Deserialize, Serialize};

pub const GITHUB_RELEASES_API: &str =
    "https://api.github.com/repos/AmjadAAYD/voltgeist/releases?per_page=30";
pub const GITHUB_RELEASES_PAGE: &str = "https://github.com/AmjadAAYD/voltgeist/releases";
pub const CURRENT_APP_VERSION: &str = "0.028";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct UpdateRelease {
    pub tag: String,
    pub version: String,
    pub title: String,
    pub page_url: String,
    pub changelog: String,
    pub exe_name: String,
    pub exe_url: String,
    pub exe_size: u64,
    pub sums_url: Option<String>,
    pub published_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub available: Option<UpdateRelease>,
    pub checked_url: String,
    pub status_message: String,
    pub can_self_install: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateInstallResult {
    pub ok: bool,
    pub installed_version: Option<String>,
    pub sha256_verified: bool,
    pub restart_ready: bool,
    pub message: String,
}

/// Pure-Rust FIPS 180-4 SHA-256 digest (lowercase hex).
pub fn sha256_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = data.to_vec();
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    for block in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                block[i * 4],
                block[i * 4 + 1],
                block[i * 4 + 2],
                block[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut hex = String::with_capacity(64);
    for word in h {
        hex.push_str(&format!("{word:08x}"));
    }
    hex
}

pub fn normalize_version(raw: &str) -> String {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    trimmed
        .strip_suffix("-exe")
        .unwrap_or(trimmed)
        .split('+')
        .next()
        .unwrap_or(trimmed)
        .to_string()
}

/// Parses Voltgeist's V0.017+ canonical numbering (`0.027`, `0.027.1`, `1.000`):
/// major digits, dot, exactly 3-digit minor release number, optional `.fix`.
pub fn parse_new_version(raw: &str) -> Option<(u32, u32, u32)> {
    let norm = normalize_version(raw);
    if norm.contains('-') {
        return None;
    }
    let parts: Vec<&str> = norm.split('.').collect();
    if parts.len() != 2 && parts.len() != 3 {
        return None;
    }
    if parts[1].len() != 3 || !parts[1].chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let major = parts[0].parse::<u32>().ok()?;
    let release = parts[1].parse::<u32>().ok()?;
    let fix = if parts.len() == 3 {
        parts[2].parse::<u32>().ok()?
    } else {
        0
    };
    Some((major, release, fix))
}

pub fn is_prerelease_tag(tag: &str) -> bool {
    let lower = tag.to_ascii_lowercase();
    lower.contains("preview")
        || lower.contains("alpha")
        || lower.contains("beta")
        || lower.contains("-rc")
        || lower.starts_with("scanner-")
}

/// Orders two versions matching Voltgeist V0.027's `ReleaseVersions.Compare`:
/// every version in the new `V<major>.<3-digit>[.<fix>]` numbering is strictly newer than
/// every legacy tag (including `v4.1.0-preview.7` which was V0.016).
pub fn compare_versions(a: &str, b: &str) -> Ordering {
    match (parse_new_version(a), parse_new_version(b)) {
        (Some(na), Some(nb)) => na.cmp(&nb),
        (Some(_), None) => Ordering::Greater,
        (None, Some(_)) => Ordering::Less,
        (None, None) => {
            let parse = |s: &str| -> Vec<u32> {
                normalize_version(s)
                    .split(['.', '-'])
                    .filter_map(|part| part.parse::<u32>().ok())
                    .collect()
            };
            let va = parse(a);
            let vb = parse(b);
            let max_len = va.len().max(vb.len());
            for i in 0..max_len {
                let lhs = *va.get(i).unwrap_or(&0);
                let rhs = *vb.get(i).unwrap_or(&0);
                match lhs.cmp(&rhs) {
                    Ordering::Equal => continue,
                    other => return other,
                }
            }
            Ordering::Equal
        }
    }
}

pub fn parse_sha256_sums(sums_text: &str, filename: &str) -> Option<String> {
    for line in sums_text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let hash = parts.next()?;
        let name = parts.next()?.trim_start_matches('*');
        if name.eq_ignore_ascii_case(filename) && hash.len() == 64 {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

pub fn parse_releases_json(json: &str, current_version: &str) -> Result<Option<UpdateRelease>, String> {
    let root: serde_json::Value =
        serde_json::from_str(json).map_err(|e| format!("Invalid GitHub releases JSON: {e}"))?;
    let arr = root
        .as_array()
        .ok_or_else(|| "GitHub releases response was not an array".to_string())?;

    let mut best: Option<UpdateRelease> = None;
    let current_is_new = parse_new_version(current_version).is_some();

    for rel in arr {
        if rel.get("draft").and_then(|v| v.as_bool()).unwrap_or(false) {
            continue;
        }
        if rel
            .get("prerelease")
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
        {
            continue;
        }
        let tag = rel
            .get("tag_name")
            .and_then(|v| v.as_str())
            .unwrap_or_default();
        if is_prerelease_tag(tag) {
            continue;
        }
        if current_is_new && parse_new_version(tag).is_none() {
            continue;
        }
        let version = normalize_version(tag);
        if version.is_empty() || compare_versions(&version, current_version) != Ordering::Greater {
            continue;
        }
        if let Some(ref cur_best) = best {
            if compare_versions(&version, &cur_best.version) != Ordering::Greater {
                continue;
            }
        }

        let assets = match rel.get("assets").and_then(|v| v.as_array()) {
            Some(a) => a,
            None => continue,
        };

        let mut portable_exe: Option<(String, String, u64)> = None;
        let mut fallback_exe: Option<(String, String, u64)> = None;
        let mut sums_url: Option<String> = None;

        for a in assets {
            let name = a.get("name").and_then(|v| v.as_str()).unwrap_or_default();
            let url = a
                .get("browser_download_url")
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            let size = a.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
            let lower = name.to_ascii_lowercase();
            if name.eq_ignore_ascii_case("SHA256SUMS.txt") {
                sums_url = Some(url.to_string());
            } else if lower.ends_with(".exe") {
                if !lower.contains("setup") && portable_exe.is_none() {
                    portable_exe = Some((name.to_string(), url.to_string(), size));
                } else if fallback_exe.is_none() {
                    fallback_exe = Some((name.to_string(), url.to_string(), size));
                }
            }
        }

        let Some((exe_name, exe_url, exe_size)) = portable_exe.or(fallback_exe) else {
            continue;
        };

        best = Some(UpdateRelease {
            tag: tag.to_string(),
            version,
            title: rel
                .get("name")
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(tag)
                .to_string(),
            page_url: rel
                .get("html_url")
                .and_then(|v| v.as_str())
                .unwrap_or(GITHUB_RELEASES_PAGE)
                .to_string(),
            changelog: rel
                .get("body")
                .and_then(|v| v.as_str())
                .unwrap_or("Bug fixes and improvements.")
                .to_string(),
            exe_name,
            exe_url,
            exe_size,
            sums_url,
            published_at: rel
                .get("published_at")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string(),
        });
    }

    Ok(best)
}

pub fn atomic_swap_executable(
    current_exe: &Path,
    downloaded_exe: &Path,
    old_exe: &Path,
) -> Result<(), String> {
    if old_exe.exists() {
        fs::remove_file(old_exe).map_err(|e| format!("Could not remove stale backup: {e}"))?;
    }
    fs::rename(current_exe, old_exe)
        .map_err(|e| format!("Could not stage running executable aside: {e}"))?;
    if let Err(err) = fs::rename(downloaded_exe, current_exe) {
        let _ = fs::rename(old_exe, current_exe);
        return Err(format!("Could not activate downloaded update: {err}"));
    }
    Ok(())
}

pub fn cleanup_previous_exe_backup() {
    if let Ok(exe) = std::env::current_exe() {
        let old = exe.with_extension("exe.old");
        if old.is_file() {
            let _ = fs::remove_file(old);
        }
    }
}

fn curl_get_string(url: &str) -> Result<String, String> {
    let mut cmd = Command::new("curl");
    cmd.args([
        "--fail",
        "--location",
        "--silent",
        "--show-error",
        "--max-time",
        "20",
        "-H",
        "Accept: application/vnd.github+json",
        "-H",
        &format!("User-Agent: Voltgeist/{CURRENT_APP_VERSION}"),
        url,
    ]);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let out = cmd
        .output()
        .map_err(|e| format!("Could not launch curl for GitHub check: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

fn curl_download_file(url: &str, dest: &Path) -> Result<(), String> {
    let mut cmd = Command::new("curl");
    cmd.args([
        "--fail",
        "--location",
        "--silent",
        "--show-error",
        "--max-time",
        "180",
        "-H",
        &format!("User-Agent: Voltgeist/{CURRENT_APP_VERSION}"),
        "-o",
    ]);
    cmd.arg(dest);
    cmd.arg(url);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let out = cmd
        .output()
        .map_err(|e| format!("Could not start GitHub download: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(())
}

pub fn check_github_updates(current_version: &str) -> UpdateCheckResult {
    let can_self_install = std::env::current_exe().is_ok();
    match curl_get_string(GITHUB_RELEASES_API) {
        Ok(json) => match parse_releases_json(&json, current_version) {
            Ok(Some(rel)) => UpdateCheckResult {
                current_version: current_version.to_string(),
                status_message: format!("{} is available (you have V{}).", rel.title, current_version),
                available: Some(rel),
                checked_url: GITHUB_RELEASES_API.to_string(),
                can_self_install,
            },
            Ok(None) => UpdateCheckResult {
                current_version: current_version.to_string(),
                available: None,
                checked_url: GITHUB_RELEASES_API.to_string(),
                status_message: format!("You have the newest version (V{current_version})."),
                can_self_install,
            },
            Err(err) => UpdateCheckResult {
                current_version: current_version.to_string(),
                available: None,
                checked_url: GITHUB_RELEASES_API.to_string(),
                status_message: format!("Could not parse GitHub releases: {err}"),
                can_self_install,
            },
        },
        Err(err) => UpdateCheckResult {
            current_version: current_version.to_string(),
            available: None,
            checked_url: GITHUB_RELEASES_API.to_string(),
            status_message: format!("Could not reach GitHub: {err}"),
            can_self_install,
        },
    }
}

pub fn download_and_install_update(
    release: &UpdateRelease,
    target_exe: &Path,
) -> UpdateInstallResult {
    let download_path = target_exe.with_extension("exe.download");
    let old_path = target_exe.with_extension("exe.old");

    if let Err(err) = curl_download_file(&release.exe_url, &download_path) {
        let _ = fs::remove_file(&download_path);
        return UpdateInstallResult {
            ok: false,
            installed_version: None,
            sha256_verified: false,
            restart_ready: false,
            message: format!("Download from GitHub failed: {err}"),
        };
    }

    let bytes = match fs::read(&download_path) {
        Ok(b) if !b.is_empty() => b,
        _ => {
            let _ = fs::remove_file(&download_path);
            return UpdateInstallResult {
                ok: false,
                installed_version: None,
                sha256_verified: false,
                restart_ready: false,
                message: "Downloaded update file was empty.".into(),
            };
        }
    };

    if release.exe_size > 0 && bytes.len() as u64 != release.exe_size {
        let _ = fs::remove_file(&download_path);
        return UpdateInstallResult {
            ok: false,
            installed_version: None,
            sha256_verified: false,
            restart_ready: false,
            message: format!(
                "Download size mismatch (got {} bytes, expected {}).",
                bytes.len(),
                release.exe_size
            ),
        };
    }

    let actual_hash = sha256_hex(&bytes);
    let mut sha256_verified = false;
    if let Some(ref sums_url) = release.sums_url {
        match curl_get_string(sums_url) {
            Ok(sums_text) => {
                if let Some(expected) = parse_sha256_sums(&sums_text, &release.exe_name) {
                    if expected != actual_hash {
                        let _ = fs::remove_file(&download_path);
                        return UpdateInstallResult {
                            ok: false,
                            installed_version: None,
                            sha256_verified: false,
                            restart_ready: false,
                            message: "SHA256SUMS.txt checksum verification failed; update aborted."
                                .into(),
                        };
                    }
                    sha256_verified = true;
                }
            }
            Err(err) => {
                let _ = fs::remove_file(&download_path);
                return UpdateInstallResult {
                    ok: false,
                    installed_version: None,
                    sha256_verified: false,
                    restart_ready: false,
                    message: format!("Could not verify SHA256SUMS.txt from GitHub: {err}"),
                };
            }
        }
    }

    if let Err(err) = atomic_swap_executable(target_exe, &download_path, &old_path) {
        let _ = fs::remove_file(&download_path);
        return UpdateInstallResult {
            ok: false,
            installed_version: None,
            sha256_verified,
            restart_ready: false,
            message: err,
        };
    }

    UpdateInstallResult {
        ok: true,
        installed_version: Some(release.version.clone()),
        sha256_verified,
        restart_ready: true,
        message: format!(
            "{} downloaded, verified, and installed in-place. Restart now to launch the new version.",
            release.title
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha256_matches_nist_vectors() {
        assert_eq!(
            sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn parses_github_release_and_skips_prereleases_and_older_versions() {
        let sample = r####"[
            {"tag_name":"v0.029-beta","name":"Beta","draft":false,"prerelease":true,"body":"beta","html_url":"https://github.com/AmjadAAYD/voltgeist/releases/tag/v0.029-beta","published_at":"2026-12-03","assets":[{"name":"Voltgeist.exe","browser_download_url":"https://example.com/beta.exe","size":100}]},
            {"tag_name":"v4.1.0-preview.7","name":"Voltgeist V0.016","draft":false,"prerelease":false,"body":"legacy bridge","html_url":"https://github.com/AmjadAAYD/voltgeist/releases/tag/v4.1.0-preview.7","published_at":"2026-10-18","assets":[{"name":"Voltgeist.exe","browser_download_url":"https://example.com/v016.exe","size":1024}]},
            {"tag_name":"v4.0.1","name":"Voltgeist V0.009.1","draft":false,"prerelease":false,"body":"legacy","html_url":"https://github.com/AmjadAAYD/voltgeist/releases/tag/v4.0.1","published_at":"2026-09-28","assets":[{"name":"Voltgeist.exe","browser_download_url":"https://example.com/v009.exe","size":1024}]},
            {"tag_name":"v0.028","name":"Voltgeist V0.028","draft":false,"prerelease":false,"body":"### Highlights\n- New features","html_url":"https://github.com/AmjadAAYD/voltgeist/releases/tag/v0.028","published_at":"2026-12-04","assets":[{"name":"Voltgeist-V0.028-windows-x64-setup.exe","browser_download_url":"https://example.com/setup.exe","size":3000},{"name":"Voltgeist-V0.028-windows-x64.exe","browser_download_url":"https://example.com/Voltgeist.exe","size":2048},{"name":"SHA256SUMS.txt","browser_download_url":"https://example.com/SHA256SUMS.txt","size":128}]},
            {"tag_name":"v0.027","name":"Voltgeist V0.027","draft":false,"prerelease":false,"body":"old","html_url":"https://github.com/AmjadAAYD/voltgeist/releases/tag/v0.027","published_at":"2026-12-01","assets":[{"name":"Voltgeist.exe","browser_download_url":"https://example.com/old.exe","size":1024}]}
        ]"####;
        let found = parse_releases_json(sample, "0.027").unwrap().unwrap();
        assert_eq!(found.version, "0.028");
        assert_eq!(found.exe_name, "Voltgeist-V0.028-windows-x64.exe");
        assert!(found.sums_url.is_some());
        assert!(parse_releases_json(sample, "0.028").unwrap().is_none());

        // Legacy v4.1.0-preview.7 must never register as newer than 0.027
        let legacy_only = r####"[
            {"tag_name":"v0.027","name":"Voltgeist V0.027","draft":false,"prerelease":false,"body":"current","html_url":"https://github.com/AmjadAAYD/voltgeist/releases/tag/v0.027","published_at":"2026-11-28","assets":[{"name":"Voltgeist.exe","browser_download_url":"https://example.com/cur.exe","size":1024}]},
            {"tag_name":"v4.1.0-preview.7","name":"Voltgeist V0.016","draft":false,"prerelease":false,"body":"old","html_url":"https://github.com/AmjadAAYD/voltgeist/releases/tag/v4.1.0-preview.7","published_at":"2026-10-18","assets":[{"name":"Voltgeist.exe","browser_download_url":"https://example.com/old.exe","size":1024}]}
        ]"####;
        assert!(parse_releases_json(legacy_only, "0.027").unwrap().is_none());
        assert_eq!(compare_versions("0.027", "4.1.0-preview.7"), Ordering::Greater);
        assert_eq!(compare_versions("0.027", "4.0.1"), Ordering::Greater);
        assert_eq!(compare_versions("0.027.1", "0.027"), Ordering::Greater);
    }

    #[test]
    fn atomic_swap_replaces_and_preserves_old_copy() {
        let dir = std::env::temp_dir().join(format!("voltgeist-upd-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let cur = dir.join("app.exe");
        let dl = dir.join("app.exe.download");
        let old = dir.join("app.exe.old");
        fs::write(&cur, b"old-binary").unwrap();
        fs::write(&dl, b"new-binary").unwrap();

        atomic_swap_executable(&cur, &dl, &old).unwrap();
        assert_eq!(fs::read(&cur).unwrap(), b"new-binary");
        assert_eq!(fs::read(&old).unwrap(), b"old-binary");
        assert!(!dl.exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
