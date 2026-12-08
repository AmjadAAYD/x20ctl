//! Native Windows Global System Media Transport Controls (SMTC) integration.
//!
//! Captures live playing/paused media from Spotify, Brave, Chrome, Edge, Firefox (YouTube, Twitch,
//! Netflix, SoundCloud, etc.), Apple Music, VLC, Discord, and Windows Media Player with zero
//! browser extensions or API keys, including embedded album/video thumbnails and native playback controls.

use std::sync::Mutex;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

const TICKS_PER_SEC: f64 = 10_000_000.0;
const UNIX_TO_WIN_FILETIME_TICKS: i64 = 116_444_736_000_000_000;
const MAX_REASONABLE_DURATION_SECS: f64 = 48.0 * 3600.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveMediaSession {
    pub active: bool,
    pub playing: bool,
    pub status: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub source_app: String,
    pub media_type: String,
    pub thumbnail_data_uri: Option<String>,
    pub position_secs: f64,
    pub duration_secs: f64,
    #[serde(default = "default_playback_rate")]
    pub playback_rate: f64,
    #[serde(default)]
    pub is_live_stream: bool,
    pub can_play_pause: bool,
    pub can_next: bool,
    pub can_prev: bool,
}

fn default_playback_rate() -> f64 {
    1.0
}

impl Default for LiveMediaSession {
    fn default() -> Self {
        Self {
            active: false,
            playing: false,
            status: String::new(),
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            source_app: String::new(),
            media_type: String::new(),
            thumbnail_data_uri: None,
            position_secs: 0.0,
            duration_secs: 0.0,
            playback_rate: 1.0,
            is_live_stream: false,
            can_play_pause: false,
            can_next: false,
            can_prev: false,
        }
    }
}

#[derive(Clone)]
struct FallbackTrackClock {
    track_key: String,
    last_raw_pos_ticks: i64,
    anchor_secs: f64,
    anchor_instant: Instant,
    was_playing: bool,
}

static FALLBACK_TRACK_CLOCK: Mutex<Option<FallbackTrackClock>> = Mutex::new(None);

fn now_win_filetime_ticks() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| (d.as_nanos() / 100) as i64 + UNIX_TO_WIN_FILETIME_TICKS)
        .unwrap_or(0)
}

/// Computes the exact real-time playback position and duration from WinRT SMTC timeline properties.
///
/// Windows SMTC apps (Chrome, Brave, Edge, YouTube, Spotify) only update `Position` on play, pause,
/// seek, or track change, leaving `Position` frozen between events while setting `LastUpdatedTime`
/// to the exact UTC timestamp of that snapshot. Extrapolating `(now - LastUpdatedTime) * PlaybackRate`
/// while playing reproduces the player's true live timestamp down to the exact second.
pub fn compute_true_timeline_secs(
    start_ticks: i64,
    end_ticks: i64,
    max_seek_ticks: i64,
    pos_ticks: i64,
    last_updated_filetime: i64,
    now_filetime: i64,
    playing: bool,
    playback_rate: f64,
) -> (f64, f64, bool) {
    let rate = if playback_rate.is_finite() && playback_rate >= 0.1 && playback_rate <= 16.0 {
        playback_rate
    } else {
        1.0
    };

    // Some Chromium / YouTube builds report duration in MaxSeekTime when EndTime is 0
    let effective_end = if end_ticks > start_ticks {
        end_ticks
    } else if max_seek_ticks > start_ticks {
        max_seek_ticks
    } else {
        end_ticks
    };

    let raw_dur_secs = (effective_end - start_ticks).max(0) as f64 / TICKS_PER_SEC;
    let duration_secs = if raw_dur_secs.is_finite()
        && raw_dur_secs > 0.5
        && raw_dur_secs <= MAX_REASONABLE_DURATION_SECS
    {
        raw_dur_secs
    } else {
        0.0
    };

    let base_pos_secs = ((pos_ticks - start_ticks).max(0) as f64) / TICKS_PER_SEC;
    let mut pos_secs = if base_pos_secs.is_finite() && base_pos_secs <= MAX_REASONABLE_DURATION_SECS {
        base_pos_secs
    } else {
        0.0
    };

    // Extrapolate live elapsed time when WinRT LastUpdatedTime is a valid UTC FILETIME (> year 1970)
    if playing && last_updated_filetime > UNIX_TO_WIN_FILETIME_TICKS && now_filetime > last_updated_filetime {
        let elapsed_secs = (now_filetime - last_updated_filetime) as f64 / TICKS_PER_SEC;
        if elapsed_secs.is_finite() && elapsed_secs > 0.0 && elapsed_secs <= MAX_REASONABLE_DURATION_SECS {
            pos_secs += elapsed_secs * rate;
        }
    }

    if duration_secs > 0.0 {
        pos_secs = pos_secs.clamp(0.0, duration_secs);
    }

    let is_live_stream = duration_secs <= 0.5;
    (pos_secs, duration_secs, is_live_stream)
}

#[derive(Clone)]
struct CachedThumb {
    key: String,
    data_uri: Option<String>,
}

static THUMB_CACHE: Mutex<Option<CachedThumb>> = Mutex::new(None);

fn prettify_source_app(aumid: &str) -> String {
    let lower = aumid.to_ascii_lowercase();
    if lower.contains("spotify") {
        "Spotify".into()
    } else if lower.contains("brave") {
        "Brave".into()
    } else if lower.contains("chrome") {
        "Chrome".into()
    } else if lower.contains("msedge") || lower.contains("edge") {
        "Edge".into()
    } else if lower.contains("firefox") || lower.contains("mozilla") {
        "Firefox".into()
    } else if lower.contains("opera") {
        "Opera".into()
    } else if lower.contains("vivaldi") {
        "Vivaldi".into()
    } else if lower.contains("applemusic") || lower.contains("apple") {
        "Apple Music".into()
    } else if lower.contains("vlc") {
        "VLC".into()
    } else if lower.contains("tidal") {
        "TIDAL".into()
    } else if lower.contains("discord") {
        "Discord".into()
    } else if lower.contains("zune") || lower.contains("mediaplayer") {
        "Media Player".into()
    } else if lower.contains("foobar") {
        "foobar2000".into()
    } else if lower.contains("musicbee") {
        "MusicBee".into()
    } else {
        let base = aumid
            .rsplit(['\\', '/', '!'])
            .next()
            .unwrap_or(aumid)
            .trim_end_matches(".exe")
            .trim_end_matches(".EXE");
        if base.is_empty() {
            "Media".into()
        } else {
            let mut chars = base.chars();
            match chars.next() {
                Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str()),
                None => "Media".into(),
            }
        }
    }
}

fn is_browser_source(source: &str) -> bool {
    matches!(
        source,
        "Brave" | "Chrome" | "Edge" | "Firefox" | "Opera" | "Vivaldi"
    )
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0];
        let b1 = if chunk.len() > 1 { chunk[1] } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] } else { 0 };
        let n = ((b0 as u32) << 16) | ((b1 as u32) << 8) | (b2 as u32);
        out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 0x3F) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 0x3F) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn image_bytes_to_data_uri(bytes: &[u8]) -> Option<String> {
    if bytes.len() < 12 {
        return None;
    }
    let mime = if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        "image/png"
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "image/jpeg"
    } else if &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else if bytes.starts_with(b"GIF8") {
        "image/gif"
    } else {
        return None;
    };
    Some(format!("data:{mime};base64,{}", encode_base64(bytes)))
}

#[cfg(target_os = "windows")]
fn pick_best_session(
    manager: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager,
) -> Option<windows::Media::Control::GlobalSystemMediaTransportControlsSession> {
    use windows::Media::Control::GlobalSystemMediaTransportControlsSessionPlaybackStatus;

    let current = manager.GetCurrentSession().ok();
    if let Some(ref cur) = current {
        if let Ok(info) = cur.GetPlaybackInfo() {
            if info.PlaybackStatus().ok()
                == Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            {
                return current;
            }
        }
    }

    if let Ok(sessions) = manager.GetSessions() {
        let count = sessions.Size().unwrap_or(0);
        let mut paused_fallback = None;
        for i in 0..count {
            if let Ok(sess) = sessions.GetAt(i) {
                if let Ok(info) = sess.GetPlaybackInfo() {
                    match info.PlaybackStatus().ok() {
                        Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing) => {
                            return Some(sess);
                        }
                        Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused)
                            if paused_fallback.is_none() =>
                        {
                            paused_fallback = Some(sess);
                        }
                        _ => {}
                    }
                }
            }
        }
        if paused_fallback.is_some() {
            return paused_fallback;
        }
    }

    current
}

#[cfg(target_os = "windows")]
pub fn read_live_media_session() -> LiveMediaSession {
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Media::MediaPlaybackType;
    use windows::Storage::Streams::DataReader;

    let manager = match GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .and_then(|op| op.get())
    {
        Ok(m) => m,
        Err(_) => return LiveMediaSession::default(),
    };

    let Some(session) = pick_best_session(&manager) else {
        return LiveMediaSession::default();
    };

    let aumid = session
        .SourceAppUserModelId()
        .map(|s| s.to_string_lossy())
        .unwrap_or_default();
    let source_app = prettify_source_app(&aumid);

    let playback_info = session.GetPlaybackInfo().ok();
    let status_enum = playback_info
        .as_ref()
        .and_then(|p| p.PlaybackStatus().ok());
    let (playing, status) = match status_enum {
        Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing) => {
            (true, "Playing".to_string())
        }
        Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused) => {
            (false, "Paused".to_string())
        }
        Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Changing) => {
            (true, "Loading".to_string())
        }
        _ => (false, "Stopped".to_string()),
    };

    let controls = playback_info.as_ref().and_then(|p| p.Controls().ok());
    let can_play_pause = controls
        .as_ref()
        .map(|c| {
            c.IsPlayPauseToggleEnabled().unwrap_or(false)
                || c.IsPlayEnabled().unwrap_or(false)
                || c.IsPauseEnabled().unwrap_or(false)
        })
        .unwrap_or(true);
    let can_next = controls
        .as_ref()
        .map(|c| c.IsNextEnabled().unwrap_or(false))
        .unwrap_or(true);
    let can_prev = controls
        .as_ref()
        .map(|c| c.IsPreviousEnabled().unwrap_or(false))
        .unwrap_or(true);

    let props = session
        .TryGetMediaPropertiesAsync()
        .and_then(|op| op.get())
        .ok();

    let title = props
        .as_ref()
        .and_then(|p| p.Title().ok())
        .map(|s| s.to_string_lossy().trim().to_string())
        .unwrap_or_default();
    let artist = props
        .as_ref()
        .and_then(|p| p.Artist().ok())
        .map(|s| s.to_string_lossy().trim().to_string())
        .unwrap_or_default();
    let album = props
        .as_ref()
        .and_then(|p| p.AlbumTitle().ok())
        .map(|s| s.to_string_lossy().trim().to_string())
        .unwrap_or_default();

    if title.is_empty() && artist.is_empty() {
        return LiveMediaSession::default();
    }

    let media_type = match props
        .as_ref()
        .and_then(|p| p.PlaybackType().ok())
        .and_then(|r| r.Value().ok())
    {
        Some(MediaPlaybackType::Video) => "Video".to_string(),
        Some(MediaPlaybackType::Music) => "Music".to_string(),
        _ => {
            if is_browser_source(&source_app) {
                "Video".to_string()
            } else {
                "Music".to_string()
            }
        }
    };

    let thumb_key = format!("{source_app}|{title}|{artist}");
    let cached_hit = THUMB_CACHE
        .lock()
        .ok()
        .and_then(|g| g.as_ref().filter(|c| c.key == thumb_key).cloned());

    let thumbnail_data_uri = if let Some(hit) = cached_hit {
        hit.data_uri
    } else {
        let fetched = props
            .as_ref()
            .and_then(|p| p.Thumbnail().ok())
            .and_then(|tref| tref.OpenReadAsync().ok()?.get().ok())
            .and_then(|stream| {
                let sz = stream.Size().ok()? as usize;
                if sz == 0 || sz > 1_200_000 {
                    return None;
                }
                let reader = DataReader::CreateDataReader(&stream).ok()?;
                reader.LoadAsync(sz as u32).ok()?.get().ok()?;
                let mut buf = vec![0u8; sz];
                reader.ReadBytes(&mut buf).ok()?;
                image_bytes_to_data_uri(&buf)
            });
        if let Ok(mut guard) = THUMB_CACHE.lock() {
            *guard = Some(CachedThumb {
                key: thumb_key.clone(),
                data_uri: fetched.clone(),
            });
        }
        fetched
    };

    let playback_rate = playback_info
        .as_ref()
        .and_then(|p| p.PlaybackRate().ok())
        .and_then(|r| r.Value().ok())
        .filter(|&r| r.is_finite() && r >= 0.1 && r <= 16.0)
        .unwrap_or(1.0);

    let (position_secs, duration_secs, is_live_stream) = match session.GetTimelineProperties() {
        Ok(tl) => {
            let start = tl.StartTime().map(|t| t.Duration).unwrap_or(0);
            let end = tl.EndTime().map(|t| t.Duration).unwrap_or(0);
            let max_seek = tl.MaxSeekTime().map(|t| t.Duration).unwrap_or(0);
            let pos = tl.Position().map(|t| t.Duration).unwrap_or(0);
            let last_updated = tl
                .LastUpdatedTime()
                .map(|dt| dt.UniversalTime)
                .unwrap_or(0);
            let now_ft = now_win_filetime_ticks();

            let (mut real_pos, dur, is_live) = compute_true_timeline_secs(
                start,
                end,
                max_seek,
                pos,
                last_updated,
                now_ft,
                playing,
                playback_rate,
            );

            // Safety net for players that omit LastUpdatedTime (0) and leave Position frozen
            if last_updated <= UNIX_TO_WIN_FILETIME_TICKS {
                let now_inst = Instant::now();
                if let Ok(mut guard) = FALLBACK_TRACK_CLOCK.lock() {
                    let same_track = guard.as_ref().is_some_and(|c| c.track_key == thumb_key);
                    if same_track {
                        if let Some(ref mut clk) = *guard {
                            if clk.last_raw_pos_ticks != pos {
                                clk.last_raw_pos_ticks = pos;
                                clk.anchor_secs = real_pos;
                                clk.anchor_instant = now_inst;
                            } else if clk.was_playing {
                                clk.anchor_secs +=
                                    now_inst.duration_since(clk.anchor_instant).as_secs_f64()
                                        * playback_rate;
                                clk.anchor_instant = now_inst;
                            } else {
                                clk.anchor_instant = now_inst;
                            }
                            clk.was_playing = playing;
                            real_pos = if dur > 0.0 {
                                clk.anchor_secs.clamp(0.0, dur)
                            } else {
                                clk.anchor_secs.max(0.0)
                            };
                        }
                    } else {
                        *guard = Some(FallbackTrackClock {
                            track_key: thumb_key.clone(),
                            last_raw_pos_ticks: pos,
                            anchor_secs: real_pos,
                            anchor_instant: now_inst,
                            was_playing: playing,
                        });
                    }
                }
            } else if let Ok(mut guard) = FALLBACK_TRACK_CLOCK.lock() {
                *guard = None;
            }

            (real_pos, dur, is_live)
        }
        Err(_) => (0.0, 0.0, true),
    };

    LiveMediaSession {
        active: true,
        playing,
        status,
        title,
        artist,
        album,
        source_app,
        media_type,
        thumbnail_data_uri,
        position_secs,
        duration_secs,
        playback_rate,
        is_live_stream,
        can_play_pause,
        can_next,
        can_prev,
    }
}

#[cfg(target_os = "linux")]
pub fn read_live_media_session() -> LiveMediaSession {
    let Ok(out) = std::process::Command::new("playerctl")
        .args([
            "metadata",
            "--format",
            "{{status}}\t{{playerName}}\t{{title}}\t{{artist}}\t{{album}}\t{{position}}\t{{mpris:length}}",
        ])
        .output()
    else {
        return LiveMediaSession::default();
    };
    if !out.status.success() {
        return LiveMediaSession::default();
    }
    let line = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let parts: Vec<&str> = line.split('\t').collect();
    if parts.len() < 5 {
        return LiveMediaSession::default();
    }
    let status = parts[0].trim().to_string();
    let playing = status.eq_ignore_ascii_case("playing");
    let source_app = prettify_source_app(parts[1].trim());
    let title = parts[2].trim().to_string();
    let artist = parts[3].trim().to_string();
    let album = parts[4].trim().to_string();
    if title.is_empty() && artist.is_empty() {
        return LiveMediaSession::default();
    }
    let pos_us = parts.get(5).and_then(|v| v.trim().parse::<f64>().ok()).unwrap_or(0.0);
    let len_us = parts.get(6).and_then(|v| v.trim().parse::<f64>().ok()).unwrap_or(0.0);
    let position_secs = (pos_us / 1_000_000.0).max(0.0);
    let duration_secs = (len_us / 1_000_000.0).max(0.0);
    LiveMediaSession {
        active: true,
        playing,
        status,
        title,
        artist,
        album,
        source_app,
        media_type: "Audio".into(),
        thumbnail_data_uri: None,
        position_secs,
        duration_secs,
        playback_rate: 1.0,
        is_live_stream: duration_secs <= 0.5,
        can_play_pause: true,
        can_next: true,
        can_prev: true,
    }
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn read_live_media_session() -> LiveMediaSession {
    LiveMediaSession::default()
}

#[cfg(target_os = "windows")]
pub fn control_live_media_session(action: &str) -> Result<bool, String> {
    use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager;

    let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .and_then(|op| op.get())
        .map_err(|e| format!("SMTC manager unavailable: {e}"))?;
    let Some(session) = pick_best_session(&manager) else {
        return Ok(false);
    };
    let ok = match action {
        "play_pause" => session
            .TryTogglePlayPauseAsync()
            .and_then(|op| op.get())
            .unwrap_or(false),
        "play" => session
            .TryPlayAsync()
            .and_then(|op| op.get())
            .unwrap_or(false),
        "pause" => session
            .TryPauseAsync()
            .and_then(|op| op.get())
            .unwrap_or(false),
        "next" => session
            .TrySkipNextAsync()
            .and_then(|op| op.get())
            .unwrap_or(false),
        "prev" => session
            .TrySkipPreviousAsync()
            .and_then(|op| op.get())
            .unwrap_or(false),
        other => return Err(format!("Unsupported media action: {other}")),
    };
    Ok(ok)
}

#[cfg(target_os = "linux")]
pub fn control_live_media_session(action: &str) -> Result<bool, String> {
    let sub = match action {
        "play_pause" => "play-pause",
        "play" => "play",
        "pause" => "pause",
        "next" => "next",
        "prev" => "previous",
        other => return Err(format!("Unsupported media action: {other}")),
    };
    let ok = std::process::Command::new("playerctl")
        .arg(sub)
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    Ok(ok)
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn control_live_media_session(_action: &str) -> Result<bool, String> {
    Ok(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prettifies_common_browser_and_music_sources() {
        assert_eq!(prettify_source_app("Spotify.exe"), "Spotify");
        assert_eq!(prettify_source_app("Brave.Q2OL6..."), "Brave");
        assert_eq!(prettify_source_app("MSEdge"), "Edge");
        assert_eq!(prettify_source_app("308046B0AF4A39CB!Firefox"), "Firefox");
        assert_eq!(prettify_source_app("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App"), "Apple Music");
    }

    #[test]
    fn encodes_valid_thumbnail_bytes_and_rejects_garbage() {
        let png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D];
        let uri = image_bytes_to_data_uri(&png).unwrap();
        assert!(uri.starts_with("data:image/png;base64,"));
        assert!(image_bytes_to_data_uri(b"bad data").is_none());
    }

    #[test]
    fn extrapolates_15_minute_video_from_winrt_last_updated_time() {
        let now_ft = UNIX_TO_WIN_FILETIME_TICKS + 1_800_000_000 * 10_000_000;
        let last_updated_15m_ago = now_ft - 900 * 10_000_000;
        let dur_30m = 1800 * 10_000_000;

        // Browser reported Position=0:00 when play started 15 minutes ago
        let (pos, dur, live) = compute_true_timeline_secs(
            0,
            dur_30m,
            dur_30m,
            0,
            last_updated_15m_ago,
            now_ft,
            true,
            1.0,
        );
        assert!((pos - 900.0).abs() < 0.01, "Expected 900.0s (15:00), got {pos}");
        assert!((dur - 1800.0).abs() < 0.01, "Expected 1800.0s (30:00), got {dur}");
        assert!(!live);

        // At 1.5x speed for 10 minutes starting from 2:00 -> 17:00 (1020s)
        let (pos_fast, _, _) = compute_true_timeline_secs(
            0,
            dur_30m,
            dur_30m,
            120 * 10_000_000,
            now_ft - 600 * 10_000_000,
            now_ft,
            true,
            1.5,
        );
        assert!((pos_fast - 1020.0).abs() < 0.01, "Expected 1020.0s, got {pos_fast}");

        // Paused video must stay frozen at exact paused timestamp
        let (pos_paused, _, _) = compute_true_timeline_secs(
            0,
            dur_30m,
            dur_30m,
            425 * 10_000_000,
            last_updated_15m_ago,
            now_ft,
            false,
            1.0,
        );
        assert!((pos_paused - 425.0).abs() < 0.01);

        // Chromium EndTime=0 with MaxSeekTime=1245s picks up real duration
        let (_, dur_seek, live_seek) = compute_true_timeline_secs(
            0,
            0,
            1245 * 10_000_000,
            300 * 10_000_000,
            now_ft,
            now_ft,
            true,
            1.0,
        );
        assert!((dur_seek - 1245.0).abs() < 0.01);
        assert!(!live_seek);
    }
}
