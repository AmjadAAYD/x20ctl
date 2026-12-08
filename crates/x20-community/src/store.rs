use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use crate::client::{
    build_worker_request, execute_worker_request, WorkerHttpResponse, X20AdminWorkerConfig,
    DEFAULT_WORKER_URL,
};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum CommunityItemKind {
    FullSetups,
    Profiles,
    Curves,
    ScreenMedia,
    RgbLighting,
    Vibration,
    Macros,
    CuratedPacks,
}

impl CommunityItemKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::FullSetups => "Full Setups",
            Self::Profiles => "Profiles",
            Self::Curves => "Analog Curves",
            Self::ScreenMedia => "Screen Art",
            Self::RgbLighting => "RGB Lighting",
            Self::Vibration => "Vibration",
            Self::Macros => "Macros",
            Self::CuratedPacks => "Curated Packs",
        }
    }

    pub fn from_label(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "profiles" | "profile" => Some(Self::Profiles),
            "curves" | "curve" | "analog curves" | "analog curve" => Some(Self::Curves),
            "macros" | "macro" => Some(Self::Macros),
            "screen media" | "screen_media" | "screenmedia" | "screen" | "screen art" => {
                Some(Self::ScreenMedia)
            }
            "rgb" | "rgb lighting" | "lighting" => Some(Self::RgbLighting),
            "vibration" | "haptics" => Some(Self::Vibration),
            "full setups" | "full_setups" | "fullsetups" | "full setup" | "setup" | "setups" => {
                Some(Self::FullSetups)
            }
            "curated packs" | "curated pack" | "packs" | "pack" => Some(Self::CuratedPacks),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CommunityItem {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub description: String,
    pub author: String,
    pub author_role: String,
    pub author_badge_id: String,
    pub author_avatar_badge: String,
    pub target_model: String,
    pub target_mode: String,
    pub game_tag: String,
    pub featured: bool,
    pub verified_count: u32,
    pub votes: u32,
    pub installs: u32,
    pub payload_json: String,
    pub created_at: String,
    pub voted_by_me: bool,
    pub installed_by_me: bool,
    #[serde(default)]
    pub asset_url: Option<String>,
    #[serde(default)]
    pub media_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PublicChatMessage {
    pub id: String,
    pub channel_id: String,
    pub author: String,
    pub role_label: String,
    pub role_color: String,
    pub badge_id: String,
    pub avatar_verified: bool,
    pub body: String,
    pub sent_at: String,
    pub pinned: bool,
    pub reply_to_author: Option<String>,
    pub reply_to_snippet: Option<String>,
    pub reactions: BTreeMap<String, u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CommunityMember {
    pub uid: String,
    pub handle: String,
    pub role_label: String,
    pub role_color: String,
    pub badge_id: String,
    pub online: bool,
    pub karma: u32,
    pub uploads: u32,
    #[serde(default)]
    pub installs_received: u32,
    #[serde(default)]
    pub pfp_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CommunityRequestItem {
    pub id: String,
    pub title: String,
    pub game_tag: String,
    pub target_model: String,
    pub author: String,
    pub bounty_votes: u32,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct IdentityVaultProfile {
    pub uid: String,
    pub handle: String,
    pub role_label: String,
    pub badges: Vec<String>,
    pub recovery_key: String,
    pub vault_layers: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommunityFeedResponse {
    pub items: Vec<CommunityItem>,
    pub worker_url: String,
    pub sync_mode: String,
    pub total_items: usize,
    pub dm_policy: String,
    pub online_count: usize,
    pub members: Vec<CommunityMember>,
    pub requests: Vec<CommunityRequestItem>,
    pub identity: Option<IdentityVaultProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommunityActionResult {
    pub ok: bool,
    pub message: String,
    pub item: Option<CommunityItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct PersistedCommunityState {
    #[serde(default)]
    items: Vec<CommunityItem>,
    #[serde(default)]
    chat: Vec<PublicChatMessage>,
    #[serde(default)]
    voted_pairs: Vec<(String, String)>,
    #[serde(default)]
    installed_pairs: Vec<(String, String)>,
    #[serde(default)]
    identity: Option<IdentityVaultProfile>,
    #[serde(default)]
    requests: Vec<CommunityRequestItem>,
    #[serde(default)]
    members: Vec<CommunityMember>,
}

/// Shared local X20CTL storage directory (supports portable `./data` folder next to executable).
pub fn community_data_dir() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            let portable = parent.join("data");
            if portable.is_dir() {
                return portable;
            }
        }
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(local).join("X20Ctl")
    } else if let Ok(home) = std::env::var("HOME") {
        PathBuf::from(home).join(".local").join("share").join("X20Ctl")
    } else {
        std::env::temp_dir().join("x20ctl")
    }
}

fn now_unix_string() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs().to_string())
        .unwrap_or_else(|_| "0".into())
}

/// Reads the user's real existing X20CTL V0.027 identity vault from disk if present.
fn load_existing_x20ctl_identity() -> Option<IdentityVaultProfile> {
    let mut candidates = Vec::new();
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        candidates.push(PathBuf::from(&local).join("X20Ctl").join("community-identity.json"));
        candidates.push(PathBuf::from(&local).join("X20CTL").join("community-identity.json"));
    }
    if let Ok(roaming) = std::env::var("APPDATA") {
        candidates.push(
            PathBuf::from(&roaming)
                .join("X20CTL-Vault")
                .join("community-identity.v1.json"),
        );
    }
    for path in candidates {
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) else {
            continue;
        };
        let uid = v
            .get("Uid")
            .or_else(|| v.get("uid"))
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let handle = v
            .get("Handle")
            .or_else(|| v.get("handle"))
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if !uid.is_empty() && !handle.is_empty() {
            return Some(IdentityVaultProfile {
                uid,
                handle,
                role_label: "Registered Maker".into(),
                badges: Vec::new(),
                recovery_key: "Loaded from local X20CTL Vault".into(),
                vault_layers: vec![path.to_string_lossy().to_string()],
            });
        }
    }
    None
}

fn map_worker_badge_key(badge_id: &str) -> String {
    let trimmed = badge_id.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if trimmed == "amjad-verified" {
        return "badge-owner".into();
    }
    if trimmed.starts_with("badge-") {
        trimmed.to_string()
    } else {
        format!("badge-{trimmed}")
    }
}

fn resolve_asset_url(base_url: &str, raw: Option<&str>) -> Option<String> {
    let url = raw?.trim();
    if url.is_empty() {
        return None;
    }
    if url.starts_with("http://") || url.starts_with("https://") {
        Some(url.to_string())
    } else {
        let base = base_url.trim_end_matches('/');
        if url.starts_with('/') {
            Some(format!("{base}{url}"))
        } else {
            Some(format!("{base}/{url}"))
        }
    }
}

fn parse_worker_catalog_json(base_url: &str, body: &str) -> Option<(Vec<CommunityItem>, usize)> {
    let v: serde_json::Value = serde_json::from_str(body).ok()?;
    let online_count = v.get("onlineCount").and_then(|x| x.as_u64()).unwrap_or(0) as usize;
    let arr = v.get("items")?.as_array()?;
    let mut items = Vec::with_capacity(arr.len());
    for entry in arr {
        let id = entry.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string();
        if id.is_empty() {
            continue;
        }
        let raw_cat = entry.get("category").and_then(|x| x.as_str()).unwrap_or("setup");
        let kind = CommunityItemKind::from_label(raw_cat)
            .map(|k| k.label().to_string())
            .unwrap_or_else(|| raw_cat.to_string());
        let media_type = entry
            .get("mediaType")
            .and_then(|x| x.as_str())
            .unwrap_or("none")
            .to_string();
        let creator = entry.get("creator");
        let author = creator
            .and_then(|c| c.get("handle"))
            .and_then(|x| x.as_str())
            .unwrap_or("Maker")
            .to_string();
        let author_role = creator
            .and_then(|c| c.get("roleTitle"))
            .and_then(|x| x.as_str())
            .unwrap_or("Member")
            .to_string();
        let raw_badge = creator
            .and_then(|c| c.get("equippedBadge"))
            .and_then(|x| x.as_str())
            .unwrap_or("");
        let author_badge_id = map_worker_badge_key(raw_badge);
        let game_tag = entry
            .get("gameTags")
            .and_then(|x| x.as_array())
            .and_then(|a| a.first())
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string();
        let share_code = entry
            .get("shareCode")
            .and_then(|x| x.as_str())
            .map(|s| s.trim())
            .filter(|s| !s.is_empty());
        let payload_json = match (entry.get("payload").filter(|p| !p.is_null()), share_code) {
            (Some(p), Some(code)) => {
                let mut cloned = p.clone();
                if let Some(obj) = cloned.as_object_mut() {
                    obj.insert("shareCode".into(), serde_json::Value::String(code.to_string()));
                }
                cloned.to_string()
            }
            (Some(p), None) => p.to_string(),
            (None, Some(code)) => serde_json::json!({ "shareCode": code }).to_string(),
            (None, None) => "{}".into(),
        };
        let asset_url = resolve_asset_url(
            base_url,
            entry.get("assetUrl").and_then(|x| x.as_str()),
        );
        let raw_score = entry
            .get("score")
            .and_then(|x| x.as_i64())
            .unwrap_or_else(|| entry.get("upvotes").and_then(|x| x.as_i64()).unwrap_or(0));

        items.push(CommunityItem {
            id,
            kind,
            title: entry.get("title").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            description: entry.get("description").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            author,
            author_role,
            author_badge_id,
            author_avatar_badge: if media_type != "none" {
                media_type.to_uppercase()
            } else {
                raw_cat.to_uppercase()
            },
            target_model: entry
                .get("modelId")
                .and_then(|x| x.as_str())
                .unwrap_or("x20-pro")
                .replace('-', "_"),
            target_mode: entry
                .get("connectionMode")
                .and_then(|x| x.as_str())
                .unwrap_or("native")
                .to_string(),
            game_tag,
            featured: entry.get("featuredRank").and_then(|x| x.as_i64()).unwrap_or(0) > 0,
            verified_count: entry.get("worksCount").and_then(|x| x.as_u64()).unwrap_or(0) as u32,
            votes: raw_score.max(0) as u32,
            installs: entry.get("installs").and_then(|x| x.as_u64()).unwrap_or(0) as u32,
            payload_json,
            created_at: entry.get("createdAt").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            voted_by_me: false,
            installed_by_me: false,
            asset_url,
            media_type,
        });
    }
    Some((items, online_count))
}

fn parse_worker_members_json(base_url: &str, body: &str) -> Option<(Vec<CommunityMember>, usize)> {
    let v: serde_json::Value = serde_json::from_str(body).ok()?;
    let online_count = v.get("onlineCount").and_then(|x| x.as_u64()).unwrap_or(0) as usize;
    let mut members = Vec::new();
    for (key, is_online) in [("online", true), ("offline", false)] {
        if let Some(arr) = v.get(key).and_then(|x| x.as_array()) {
            for m in arr {
                let uid = m.get("uid").and_then(|x| x.as_str()).unwrap_or("").to_string();
                let handle = m.get("handle").and_then(|x| x.as_str()).unwrap_or("").to_string();
                if handle.is_empty() {
                    continue;
                }
                let raw_badge = m.get("equippedBadge").and_then(|x| x.as_str()).unwrap_or("");
                members.push(CommunityMember {
                    uid,
                    handle,
                    role_label: m
                        .get("roleTitle")
                        .and_then(|x| x.as_str())
                        .unwrap_or("Member")
                        .to_string(),
                    role_color: m
                        .get("roleColor")
                        .and_then(|x| x.as_str())
                        .unwrap_or("#93C5FD")
                        .to_string(),
                    badge_id: map_worker_badge_key(raw_badge),
                    online: is_online || m.get("isOnline").and_then(|x| x.as_bool()).unwrap_or(false),
                    karma: m.get("karma").and_then(|x| x.as_u64()).unwrap_or(0) as u32,
                    uploads: m.get("approvedCount").and_then(|x| x.as_u64()).unwrap_or(0) as u32,
                    installs_received: m
                        .get("installsReceived")
                        .and_then(|x| x.as_u64())
                        .unwrap_or(0) as u32,
                    pfp_url: resolve_asset_url(
                        base_url,
                        m.get("pfpUrl").and_then(|x| x.as_str()),
                    ),
                });
            }
        }
    }
    Some((members, online_count))
}

fn parse_worker_leaderboard_json(body: &str) -> Vec<(String, u32, u32, u32)> {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(body) else {
        return Vec::new();
    };
    let Some(arr) = v.get("makers").and_then(|x| x.as_array()) else {
        return Vec::new();
    };
    arr.iter()
        .filter_map(|m| {
            let uid = m.get("uid")?.as_str()?.to_string();
            let karma = m.get("karma").and_then(|x| x.as_u64()).unwrap_or(0) as u32;
            let uploads = m.get("approvedCount").and_then(|x| x.as_u64()).unwrap_or(0) as u32;
            let installs = m.get("installsReceived").and_then(|x| x.as_u64()).unwrap_or(0) as u32;
            Some((uid, karma, uploads, installs))
        })
        .collect()
}

fn parse_worker_requests_json(body: &str) -> Option<Vec<CommunityRequestItem>> {
    let v: serde_json::Value = serde_json::from_str(body).ok()?;
    let arr = v.get("requests")?.as_array()?;
    let mut out = Vec::with_capacity(arr.len());
    for r in arr {
        let id = r.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string();
        let title = r.get("title").and_then(|x| x.as_str()).unwrap_or("").to_string();
        if id.is_empty() || title.is_empty() {
            continue;
        }
        out.push(CommunityRequestItem {
            id,
            title,
            game_tag: r.get("gameTag").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            target_model: r
                .get("modelId")
                .and_then(|x| x.as_str())
                .unwrap_or("x20-pro")
                .replace('-', "_"),
            author: r
                .get("creator")
                .and_then(|c| c.get("handle"))
                .and_then(|x| x.as_str())
                .unwrap_or("Member")
                .to_string(),
            bounty_votes: r.get("upvotes").and_then(|x| x.as_u64()).unwrap_or(0) as u32,
            status: r.get("status").and_then(|x| x.as_str()).unwrap_or("open").to_string(),
        });
    }
    Some(out)
}

fn parse_worker_lounge_json(channel_id: &str, body: &str) -> Option<Vec<PublicChatMessage>> {
    let v: serde_json::Value = serde_json::from_str(body).ok()?;
    let arr = v.get("messages")?.as_array()?;
    let mut out = Vec::with_capacity(arr.len());
    for m in arr {
        let id = m.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string();
        let text = m.get("body").and_then(|x| x.as_str()).unwrap_or("").to_string();
        if id.is_empty() {
            continue;
        }
        let creator = m.get("creator");
        let author = creator
            .and_then(|c| c.get("handle"))
            .and_then(|x| x.as_str())
            .unwrap_or("Member")
            .to_string();
        let role_label = creator
            .and_then(|c| c.get("roleTitle"))
            .and_then(|x| x.as_str())
            .unwrap_or("Member")
            .to_string();
        let role_color = creator
            .and_then(|c| c.get("roleColor"))
            .and_then(|x| x.as_str())
            .unwrap_or("#93C5FD")
            .to_string();
        let badge_id = map_worker_badge_key(
            creator
                .and_then(|c| c.get("equippedBadge"))
                .and_then(|x| x.as_str())
                .unwrap_or(""),
        );
        let mut reactions = BTreeMap::new();
        if let Some(obj) = m.get("reactions").and_then(|x| x.as_object()) {
            for (emoji, users) in obj {
                let count = users.as_array().map(|a| a.len() as u32).unwrap_or(0);
                if count > 0 {
                    reactions.insert(emoji.clone(), count);
                }
            }
        }
        out.push(PublicChatMessage {
            id,
            channel_id: m
                .get("channel")
                .and_then(|x| x.as_str())
                .unwrap_or(channel_id)
                .to_string(),
            author,
            role_label,
            role_color,
            badge_id,
            avatar_verified: creator
                .and_then(|c| c.get("isOwner"))
                .and_then(|x| x.as_bool())
                .unwrap_or(false),
            body: text,
            sent_at: m.get("createdAt").and_then(|x| x.as_str()).unwrap_or("").to_string(),
            pinned: m.get("pinned").and_then(|x| x.as_bool()).unwrap_or(false),
            reply_to_author: m
                .get("replyToHandle")
                .and_then(|x| x.as_str())
                .map(|s| s.to_string()),
            reply_to_snippet: m
                .get("replyToBody")
                .and_then(|x| x.as_str())
                .map(|s| s.to_string()),
            reactions,
        });
    }
    Some(out)
}

#[derive(Debug, Clone)]
pub struct CommunityStore {
    pub worker: X20AdminWorkerConfig,
    persist_path: Option<PathBuf>,
    items: Vec<CommunityItem>,
    chat: Vec<PublicChatMessage>,
    voted_pairs: HashSet<(String, String)>,
    installed_pairs: HashSet<(String, String)>,
    members: Vec<CommunityMember>,
    requests: Vec<CommunityRequestItem>,
    identity: Option<IdentityVaultProfile>,
    online_count: usize,
    last_live_sync: Option<Instant>,
    last_sync_ok: bool,
}

impl CommunityStore {
    pub fn in_memory() -> Self {
        let mut worker = X20AdminWorkerConfig::default();
        worker.offline_mode = true;
        Self {
            worker,
            persist_path: None,
            items: Vec::new(),
            chat: Vec::new(),
            voted_pairs: HashSet::new(),
            installed_pairs: HashSet::new(),
            members: Vec::new(),
            requests: Vec::new(),
            identity: None,
            online_count: 0,
            last_live_sync: None,
            last_sync_ok: false,
        }
    }

    pub fn load_default() -> Self {
        Self::load_from_dir(&community_data_dir())
    }

    pub fn load_or_init() -> Self {
        Self::load_default()
    }

    pub fn load_from_dir(dir: &Path) -> Self {
        let path = dir.join("community_cache_v2.json");
        let existing_identity = load_existing_x20ctl_identity();
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(persisted) = serde_json::from_str::<PersistedCommunityState>(&raw) {
                let mut worker = X20AdminWorkerConfig::default();
                let chosen_identity = existing_identity.or(persisted.identity);
                if let Some(ref id) = chosen_identity {
                    worker.account_uid = id.uid.clone();
                }
                return Self {
                    worker,
                    persist_path: Some(path),
                    items: persisted.items,
                    chat: persisted.chat,
                    voted_pairs: persisted.voted_pairs.into_iter().collect(),
                    installed_pairs: persisted.installed_pairs.into_iter().collect(),
                    members: persisted.members,
                    requests: persisted.requests,
                    identity: chosen_identity,
                    online_count: 0,
                    last_live_sync: None,
                    last_sync_ok: false,
                };
            }
        }
        let mut worker = X20AdminWorkerConfig::default();
        if let Some(ref id) = existing_identity {
            worker.account_uid = id.uid.clone();
        }
        Self {
            worker,
            persist_path: Some(path),
            items: Vec::new(),
            chat: Vec::new(),
            voted_pairs: HashSet::new(),
            installed_pairs: HashSet::new(),
            members: Vec::new(),
            requests: Vec::new(),
            identity: existing_identity,
            online_count: 0,
            last_live_sync: None,
            last_sync_ok: false,
        }
    }

    fn save(&self) -> Result<(), String> {
        let Some(path) = &self.persist_path else {
            return Ok(());
        };
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let state = PersistedCommunityState {
            items: self.items.clone(),
            chat: self.chat.clone(),
            voted_pairs: self.voted_pairs.iter().cloned().collect(),
            installed_pairs: self.installed_pairs.iter().cloned().collect(),
            identity: self.identity.clone(),
            requests: self.requests.clone(),
            members: self.members.clone(),
        };
        let bytes = serde_json::to_vec_pretty(&state).map_err(|e| e.to_string())?;
        fs::write(path, bytes).map_err(|e| e.to_string())
    }

    /// Synchronizes real catalog, members, leaderboard, requests, and general lounge
    /// directly from the live Cloudflare Worker (`x20ctl-workshop.aaydamjad.workers.dev`).
    pub fn sync_from_cloudflare(&mut self, force: bool) -> bool {
        if self.worker.offline_mode {
            return false;
        }
        if !force {
            if let Some(last) = self.last_live_sync {
                if last.elapsed().as_secs() < 15 && self.last_sync_ok {
                    return true;
                }
            }
        }

        let base = if self.worker.base_url.trim().is_empty() {
            DEFAULT_WORKER_URL.to_string()
        } else {
            self.worker.base_url.trim_end_matches('/').to_string()
        };

        let mut any_ok = false;

        // Keep worker identity UID in sync with local vault so Cloudflare records live presence
        if let Some(ref id) = self.identity {
            if !id.uid.trim().is_empty() {
                self.worker.account_uid = id.uid.clone();
            }
        }

        // 0. Live Online Presence Heartbeat (registers current user UID + hwHash BEFORE reading roster)
        let env_pulse = build_worker_request(&self.worker, "GET", "/api/community/pulse", b"");
        let resp_pulse = execute_worker_request(&env_pulse, b"");
        if resp_pulse.live_network && (200..300).contains(&resp_pulse.status_code) {
            if let Ok(pv) = serde_json::from_str::<serde_json::Value>(&resp_pulse.body) {
                if let Some(cnt) = pv.get("onlineCount").and_then(|x| x.as_u64()) {
                    self.online_count = cnt as usize;
                }
            }
            any_ok = true;
        }

        // 1. Live Catalog
        let env_cat = build_worker_request(&self.worker, "GET", "/api/community/catalog?sort=trending", b"");
        let resp_cat = execute_worker_request(&env_cat, b"");
        if resp_cat.live_network && (200..300).contains(&resp_cat.status_code) {
            if let Some((items, online_count)) = parse_worker_catalog_json(&base, &resp_cat.body) {
                self.items = items;
                self.online_count = self.online_count.max(online_count);
                any_ok = true;
            }
        }

        // 2. Live Members + Leaderboard counts
        let env_mem = build_worker_request(&self.worker, "GET", "/api/community/members", b"");
        let resp_mem = execute_worker_request(&env_mem, b"");
        if resp_mem.live_network && (200..300).contains(&resp_mem.status_code) {
            if let Some((mut members, online_count)) = parse_worker_members_json(&base, &resp_mem.body) {
                let env_lb = build_worker_request(&self.worker, "GET", "/api/community/leaderboard?by=karma", b"");
                let resp_lb = execute_worker_request(&env_lb, b"");
                if resp_lb.live_network && (200..300).contains(&resp_lb.status_code) {
                    for (uid, karma, uploads, installs) in parse_worker_leaderboard_json(&resp_lb.body) {
                        if let Some(m) = members.iter_mut().find(|x| x.uid == uid) {
                            m.karma = karma;
                            m.uploads = uploads;
                            m.installs_received = installs;
                        }
                    }
                }
                // Ensure member karma reflects at least the sum of upvotes across their live items
                for m in &mut members {
                    let item_upvotes: u32 = self
                        .items
                        .iter()
                        .filter(|it| it.author.eq_ignore_ascii_case(&m.handle))
                        .map(|it| it.votes)
                        .sum();
                    if item_upvotes > m.karma {
                        m.karma = item_upvotes;
                    }
                }
                // Ensure the active signed-in desktop user shows online while connected to Workshop
                if let Some(ref me) = self.identity {
                    for m in &mut members {
                        if (!me.uid.is_empty() && m.uid.eq_ignore_ascii_case(&me.uid))
                            || (!me.handle.is_empty() && m.handle.eq_ignore_ascii_case(&me.handle))
                        {
                            m.online = true;
                        }
                    }
                }
                let live_members_online = members.iter().filter(|m| m.online).count();
                self.members = members;
                self.online_count = self.online_count.max(online_count).max(live_members_online);
                any_ok = true;
            }
        }

        // 3. Live Requests
        let env_req = build_worker_request(&self.worker, "GET", "/api/community/requests", b"");
        let resp_req = execute_worker_request(&env_req, b"");
        if resp_req.live_network && (200..300).contains(&resp_req.status_code) {
            if let Some(reqs) = parse_worker_requests_json(&resp_req.body) {
                self.requests = reqs;
                any_ok = true;
            }
        }

        // 4. Live Lounge (#general)
        let env_chat = build_worker_request(&self.worker, "GET", "/api/community/lounge?channel=general&limit=60", b"");
        let resp_chat = execute_worker_request(&env_chat, b"");
        if resp_chat.live_network && (200..300).contains(&resp_chat.status_code) {
            if let Some(msgs) = parse_worker_lounge_json("general", &resp_chat.body) {
                self.chat.retain(|m| !m.channel_id.eq_ignore_ascii_case("general"));
                self.chat.extend(msgs);
                any_ok = true;
            }
        }

        self.last_live_sync = Some(Instant::now());
        self.last_sync_ok = any_ok;
        if any_ok {
            let _ = self.save();
        }
        any_ok
    }

    /// Sends a lightweight presence pulse to Cloudflare Workers so the active desktop user
    /// stays marked online in the community roster and live count without full catalog reload.
    pub fn pulse_online(&mut self) -> usize {
        if self.worker.offline_mode {
            return 0;
        }
        if let Some(ref id) = self.identity {
            if !id.uid.trim().is_empty() {
                self.worker.account_uid = id.uid.clone();
            }
        }
        let env_pulse = build_worker_request(&self.worker, "GET", "/api/community/pulse", b"");
        let resp_pulse = execute_worker_request(&env_pulse, b"");
        if resp_pulse.live_network && (200..300).contains(&resp_pulse.status_code) {
            if let Ok(pv) = serde_json::from_str::<serde_json::Value>(&resp_pulse.body) {
                if let Some(cnt) = pv.get("onlineCount").and_then(|x| x.as_u64()) {
                    self.online_count = cnt as usize;
                }
            }
            if let Some(ref me) = self.identity {
                for m in &mut self.members {
                    if (!me.uid.is_empty() && m.uid.eq_ignore_ascii_case(&me.uid))
                        || (!me.handle.is_empty() && m.handle.eq_ignore_ascii_case(&me.handle))
                    {
                        m.online = true;
                    }
                }
            }
            let live_members_online = self.members.iter().filter(|m| m.online).count();
            self.online_count = self.online_count.max(live_members_online);
        }
        self.online_count
    }

    pub fn fetch_channel_chat_live(&mut self, channel_id: &str) -> Vec<PublicChatMessage> {
        let ch = if channel_id.trim().is_empty() {
            "general"
        } else {
            channel_id.trim()
        };
        if !self.worker.offline_mode && !ch.starts_with("dm:") {
            let path = format!("/api/community/lounge?channel={ch}&limit=60");
            let env = build_worker_request(&self.worker, "GET", &path, b"");
            let resp = execute_worker_request(&env, b"");
            if resp.live_network && (200..300).contains(&resp.status_code) {
                if let Some(msgs) = parse_worker_lounge_json(ch, &resp.body) {
                    self.chat.retain(|m| !m.channel_id.eq_ignore_ascii_case(ch));
                    self.chat.extend(msgs);
                    let _ = self.save();
                }
            }
        }
        self.list_channel_chat(ch)
    }

    fn decorate_for(&self, account_id: &str, item: &CommunityItem) -> CommunityItem {
        let mut copy = item.clone();
        copy.voted_by_me = self
            .voted_pairs
            .contains(&(account_id.to_string(), item.id.clone()));
        copy.installed_by_me = self
            .installed_pairs
            .contains(&(account_id.to_string(), item.id.clone()));
        copy
    }

    pub fn list_items_live(
        &mut self,
        kind_filter: Option<&str>,
        account_id: &str,
    ) -> CommunityFeedResponse {
        self.sync_from_cloudflare(false);
        self.list_items(kind_filter, account_id)
    }

    pub fn list_items(
        &self,
        kind_filter: Option<&str>,
        account_id: &str,
    ) -> CommunityFeedResponse {
        let filter = kind_filter.map(|s| s.trim()).filter(|s| {
            !s.is_empty()
                && !s.eq_ignore_ascii_case("All")
                && !s.eq_ignore_ascii_case("All Creations")
        });
        let envelope = build_worker_request(
            &self.worker,
            "GET",
            "/api/community/catalog?sort=trending",
            b"",
        );
        let filter_kind = filter.and_then(CommunityItemKind::from_label);
        let items: Vec<CommunityItem> = self
            .items
            .iter()
            .filter(|item| match (filter, filter_kind) {
                (_, Some(target_kind)) => {
                    CommunityItemKind::from_label(&item.kind) == Some(target_kind)
                        || item.kind.eq_ignore_ascii_case(target_kind.label())
                }
                (Some(f), None) => item.kind.eq_ignore_ascii_case(f),
                (None, None) => true,
            })
            .map(|item| self.decorate_for(account_id, item))
            .collect();
        let total_items = items.len();
        let online_count = self
            .online_count
            .max(self.members.iter().filter(|m| m.online).count());
        CommunityFeedResponse {
            items,
            worker_url: envelope.url,
            sync_mode: if self.worker.offline_mode {
                "Offline Mode (Local Cache)".into()
            } else if self.last_sync_ok {
                "Live Cloudflare Workers + D1".into()
            } else {
                "Cloudflare Sync (Cached)".into()
            },
            total_items,
            dm_policy: "Cloudflare Workers Lounge & Channels".into(),
            online_count,
            members: self.members.clone(),
            requests: self.requests.clone(),
            identity: self.identity.clone(),
        }
    }

    pub fn get_local_identity(&self) -> Option<IdentityVaultProfile> {
        self.identity.clone().or_else(load_existing_x20ctl_identity)
    }

    pub fn claim_identity(&mut self, handle: &str) -> Result<IdentityVaultProfile, String> {
        let clean = handle.trim().trim_start_matches('@');
        if clean.len() < 3 || clean.len() > 24 {
            return Err("Handle must be between 3 and 24 characters.".into());
        }
        let mut hash: u64 = 0xcbf29ce484222325;
        for b in clean.as_bytes() {
            hash ^= u64::from(*b);
            hash = hash.wrapping_mul(0x100000001b3);
        }
        let profile = IdentityVaultProfile {
            uid: format!("X20-{:04X}-{:04X}", (hash >> 16) & 0xFFFF, hash & 0xFFFF),
            handle: clean.to_string(),
            role_label: "Registered Maker".into(),
            badges: Vec::new(),
            recovery_key: format!("X20K1.{hash:016X}.P256VAULT"),
            vault_layers: vec![
                community_data_dir()
                    .join("community-identity.json")
                    .to_string_lossy()
                    .to_string(),
            ],
        };
        self.worker.account_uid = profile.uid.clone();
        self.identity = Some(profile.clone());
        let _ = self.save();
        Ok(profile)
    }

    pub fn upload_item(
        &mut self,
        account_id: &str,
        kind_label: &str,
        title: &str,
        author: &str,
        game_tag: &str,
        payload_json: &str,
    ) -> CommunityActionResult {
        self.upload_item_for_model(
            account_id,
            kind_label,
            title,
            author,
            game_tag,
            payload_json,
            None,
            None,
        )
    }

    #[allow(clippy::too_many_arguments)]
    pub fn upload_item_for_model(
        &mut self,
        account_id: &str,
        kind_label: &str,
        title: &str,
        author: &str,
        game_tag: &str,
        payload_json: &str,
        target_model: Option<&str>,
        target_mode: Option<&str>,
    ) -> CommunityActionResult {
        let Some(kind) = CommunityItemKind::from_label(kind_label) else {
            return CommunityActionResult {
                ok: false,
                message: format!("Unknown community category '{kind_label}'"),
                item: None,
            };
        };
        let clean_title = title.trim();
        let clean_author = if author.trim().is_empty() {
            self.identity
                .as_ref()
                .map(|i| i.handle.as_str())
                .unwrap_or("Local Maker")
        } else {
            author.trim()
        };
        if clean_title.is_empty() {
            return CommunityActionResult {
                ok: false,
                message: "Item title cannot be empty".into(),
                item: None,
            };
        }
        if serde_json::from_str::<serde_json::Value>(payload_json).is_err() {
            return CommunityActionResult {
                ok: false,
                message: "Setup payload must be valid JSON".into(),
                item: None,
            };
        }

        let resolved_model = target_model
            .map(|m| m.trim().to_ascii_lowercase().replace('-', "_"))
            .filter(|m| !m.is_empty())
            .unwrap_or_else(|| "x20_pro".into());
        let resolved_mode = target_mode
            .map(|m| m.trim().to_ascii_lowercase())
            .filter(|m| m == "native" || m == "pc_mode")
            .unwrap_or_else(|| "native".into());

        let id = format!("local-{}", now_unix_string());
        let item = CommunityItem {
            id: id.clone(),
            kind: kind.label().into(),
            title: clean_title.into(),
            description: format!("Submission for {} ({}).", kind.label(), resolved_model.replace('_', " ").to_uppercase()),
            author: clean_author.into(),
            author_role: self
                .identity
                .as_ref()
                .map(|i| i.role_label.clone())
                .unwrap_or_else(|| "Maker".into()),
            author_badge_id: String::new(),
            author_avatar_badge: kind.label().to_uppercase(),
            target_model: resolved_model,
            target_mode: resolved_mode,
            game_tag: game_tag.trim().into(),
            featured: false,
            verified_count: 0,
            votes: 0,
            installs: 0,
            payload_json: payload_json.to_string(),
            created_at: now_unix_string(),
            voted_by_me: false,
            installed_by_me: false,
            asset_url: None,
            media_type: "none".into(),
        };
        self.items.insert(0, item.clone());
        let _ = self.save();
        CommunityActionResult {
            ok: true,
            message: format!("Saved '{}' to {} hub", item.title, item.kind),
            item: Some(self.decorate_for(account_id, &item)),
        }
    }

    pub fn vote_item(&mut self, account_id: &str, item_id: &str) -> CommunityActionResult {
        let key = (account_id.to_string(), item_id.to_string());
        if self.voted_pairs.contains(&key) {
            let existing = self
                .items
                .iter()
                .find(|i| i.id == item_id)
                .map(|i| self.decorate_for(account_id, i));
            return CommunityActionResult {
                ok: false,
                message: "Single-vote anti-spam: this account/device already voted on this item."
                    .into(),
                item: existing,
            };
        }
        let Some(pos) = self.items.iter().position(|i| i.id == item_id) else {
            return CommunityActionResult {
                ok: false,
                message: format!("Community item '{item_id}' not found"),
                item: None,
            };
        };
        self.items[pos].votes = self.items[pos].votes.saturating_add(1);
        let author_name = self.items[pos].author.clone();
        if let Some(m) = self
            .members
            .iter_mut()
            .find(|m| m.handle.eq_ignore_ascii_case(&author_name))
        {
            m.karma = m.karma.saturating_add(1);
        }
        self.voted_pairs.insert(key);
        let decorated = self.decorate_for(account_id, &self.items[pos]);
        let _ = self.save();
        CommunityActionResult {
            ok: true,
            message: format!("Upvoted '{}' (1 vote per account/device)", decorated.title),
            item: Some(decorated),
        }
    }

    pub fn install_item(&mut self, account_id: &str, item_id: &str) -> CommunityActionResult {
        let Some(pos) = self.items.iter().position(|i| i.id == item_id) else {
            return CommunityActionResult {
                ok: false,
                message: format!("Community item '{item_id}' not found"),
                item: None,
            };
        };
        let key = (account_id.to_string(), item_id.to_string());
        if self.installed_pairs.contains(&key) {
            let decorated = self.decorate_for(account_id, &self.items[pos]);
            return CommunityActionResult {
                ok: true,
                message: format!("Applied '{}' to active setup", decorated.title),
                item: Some(decorated),
            };
        }
        // Record install against live Cloudflare Worker when online; server enforces
        // one install per user/device via item_installs and returns authoritative count.
        let mut synced_installs: Option<u32> = None;
        if !self.worker.offline_mode && item_id.starts_with("ITEM-") {
            let body = serde_json::json!({ "itemId": item_id }).to_string();
            let env = build_worker_request(&self.worker, "POST", "/api/community/install", body.as_bytes());
            let resp = execute_worker_request(&env, body.as_bytes());
            if resp.status_code >= 200 && resp.status_code < 300 {
                if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&resp.body) {
                    if let Some(cnt) = parsed
                        .get("item")
                        .and_then(|it| it.get("installs"))
                        .and_then(|n| n.as_u64())
                    {
                        synced_installs = Some(cnt as u32);
                    }
                }
            }
        }
        if let Some(authoritative) = synced_installs {
            self.items[pos].installs = authoritative;
        } else {
            self.items[pos].installs = self.items[pos].installs.saturating_add(1);
        }
        self.installed_pairs.insert(key);
        let decorated = self.decorate_for(account_id, &self.items[pos]);
        let _ = self.save();
        CommunityActionResult {
            ok: true,
            message: format!("Installed '{}' to active setup", decorated.title),
            item: Some(decorated),
        }
    }

    pub fn list_chat(&self) -> Vec<PublicChatMessage> {
        self.chat.clone()
    }

    pub fn list_channel_chat(&self, channel_id: &str) -> Vec<PublicChatMessage> {
        self.chat
            .iter()
            .filter(|m| m.channel_id.eq_ignore_ascii_case(channel_id))
            .cloned()
            .collect()
    }

    pub fn send_channel_message(
        &mut self,
        channel_id: &str,
        author: &str,
        body: &str,
        reply_to_author: Option<String>,
        reply_to_snippet: Option<String>,
    ) -> Result<Vec<PublicChatMessage>, String> {
        let trimmed = body.trim();
        if trimmed.is_empty() {
            return Err("Chat message cannot be empty".into());
        }
        if trimmed.chars().count() > 400 {
            return Err("Chat message must be 400 characters or fewer".into());
        }
        let clean_author = if author.trim().is_empty() {
            self.identity
                .as_ref()
                .map(|i| i.handle.as_str())
                .unwrap_or("You")
        } else {
            author.trim()
        };
        let msg = PublicChatMessage {
            id: format!("msg-{}", now_unix_string()),
            channel_id: if channel_id.trim().is_empty() {
                "general".into()
            } else {
                channel_id.trim().into()
            },
            author: clean_author.into(),
            role_label: self
                .identity
                .as_ref()
                .map(|i| i.role_label.clone())
                .unwrap_or_else(|| "Maker".into()),
            role_color: "#60A5FA".into(),
            badge_id: String::new(),
            avatar_verified: false,
            body: trimmed.into(),
            sent_at: "Just now".into(),
            pinned: false,
            reply_to_author,
            reply_to_snippet,
            reactions: BTreeMap::new(),
        };
        self.chat.push(msg);
        if self.chat.len() > 200 {
            let drain = self.chat.len() - 200;
            self.chat.drain(0..drain);
        }
        let _ = self.save();
        Ok(self.list_channel_chat(channel_id))
    }

    pub fn react_to_message(
        &mut self,
        message_id: &str,
        emoji: &str,
    ) -> Result<PublicChatMessage, String> {
        let Some(msg) = self.chat.iter_mut().find(|m| m.id == message_id) else {
            return Err(format!("Message '{message_id}' not found"));
        };
        let count = msg.reactions.entry(emoji.to_string()).or_insert(0);
        *count = count.saturating_add(1);
        let updated = msg.clone();
        let _ = self.save();
        Ok(updated)
    }

    pub fn set_online_mode(
        &mut self,
        online: bool,
        worker_url: Option<String>,
    ) -> WorkerHttpResponse {
        self.worker.offline_mode = !online;
        if let Some(url) = worker_url.filter(|u| !u.trim().is_empty()) {
            self.worker.base_url = url.trim().to_string();
        }
        if online {
            let ok = self.sync_from_cloudflare(true);
            WorkerHttpResponse {
                status_code: if ok { 200 } else { 0 },
                body: String::new(),
                live_network: ok,
                summary: if ok {
                    format!("Synced live from {}", self.worker.base_url)
                } else {
                    "Cloudflare server unreachable (showing local cache)".into()
                },
            }
        } else {
            WorkerHttpResponse {
                status_code: 0,
                body: String::new(),
                live_network: false,
                summary: "Offline mode active (local cache only)".into(),
            }
        }
    }

    pub fn send_public_chat(
        &mut self,
        author: &str,
        body: &str,
    ) -> Result<Vec<PublicChatMessage>, String> {
        self.send_channel_message("general", author, body, None, None)
    }
}
