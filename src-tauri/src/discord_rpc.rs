use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use voltgeist_pcmode::detect_live_catalog800_game;
use voltgeist_protocol::{AppState, ConnectionMode};

/// Verified Voltgeist Discord Application ID (with uploaded `x20ctl_logo` Rich Presence asset).
/// Users can also override with their own Discord Developer Portal Application ID in Settings.
pub const DEFAULT_DISCORD_APP_ID: &str = "1578953741091213412";

const OP_HANDSHAKE: u32 = 0;
const OP_FRAME: u32 = 1;
const OP_CLOSE: u32 = 2;
const OP_PING: u32 = 3;
const OP_PONG: u32 = 4;

enum RpcCommand {
    Update(DiscordPresenceInput),
    SyncFromState,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DiscordPresenceInput {
    pub enabled: bool,
    #[serde(default = "default_true")]
    pub track_games: bool,
    #[serde(default)]
    pub client_id: String,
    pub controller_name: String,
    #[serde(default)]
    pub model_id: String,
    pub connected: bool,
    pub transport: String,
    pub battery_pct: Option<u8>,
    #[serde(default)]
    pub polling_hz: u16,
    #[serde(default)]
    pub extra_controllers: Vec<String>,
    pub profile_name: String,
    pub active_game: Option<String>,
    pub theme_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscordRpcStatus {
    pub enabled: bool,
    pub track_games: bool,
    pub detected_game: Option<String>,
    pub connected_to_discord: bool,
    pub client_id: String,
    pub details: String,
    pub state: String,
    pub status_message: String,
}

impl Default for DiscordRpcStatus {
    fn default() -> Self {
        Self {
            enabled: true,
            track_games: true,
            detected_game: None,
            connected_to_discord: false,
            client_id: DEFAULT_DISCORD_APP_ID.into(),
            details: "Using Voltgeist".into(),
            state: "Controller Studio".into(),
            status_message: "Waiting for Discord desktop client...".into(),
        }
    }
}

pub fn encode_ipc_frame(opcode: u32, payload_json: &str) -> Vec<u8> {
    let body = payload_json.as_bytes();
    let mut buf = Vec::with_capacity(8 + body.len());
    buf.extend_from_slice(&opcode.to_le_bytes());
    buf.extend_from_slice(&(body.len() as u32).to_le_bytes());
    buf.extend_from_slice(body);
    buf
}

fn format_connection_mode_short(mode: ConnectionMode) -> &'static str {
    match mode {
        ConnectionMode::BluetoothBle => "Bluetooth",
        ConnectionMode::Dongle24G => "2.4 GHz",
        ConnectionMode::UsbWired => "USB",
        ConnectionMode::VirtualBridge => "Virtual",
    }
}

/// Applies the active slot from Rust `AppState` into a `DiscordPresenceInput`.
///
/// - When `force_from_state` is `true` (triggered directly by slot assignment, slot switch,
///   slot removal, or physical USB/HID hot-swap), `AppState`'s active slot is authoritative.
/// - When `force_from_state` is `false` (explicit frontend `update_discord_presence` payload),
///   an explicit non-empty `controller_name` is NEVER overwritten by another connected slot's name
///   (fixing the bug where a connected EasySMX X20 could clobber a newly selected GameSir pad).
fn merge_live_slots_into_input(
    base: &DiscordPresenceInput,
    app_state: &Arc<Mutex<AppState>>,
    force_from_state: bool,
) -> DiscordPresenceInput {
    let mut merged = base.clone();
    let Ok(st) = app_state.lock() else {
        return merged;
    };
    let active = st
        .slots
        .iter()
        .find(|s| s.slot_index == st.active_slot)
        .or_else(|| st.slots.iter().find(|s| s.connected))
        .or_else(|| st.slots.first());

    match active {
        Some(slot) => {
            let base_name = merged.controller_name.trim();
            let same_controller =
                !base_name.is_empty() && base_name.eq_ignore_ascii_case(slot.display_name.trim());
            if force_from_state || base_name.is_empty() {
                merged.controller_name = slot.display_name.clone();
                merged.model_id = format!("{:?}", slot.model_id);
                merged.connected = slot.connected;
                merged.transport = if slot.connected {
                    format_connection_mode_short(slot.connection).to_string()
                } else {
                    "Offline".to_string()
                };
                merged.battery_pct = if slot.connected { slot.battery_pct } else { None };
                merged.polling_hz = if slot.connected { slot.polling_hz } else { 0 };
            } else if same_controller && slot.connected {
                merged.connected = true;
                merged.transport = format_connection_mode_short(slot.connection).to_string();
                merged.battery_pct = slot.battery_pct.or(merged.battery_pct);
                if slot.polling_hz > 0 {
                    merged.polling_hz = slot.polling_hz;
                }
            }

            let shown_name = merged.controller_name.trim().to_string();
            let extras: Vec<String> = st
                .slots
                .iter()
                .filter(|s| {
                    s.connected
                        && s.slot_index != slot.slot_index
                        && !s.display_name.trim().eq_ignore_ascii_case(&shown_name)
                })
                .map(|s| s.display_name.clone())
                .collect();
            if force_from_state || !extras.is_empty() {
                merged.extra_controllers = extras;
            }
        }
        None if force_from_state => {
            merged.controller_name.clear();
            merged.model_id.clear();
            merged.connected = false;
            merged.transport = "Offline".to_string();
            merged.battery_pct = None;
            merged.polling_hz = 0;
            merged.extra_controllers.clear();
        }
        None => {}
    }
    merged
}

fn compute_payload_signature(
    resolved_id: &str,
    input: &DiscordPresenceInput,
    details: &str,
    state: &str,
    small_text: &str,
    session_start_epoch: u64,
) -> String {
    format!(
        "{resolved_id}|{}|{details}|{state}|{small_text}|{}|{session_start_epoch}",
        input.controller_name.trim(),
        input.connected
    )
}

pub fn format_presence_lines(
    input: &DiscordPresenceInput,
    live_game: Option<&str>,
) -> (String, String, String) {
    let pad = input.controller_name.trim();
    let transport = input.transport.trim();
    let has_live_transport = input.connected
        && !transport.is_empty()
        && !transport.eq_ignore_ascii_case("offline")
        && !transport.eq_ignore_ascii_case("not detected");

    let shown_game = if input.track_games {
        live_game.map(str::trim).filter(|g| !g.is_empty())
    } else {
        None
    };

    let details = if let Some(game) = shown_game {
        format!("Playing {game}")
    } else {
        "Using Voltgeist".to_string()
    };

    let extra_count = input
        .extra_controllers
        .iter()
        .filter(|n| !n.trim().is_empty())
        .count();

    let state = if !pad.is_empty() {
        if has_live_transport {
            let mut parts = vec![pad.to_string(), transport.to_string()];
            if input.polling_hz > 1000 {
                parts.push(format!("{} Hz", input.polling_hz));
            }
            if let Some(pct) = input.battery_pct {
                parts.push(format!("{}%", pct.min(100)));
            }
            if extra_count > 0 {
                parts.push(format!("+{extra_count} pad"));
            }
            parts.join(" • ")
        } else if extra_count > 0 {
            format!("{pad} • +{extra_count} pad")
        } else {
            pad.to_string()
        }
    } else {
        "Controller Studio".to_string()
    };

    let small_text = if !pad.is_empty() {
        if let Some(second) = input.extra_controllers.iter().find(|n| !n.trim().is_empty()) {
            format!("{pad} + {} ({})", second.trim(), input.theme_name)
        } else {
            format!("{pad} ({})", input.theme_name)
        }
    } else {
        format!("Voltgeist ({})", input.theme_name)
    };

    (details, state, small_text)
}

pub fn build_set_activity_json(
    input: &DiscordPresenceInput,
    live_game: Option<&str>,
    pid: u32,
    start_epoch: u64,
    nonce: u64,
) -> String {
    if !input.enabled {
        return serde_json::json!({
            "cmd": "SET_ACTIVITY",
            "args": {
                "pid": pid,
                "activity": null
            },
            "nonce": format!("voltgeist-clear-{nonce}")
        })
        .to_string();
    }

    let (details, state, small_text) = format_presence_lines(input, live_game);
    let pad = input.controller_name.trim();
    let large_text = if !pad.is_empty() {
        format!("{pad} • Voltgeist")
    } else {
        "Voltgeist Controller Studio".to_string()
    };
    serde_json::json!({
        "cmd": "SET_ACTIVITY",
        "args": {
            "pid": pid,
            "activity": {
                "details": details,
                "state": state,
                "timestamps": {
                    "start": start_epoch
                },
                "assets": {
                    "large_image": "x20ctl_logo",
                    "large_text": large_text,
                    "small_image": if input.connected { "pad_live" } else { "pad_standby" },
                    "small_text": small_text
                },
                "buttons": [
                    {
                        "label": "Get Voltgeist",
                        "url": "https://voltgeist.app"
                    }
                ]
            }
        },
        "nonce": format!("voltgeist-{nonce}")
    })
    .to_string()
}

#[cfg(target_os = "windows")]
struct DiscordPipe {
    file: std::fs::File,
    client_id: String,
}

#[cfg(target_os = "windows")]
impl DiscordPipe {
    fn connect(client_id: &str) -> Result<Self, String> {
        use std::fs::OpenOptions;
        let mut last_err = String::from("Discord IPC pipe not found");
        for idx in 0..10 {
            let path = format!(r"\\.\pipe\discord-ipc-{idx}");
            match OpenOptions::new().read(true).write(true).open(&path) {
                Ok(mut file) => {
                    let handshake = serde_json::json!({
                        "v": 1,
                        "client_id": client_id
                    })
                    .to_string();
                    let frame = encode_ipc_frame(OP_HANDSHAKE, &handshake);
                    file.write_all(&frame)
                        .map_err(|e| format!("Handshake write failed: {e}"))?;
                    let _ = file.flush();

                    // Read handshake READY response header + payload
                    let mut hdr = [0u8; 8];
                    file.read_exact(&mut hdr)
                        .map_err(|e| format!("Handshake read failed: {e}"))?;
                    let len = u32::from_le_bytes([hdr[4], hdr[5], hdr[6], hdr[7]]) as usize;
                    if len > 0 && len <= 65_536 {
                        let mut body = vec![0u8; len];
                        let _ = file.read_exact(&mut body);
                    }
                    return Ok(Self {
                        file,
                        client_id: client_id.to_string(),
                    });
                }
                Err(e) => {
                    last_err = e.to_string();
                }
            }
        }
        Err(format!("Discord not running ({last_err})"))
    }

    fn send_frame(&mut self, opcode: u32, payload_json: &str) -> Result<(), String> {
        let frame = encode_ipc_frame(opcode, payload_json);
        self.file
            .write_all(&frame)
            .map_err(|e| format!("Discord IPC write error: {e}"))?;
        let _ = self.file.flush();
        for _ in 0..4 {
            let mut hdr = [0u8; 8];
            self.file
                .read_exact(&mut hdr)
                .map_err(|e| format!("Discord IPC read error: {e}"))?;
            let resp_op = u32::from_le_bytes([hdr[0], hdr[1], hdr[2], hdr[3]]);
            let len = u32::from_le_bytes([hdr[4], hdr[5], hdr[6], hdr[7]]) as usize;
            let mut body = Vec::new();
            if len > 0 && len <= 65_536 {
                body.resize(len, 0);
                self.file
                    .read_exact(&mut body)
                    .map_err(|e| format!("Discord IPC body read error: {e}"))?;
            }
            if resp_op == OP_PING {
                let pong = encode_ipc_frame(
                    OP_PONG,
                    std::str::from_utf8(&body).unwrap_or("{}"),
                );
                let _ = self.file.write_all(&pong);
                let _ = self.file.flush();
                continue;
            }
            if resp_op == OP_CLOSE {
                return Err("Discord closed IPC pipe".into());
            }
            if let Ok(text) = std::str::from_utf8(&body) {
                if text.contains("\"evt\":\"ERROR\"") {
                    return Err("Discord rejected activity payload".into());
                }
            }
            return Ok(());
        }
        Ok(())
    }

    fn close(mut self) {
        let _ = self.file.write_all(&encode_ipc_frame(OP_CLOSE, "{}"));
    }
}

#[cfg(target_os = "linux")]
struct DiscordPipe {
    stream: std::os::unix::net::UnixStream,
    client_id: String,
}

#[cfg(target_os = "linux")]
impl DiscordPipe {
    fn connect(client_id: &str) -> Result<Self, String> {
        use std::os::unix::net::UnixStream;
        let mut bases = Vec::new();
        if let Ok(xdg) = std::env::var("XDG_RUNTIME_DIR") {
            bases.push(xdg.clone());
            bases.push(format!("{xdg}/app/com.discordapp.Discord"));
            bases.push(format!("{xdg}/snap.discord"));
        }
        bases.push("/tmp".to_string());

        let mut last_err = String::from("Discord Unix IPC socket not found");
        for base in bases {
            for idx in 0..10 {
                let path = format!("{base}/discord-ipc-{idx}");
                match UnixStream::connect(&path) {
                    Ok(mut stream) => {
                        let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
                        let _ = stream.set_write_timeout(Some(Duration::from_secs(3)));
                        let handshake = serde_json::json!({
                            "v": 1,
                            "client_id": client_id
                        })
                        .to_string();
                        let frame = encode_ipc_frame(OP_HANDSHAKE, &handshake);
                        stream
                            .write_all(&frame)
                            .map_err(|e| format!("Handshake write failed: {e}"))?;
                        let _ = stream.flush();

                        let mut hdr = [0u8; 8];
                        stream
                            .read_exact(&mut hdr)
                            .map_err(|e| format!("Handshake read failed: {e}"))?;
                        let len = u32::from_le_bytes([hdr[4], hdr[5], hdr[6], hdr[7]]) as usize;
                        if len > 0 && len <= 65_536 {
                            let mut body = vec![0u8; len];
                            let _ = stream.read_exact(&mut body);
                        }
                        return Ok(Self {
                            stream,
                            client_id: client_id.to_string(),
                        });
                    }
                    Err(e) => {
                        last_err = e.to_string();
                    }
                }
            }
        }
        Err(format!("Discord not running ({last_err})"))
    }

    fn send_frame(&mut self, opcode: u32, payload_json: &str) -> Result<(), String> {
        let frame = encode_ipc_frame(opcode, payload_json);
        self.stream
            .write_all(&frame)
            .map_err(|e| format!("Discord IPC write error: {e}"))?;
        let _ = self.stream.flush();
        for _ in 0..4 {
            let mut hdr = [0u8; 8];
            self.stream
                .read_exact(&mut hdr)
                .map_err(|e| format!("Discord IPC read error: {e}"))?;
            let resp_op = u32::from_le_bytes([hdr[0], hdr[1], hdr[2], hdr[3]]);
            let len = u32::from_le_bytes([hdr[4], hdr[5], hdr[6], hdr[7]]) as usize;
            let mut body = Vec::new();
            if len > 0 && len <= 65_536 {
                body.resize(len, 0);
                self.stream
                    .read_exact(&mut body)
                    .map_err(|e| format!("Discord IPC body read error: {e}"))?;
            }
            if resp_op == OP_PING {
                let pong = encode_ipc_frame(
                    OP_PONG,
                    std::str::from_utf8(&body).unwrap_or("{}"),
                );
                let _ = self.stream.write_all(&pong);
                let _ = self.stream.flush();
                continue;
            }
            if resp_op == OP_CLOSE {
                return Err("Discord closed IPC socket".into());
            }
            if let Ok(text) = std::str::from_utf8(&body) {
                if text.contains("\"evt\":\"ERROR\"") {
                    return Err("Discord rejected activity payload".into());
                }
            }
            return Ok(());
        }
        Ok(())
    }

    fn close(mut self) {
        let _ = self.stream.write_all(&encode_ipc_frame(OP_CLOSE, "{}"));
    }
}

fn unix_now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub struct DiscordRpcManager {
    tx: Sender<RpcCommand>,
    status: Arc<Mutex<DiscordRpcStatus>>,
    app_state: Arc<Mutex<AppState>>,
    last_input: Arc<Mutex<Option<DiscordPresenceInput>>>,
}

impl DiscordRpcManager {
    pub fn start(app_state: Arc<Mutex<AppState>>) -> Self {
        let (tx, rx): (Sender<RpcCommand>, Receiver<RpcCommand>) = mpsc::channel();
        let status = Arc::new(Mutex::new(DiscordRpcStatus::default()));
        let status_bg = Arc::clone(&status);
        let state_bg = Arc::clone(&app_state);
        let last_input: Arc<Mutex<Option<DiscordPresenceInput>>> = Arc::new(Mutex::new(None));
        let last_input_bg = Arc::clone(&last_input);

        thread::Builder::new()
            .name("x20-discord-rpc".into())
            .spawn(move || {
                let mut session_start_epoch = unix_now_secs();
                let pid = std::process::id();
                let mut nonce = 1u64;
                let mut latest: Option<DiscordPresenceInput> = None;
                let mut last_detected_game: Option<String> = None;
                let mut last_sent_sig = String::new();
                let mut last_sent_controller = String::new();
                let mut last_sent_at = Instant::now() - Duration::from_secs(60);
                let mut pending_confirm_at: Option<Instant> = None;
                let mut last_connect_attempt = Instant::now() - Duration::from_secs(60);

                #[cfg(any(target_os = "windows", target_os = "linux"))]
                let mut pipe: Option<DiscordPipe> = None;

                loop {
                    // Wake immediately on any controller switch/command; poll every 3s for game detection
                    let mut got_new_input = false;
                    let mut force_from_state;
                    let wait_dur = match pending_confirm_at {
                        Some(at) => at
                            .saturating_duration_since(Instant::now())
                            .min(Duration::from_secs(3)),
                        None => Duration::from_secs(3),
                    };
                    match rx.recv_timeout(wait_dur) {
                        Ok(first) => {
                            let mut cmd = first;
                            loop {
                                match cmd {
                                    RpcCommand::Update(msg) => {
                                        latest = Some(msg);
                                        force_from_state = false;
                                        got_new_input = true;
                                    }
                                    RpcCommand::SyncFromState => {
                                        force_from_state = true;
                                        got_new_input = true;
                                    }
                                }
                                match rx.try_recv() {
                                    Ok(newer) => cmd = newer,
                                    Err(_) => break,
                                }
                            }
                        }
                        Err(mpsc::RecvTimeoutError::Timeout) => {
                            // On idle timer ticks, stay synced with AppState in case hardware hot-swapped in tray
                            force_from_state = true;
                        }
                        Err(mpsc::RecvTimeoutError::Disconnected) => {
                            #[cfg(any(target_os = "windows", target_os = "linux"))]
                            if let Some(p) = pipe.take() {
                                p.close();
                            }
                            break;
                        }
                    }

                    let Some(raw_input) = latest.clone() else {
                        continue;
                    };
                    let effective = merge_live_slots_into_input(&raw_input, &state_bg, force_from_state);
                    if force_from_state {
                        latest = Some(effective.clone());
                        if let Ok(mut li) = last_input_bg.lock() {
                            *li = Some(effective.clone());
                        }
                    }
                    let input = &effective;

                    let resolved_id = if input.client_id.trim().is_empty() {
                        DEFAULT_DISCORD_APP_ID.to_string()
                    } else {
                        input.client_id.trim().to_string()
                    };

                    // Live strict 800-game catalog detection (strip base64 art URIs before copying out of AppState!)
                    let live_game: Option<String> = if input.enabled && input.track_games {
                        let installed: Vec<voltgeist_protocol::GameEntry> = state_bg
                            .lock()
                            .map(|s| {
                                s.games
                                    .iter()
                                    .map(|g| voltgeist_protocol::GameEntry {
                                        id: g.id.clone(),
                                        title: g.title.clone(),
                                        platform: g.platform.clone(),
                                        install_dir: g.install_dir.clone(),
                                        profile_name: String::new(),
                                        genre: String::new(),
                                        accent_hex: String::new(),
                                        matched_catalog_id: g.matched_catalog_id.clone(),
                                        launch_uri: String::new(),
                                        exe_path: g.exe_path.clone(),
                                        cover_data_uri: None,
                                        hero_data_uri: None,
                                        logo_data_uri: None,
                                    })
                                    .collect()
                            })
                            .unwrap_or_default();
                        detect_live_catalog800_game(&installed).map(|g| g.title)
                    } else {
                        None
                    };

                    if live_game != last_detected_game {
                        last_detected_game = live_game.clone();
                        session_start_epoch = unix_now_secs();
                    }

                    let (details, state, small_text) =
                        format_presence_lines(input, live_game.as_deref());

                    #[cfg(any(target_os = "windows", target_os = "linux"))]
                    {
                        if !input.enabled {
                            if let Some(mut p) = pipe.take() {
                                nonce = nonce.wrapping_add(1);
                                let clear_json = build_set_activity_json(
                                    input,
                                    None,
                                    pid,
                                    session_start_epoch,
                                    nonce,
                                );
                                let _ = p.send_frame(OP_FRAME, &clear_json);
                                p.close();
                            }
                            last_sent_sig.clear();
                            last_sent_controller.clear();
                            pending_confirm_at = None;
                            if let Ok(mut st) = status_bg.lock() {
                                st.enabled = false;
                                st.track_games = input.track_games;
                                st.detected_game = None;
                                st.connected_to_discord = false;
                                st.client_id = resolved_id;
                                st.details = details;
                                st.state = state;
                                st.status_message = "Discord Rich Presence disabled".into();
                            }
                            continue;
                        }

                        // Reconnect if client_id changed or pipe not open
                        let need_reconnect = match pipe.as_ref() {
                            Some(p) => p.client_id != resolved_id,
                            None => true,
                        };
                        let mut freshly_connected = false;
                        if need_reconnect {
                            if let Some(old) = pipe.take() {
                                old.close();
                            }
                            // Back off Discord pipe discovery when Discord is closed (retry every 12s or on explicit config change)
                            if !got_new_input && last_connect_attempt.elapsed() < Duration::from_secs(12) {
                                if let Ok(mut st) = status_bg.lock() {
                                    st.enabled = true;
                                    st.track_games = input.track_games;
                                    st.detected_game = live_game.clone();
                                    st.connected_to_discord = false;
                                    st.client_id = resolved_id;
                                    st.details = details;
                                    st.state = state;
                                }
                                continue;
                            }
                            last_connect_attempt = Instant::now();
                            match DiscordPipe::connect(&resolved_id) {
                                Ok(new_pipe) => {
                                    pipe = Some(new_pipe);
                                    freshly_connected = true;
                                }
                                Err(err) => {
                                    if let Ok(mut st) = status_bg.lock() {
                                        st.enabled = true;
                                        st.track_games = input.track_games;
                                        st.detected_game = live_game.clone();
                                        st.connected_to_discord = false;
                                        st.client_id = resolved_id;
                                        st.details = details;
                                        st.state = state;
                                        st.status_message = err;
                                    }
                                    continue;
                                }
                            }
                        }

                        let payload_sig = compute_payload_signature(
                            &resolved_id,
                            input,
                            &details,
                            &state,
                            &small_text,
                            session_start_epoch,
                        );
                        let sig_changed = payload_sig != last_sent_sig;
                        let controller_changed = !input
                            .controller_name
                            .trim()
                            .eq_ignore_ascii_case(&last_sent_controller);
                        let confirm_due = pending_confirm_at
                            .map(|at| Instant::now() >= at)
                            .unwrap_or(false);

                        // Deduplicate identical payloads so Discord's IPC rate-limit bucket stays fresh
                        // for instant controller switches (<10ms latency).
                        let should_push = freshly_connected
                            || sig_changed
                            || confirm_due
                            || last_sent_at.elapsed() >= Duration::from_secs(60);

                        if should_push {
                            let rapid_switch = sig_changed
                                && !freshly_connected
                                && (controller_changed || last_sent_at.elapsed() < Duration::from_secs(16));
                            nonce = nonce.wrapping_add(1);
                            let activity_json = build_set_activity_json(
                                input,
                                live_game.as_deref(),
                                pid,
                                session_start_epoch,
                                nonce,
                            );

                            let mut send_result = if let Some(ref mut p) = pipe {
                                p.send_frame(OP_FRAME, &activity_json)
                            } else {
                                Err("Discord pipe disconnected".into())
                            };

                            // Immediate single reconnect + retry on broken pipe so controller switches never drop
                            if send_result.is_err() {
                                pipe = None;
                                if let Ok(mut fresh_pipe) = DiscordPipe::connect(&resolved_id) {
                                    nonce = nonce.wrapping_add(1);
                                    let retry_json = build_set_activity_json(
                                        input,
                                        live_game.as_deref(),
                                        pid,
                                        session_start_epoch,
                                        nonce,
                                    );
                                    send_result = fresh_pipe.send_frame(OP_FRAME, &retry_json);
                                    if send_result.is_ok() {
                                        pipe = Some(fresh_pipe);
                                    }
                                }
                            }

                            match send_result {
                                Ok(()) => {
                                    last_sent_sig = payload_sig;
                                    last_sent_controller = input.controller_name.trim().to_string();
                                    last_sent_at = Instant::now();
                                    // If switched inside Discord's 15s gateway throttle window, schedule one
                                    // quiet confirmation push 16s later so Discord always settles on the new pad.
                                    pending_confirm_at = if rapid_switch {
                                        Some(Instant::now() + Duration::from_secs(16))
                                    } else {
                                        None
                                    };
                                    if let Ok(mut st) = status_bg.lock() {
                                        st.enabled = true;
                                        st.track_games = input.track_games;
                                        st.detected_game = live_game.clone();
                                        st.connected_to_discord = true;
                                        st.client_id = resolved_id;
                                        st.details = details;
                                        st.state = state;
                                        st.status_message = if !input.track_games {
                                            "Connected (Voltgeist only, game tracking hidden)".into()
                                        } else if let Some(ref g) = live_game {
                                            format!("Connected · Tracking {g}")
                                        } else {
                                            "Connected to Discord Rich Presence".into()
                                        };
                                    }
                                }
                                Err(err) => {
                                    pipe = None;
                                    last_sent_sig.clear();
                                    last_sent_controller.clear();
                                    pending_confirm_at = None;
                                    if let Ok(mut st) = status_bg.lock() {
                                        st.enabled = true;
                                        st.track_games = input.track_games;
                                        st.detected_game = live_game.clone();
                                        st.connected_to_discord = false;
                                        st.client_id = resolved_id;
                                        st.details = details;
                                        st.state = state;
                                        st.status_message = format!("Reconnecting ({err})");
                                    }
                                }
                            }
                        }
                    }

                    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
                    {
                        let _ = (
                            got_new_input,
                            &small_text,
                            &mut last_sent_sig,
                            &mut last_sent_controller,
                            &mut last_sent_at,
                            &mut pending_confirm_at,
                        );
                        if let Ok(mut st) = status_bg.lock() {
                            st.enabled = input.enabled;
                            st.track_games = input.track_games;
                            st.detected_game = live_game.clone();
                            st.connected_to_discord = false;
                            st.client_id = resolved_id;
                            st.details = details;
                            st.state = state;
                            st.status_message =
                                "Discord IPC active on Windows desktop host".into();
                        }
                    }
                }
            })
            .ok();

        Self {
            tx,
            status,
            app_state,
            last_input,
        }
    }

    pub fn update(&self, input: DiscordPresenceInput) -> DiscordRpcStatus {
        let effective = merge_live_slots_into_input(&input, &self.app_state, false);
        if let Ok(mut li) = self.last_input.lock() {
            *li = Some(effective.clone());
        }
        let current_detected = self
            .status
            .lock()
            .ok()
            .and_then(|s| s.detected_game.clone())
            .filter(|_| effective.enabled && effective.track_games);
        let (details, state, _) =
            format_presence_lines(&effective, current_detected.as_deref());
        let cid = if effective.client_id.trim().is_empty() {
            DEFAULT_DISCORD_APP_ID.to_string()
        } else {
            effective.client_id.trim().to_string()
        };
        if let Ok(mut st) = self.status.lock() {
            st.enabled = effective.enabled;
            st.track_games = effective.track_games;
            if !effective.track_games || !effective.enabled {
                st.detected_game = None;
            }
            st.client_id = cid;
            st.details = details;
            st.state = state;
            if !effective.enabled {
                st.connected_to_discord = false;
                st.status_message = "Discord Rich Presence disabled".into();
            }
        }
        let _ = self.tx.send(RpcCommand::Update(effective));
        self.status()
    }

    /// Immediately refreshes Discord Rich Presence from Rust `AppState`'s current active slot.
    /// Called on `select_slot`, `add_controller_to_slot`, `remove_slot`, and physical USB hot-swaps
    /// so Discord switches instantaneously without waiting for frontend polling.
    pub fn notify_state_changed(&self) {
        let base_opt = self.last_input.lock().ok().and_then(|g| g.clone());
        if let Some(base) = base_opt {
            let effective = merge_live_slots_into_input(&base, &self.app_state, true);
            if let Ok(mut li) = self.last_input.lock() {
                *li = Some(effective.clone());
            }
            let current_detected = self
                .status
                .lock()
                .ok()
                .and_then(|s| s.detected_game.clone())
                .filter(|_| effective.enabled && effective.track_games);
            let (details, state, _) =
                format_presence_lines(&effective, current_detected.as_deref());
            if let Ok(mut st) = self.status.lock() {
                st.details = details;
                st.state = state;
            }
        }
        let _ = self.tx.send(RpcCommand::SyncFromState);
    }

    pub fn status(&self) -> DiscordRpcStatus {
        self.status
            .lock()
            .map(|s| s.clone())
            .unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_little_endian_discord_ipc_frame() {
        let frame = encode_ipc_frame(OP_HANDSHAKE, r#"{"v":1}"#);
        assert_eq!(&frame[0..4], &0u32.to_le_bytes());
        assert_eq!(&frame[4..8], &7u32.to_le_bytes());
        assert_eq!(&frame[8..], br#"{"v":1}"#);
    }

    #[test]
    fn formats_live_controller_battery_and_game_presence() {
        let input = DiscordPresenceInput {
            enabled: true,
            track_games: true,
            client_id: String::new(),
            controller_name: "EasySMX X20 Pro".into(),
            model_id: "x20_pro".into(),
            connected: true,
            transport: "Bluetooth".into(),
            battery_pct: Some(82),
            polling_hz: 1000,
            extra_controllers: Vec::new(),
            profile_name: "FPS".into(),
            active_game: None,
            theme_name: "Horizon".into(),
        };
        let (details, state, _) = format_presence_lines(&input, Some("Rocket League"));
        assert_eq!(details, "Playing Rocket League");
        assert_eq!(state, "EasySMX X20 Pro • Bluetooth • 82%");
        assert!(!state.contains("Profile:"));
        assert!(!state.contains("Offline"));

        let json_str =
            build_set_activity_json(&input, Some("Rocket League"), 1234, 1_700_000_000, 9);
        assert!(json_str.contains("Playing Rocket League"));
        assert!(json_str.contains("x20ctl_logo"));
        assert!(json_str.contains("EasySMX X20 Pro • Voltgeist"));
        assert!(json_str.contains("Get Voltgeist"));
    }

    #[test]
    fn every_catalog_controller_including_all_gamesir_models_appears_in_discord_presence() {
        let catalog = voltgeist_protocol::controller_catalog();
        assert!(catalog.len() >= 14, "expected all EasySMX + GameSir + Generic controllers");
        for required_gamesir in [
            "GameSir G7 Pro 8K",
            "GameSir G7 Pro",
            "GameSir Cyclone 2",
            "GameSir Tarantula Pro 8K",
            "GameSir G7 SE",
        ] {
            assert!(
                catalog.iter().any(|c| c.name == required_gamesir),
                "missing GameSir model in catalog: {required_gamesir}"
            );
        }
        for entry in catalog {
            let input = DiscordPresenceInput {
                enabled: true,
                track_games: true,
                client_id: String::new(),
                controller_name: entry.name.clone(),
                model_id: format!("{:?}", entry.id),
                connected: true,
                transport: "2.4 GHz".into(),
                battery_pct: Some(91),
                polling_hz: if entry.name.contains("8K") || entry.name.contains("Dune") {
                    8000
                } else {
                    1000
                },
                extra_controllers: Vec::new(),
                profile_name: "Default".into(),
                active_game: None,
                theme_name: "Horizon".into(),
            };
            let (details, state, small) = format_presence_lines(&input, Some("Counter-Strike 2"));
            assert_eq!(details, "Playing Counter-Strike 2");
            assert!(
                state.contains(&entry.name),
                "Discord state must include controller name: {}",
                entry.name
            );
            assert!(small.contains(&entry.name));
            if entry.name.contains("8K") {
                assert!(state.contains("8000 Hz"));
            }
            let payload = build_set_activity_json(&input, Some("Counter-Strike 2"), 42, 1_700_000_000, 3);
            assert!(payload.contains(&entry.name));
        }
    }

    #[test]
    fn privacy_mode_hides_game_and_shows_using_voltgeist_only() {
        let input = DiscordPresenceInput {
            enabled: true,
            track_games: false,
            client_id: String::new(),
            controller_name: "EasySMX X20 Pro".into(),
            model_id: "x20_pro".into(),
            connected: true,
            transport: "2.4 GHz".into(),
            battery_pct: Some(90),
            polling_hz: 1000,
            extra_controllers: Vec::new(),
            profile_name: "Default".into(),
            active_game: None,
            theme_name: "Horizon".into(),
        };
        // Even if a live game string were passed, track_games=false must NEVER display it
        let (details, state, _) = format_presence_lines(&input, Some("Rocket League"));
        assert_eq!(details, "Using Voltgeist");
        assert!(!details.contains("Rocket League"));
        assert!(!state.contains("Rocket League"));
        assert_eq!(state, "EasySMX X20 Pro • 2.4 GHz • 90%");
    }

    #[test]
    fn idle_voltgeist_with_chosen_controller_shows_controller_without_offline_or_profile() {
        let input = DiscordPresenceInput {
            enabled: true,
            track_games: true,
            client_id: String::new(),
            controller_name: "GameSir G7 Pro 8K".into(),
            model_id: "gamesir_g7_pro_8k".into(),
            connected: false,
            transport: "Offline".into(),
            battery_pct: None,
            polling_hz: 8000,
            extra_controllers: Vec::new(),
            profile_name: "Default".into(),
            active_game: None,
            theme_name: "Horizon".into(),
        };
        let (details, state, _) = format_presence_lines(&input, None);
        assert_eq!(details, "Using Voltgeist");
        assert_eq!(state, "GameSir G7 Pro 8K");
        assert!(!state.contains("Offline"));
        assert!(!state.contains("Profile"));
    }

    #[test]
    fn disabled_presence_clears_discord_activity() {
        let input = DiscordPresenceInput {
            enabled: false,
            track_games: true,
            client_id: String::new(),
            controller_name: "EasySMX X20 Pro".into(),
            model_id: "x20_pro".into(),
            connected: false,
            transport: "Offline".into(),
            battery_pct: None,
            polling_hz: 0,
            extra_controllers: Vec::new(),
            profile_name: "Default".into(),
            active_game: None,
            theme_name: "Horizon".into(),
        };
        let json_str = build_set_activity_json(&input, None, 1234, 0, 2);
        assert!(json_str.contains("\"activity\":null"));
    }

    fn make_test_app_state(slots: Vec<voltgeist_protocol::PlayerSlot>, active_slot: u8) -> Arc<Mutex<AppState>> {
        Arc::new(Mutex::new(AppState {
            slots,
            active_slot,
            games: Vec::new(),
            daily_pick: None,
            catalog_game_count: 800,
            demo_scenario: "LIVE INPUT".into(),
            protocol_verified: true,
            milestone: "V0.028".into(),
        }))
    }

    #[test]
    fn explicit_controller_switch_never_reverts_to_connected_easysmx_x20() {
        let x20_live = voltgeist_protocol::make_slot_with_link(
            1,
            voltgeist_protocol::ControllerModelId::X20,
            None,
            ConnectionMode::Dongle24G,
            true,
            Some(88),
            None,
        );
        let state = make_test_app_state(vec![x20_live], 1);

        let user_switched = DiscordPresenceInput {
            enabled: true,
            track_games: true,
            client_id: String::new(),
            controller_name: "GameSir G7 Pro 8K".into(),
            model_id: "gamesir_g7_pro_8k".into(),
            connected: false,
            transport: "Offline".into(),
            battery_pct: None,
            polling_hz: 8000,
            extra_controllers: Vec::new(),
            profile_name: "Default".into(),
            active_game: None,
            theme_name: "Horizon".into(),
        };

        let merged = merge_live_slots_into_input(&user_switched, &state, false);
        assert_eq!(merged.controller_name, "GameSir G7 Pro 8K");
        assert!(!merged.connected);
        let (_, line, small) = format_presence_lines(&merged, None);
        assert_eq!(line, "GameSir G7 Pro 8K");
        assert!(small.contains("GameSir G7 Pro 8K"));
        assert!(!line.contains("EasySMX X20"));
    }

    #[test]
    fn force_sync_from_state_switches_controllers_immediately_and_clears_when_empty() {
        let x20 = voltgeist_protocol::make_slot_with_link(
            1,
            voltgeist_protocol::ControllerModelId::X20,
            None,
            ConnectionMode::Dongle24G,
            true,
            None,
            None,
        );
        let mut cyclone = voltgeist_protocol::make_slot_with_link(
            2,
            voltgeist_protocol::ControllerModelId::GamesirCyclone2,
            None,
            ConnectionMode::UsbWired,
            true,
            Some(95),
            None,
        );
        cyclone.polling_hz = 1000;
        let state = make_test_app_state(vec![x20, cyclone], 2);

        let old_input = DiscordPresenceInput {
            enabled: true,
            track_games: true,
            client_id: String::new(),
            controller_name: "EasySMX X20".into(),
            model_id: "x20".into(),
            connected: true,
            transport: "2.4 GHz".into(),
            battery_pct: None,
            polling_hz: 1000,
            extra_controllers: Vec::new(),
            profile_name: "Default".into(),
            active_game: None,
            theme_name: "Horizon".into(),
        };

        let switched = merge_live_slots_into_input(&old_input, &state, true);
        assert_eq!(switched.controller_name, "GameSir Cyclone 2");
        assert_eq!(switched.transport, "USB");
        assert_eq!(switched.battery_pct, Some(95));
        assert_eq!(switched.extra_controllers, vec!["EasySMX X20".to_string()]);

        let (_, s_line, small) = format_presence_lines(&switched, None);
        assert_eq!(s_line, "GameSir Cyclone 2 • USB • 95% • +1 pad");
        assert!(small.contains("GameSir Cyclone 2 + EasySMX X20"));

        // Payload signature changes between X20 and Cyclone 2, preventing stale Discord caching
        let sig_old = compute_payload_signature(DEFAULT_DISCORD_APP_ID, &old_input, "Using Voltgeist", "EasySMX X20 • 2.4 GHz", "EasySMX X20 (Horizon)", 100);
        let sig_new = compute_payload_signature(DEFAULT_DISCORD_APP_ID, &switched, "Using Voltgeist", &s_line, &small, 100);
        assert_ne!(sig_old, sig_new);

        // Removing all controllers clears Discord line cleanly back to Controller Studio
        if let Ok(mut st) = state.lock() {
            st.slots.clear();
            st.active_slot = 0;
        }
        let cleared = merge_live_slots_into_input(&switched, &state, true);
        assert!(cleared.controller_name.is_empty());
        let (_, empty_line, _) = format_presence_lines(&cleared, None);
        assert_eq!(empty_line, "Controller Studio");
    }
}
