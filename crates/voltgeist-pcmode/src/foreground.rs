use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::OnceLock;
use voltgeist_protocol::catalog800::normalize_title;
use voltgeist_protocol::{famous_800_games, fuzzy_match_game, FamousGame, GameEntry};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ForegroundGameMatch {
    pub window_title: String,
    pub process_name: String,
    pub matched_game_title: Option<String>,
    pub recommended_profile: Option<String>,
    pub genre: Option<String>,
    pub accent_hex: Option<String>,
    pub auto_switched: bool,
}

/// Canonical Windows executable stems (lowercase, without `.exe`) mapped to exact IDs
/// inside `famous_800_games.json`. Every ID here is verified by unit tests against the
/// 800-game catalog so Discord Rich Presence never invents or misidentifies a game.
const KNOWN_CATALOG800_EXES: &[(&str, &str)] = &[
    ("rocketleague", "rocket-league"),
    ("cs2", "counter-strike-2"),
    ("fortniteclient-win64-shipping", "fortnite"),
    ("fortniteclient-win64-shipping_eac", "fortnite"),
    ("fortniteclient-win64-shipping_be", "fortnite"),
    ("valorant-win64-shipping", "valorant"),
    ("genshinimpact", "genshin-impact"),
    ("yuanshen", "genshin-impact"),
    ("starrail", "honkai-star-rail"),
    ("zenlesszonezero", "zenless-zone-zero"),
    ("robloxplayerbeta", "roblox"),
    ("gta5", "grand-theft-auto-v"),
    ("gta5_enhanced", "grand-theft-auto-v"),
    ("rdr2", "red-dead-redemption-2"),
    ("eldenring", "elden-ring"),
    ("cyberpunk2077", "cyberpunk-2077"),
    ("r5apex", "apex-legends"),
    ("r5apex_dx12", "apex-legends"),
    ("overwatch", "overwatch-2"),
    ("minecraft.windows", "minecraft"),
    ("fc24", "ea-sports-fc-24"),
    ("fc25", "ea-sports-fc-25"),
    ("forzahorizon5", "forza-horizon-5"),
    ("forzahorizon4", "forza-horizon-4"),
    ("acs", "assetto-corsa"),
    ("ac2-win64-shipping", "assetto-corsa-competizione"),
    ("tslgame", "pubg-battlegrounds"),
    ("rainbowsix", "tom-clancy-s-rainbow-six-siege"),
    ("rainbowsix_vulkan", "tom-clancy-s-rainbow-six-siege"),
    ("rainbowsix_be", "tom-clancy-s-rainbow-six-siege"),
    ("deadbydaylight-win64-shipping", "dead-by-daylight"),
    ("palworld-win64-shipping", "palworld"),
    ("helldivers2", "helldivers-2"),
    ("b1-win64-shipping", "black-myth-wukong"),
    ("bg3", "baldur-s-gate-3"),
    ("bg3_dx11", "baldur-s-gate-3"),
    ("witcher3", "the-witcher-3-wild-hunt"),
    ("hades", "hades"),
    ("hades2", "hades-ii"),
    ("hollow_knight", "hollow-knight"),
    ("celeste", "celeste"),
    ("stardew valley", "stardew-valley"),
    ("terraria", "terraria"),
    ("destiny2", "destiny-2"),
    ("warframe.x64", "warframe"),
    ("monsterhunterworld", "monster-hunter-world"),
    ("monsterhunterrise", "monster-hunter-rise"),
    ("monsterhunterwilds", "monster-hunter-wilds"),
    ("polaris-win64-shipping", "tekken-8"),
    ("streetfighter6", "street-fighter-6"),
    ("mk12", "mortal-kombat-1"),
    ("beamng.drive.x64", "beamng-drive"),
    ("eurotrucks2", "euro-truck-simulator-2"),
    ("fallguys_client_game", "fall-guys"),
    ("among us", "among-us"),
    ("lethal company", "lethal-company"),
    ("phasmophobia", "phasmophobia"),
    ("sekiro", "sekiro-shadows-die-twice"),
    ("darksoulsiii", "dark-souls-iii"),
    ("lop-win64-shipping", "lies-of-p"),
    ("gow", "god-of-war"),
    ("gowr", "god-of-war-ragnarok"),
    ("ghostoftsushima", "ghost-of-tsushima"),
    ("discovery", "the-finals"),
    ("wow", "world-of-warcraft"),
    ("wowclassic", "world-of-warcraft"),
    ("ffxiv_dx11", "final-fantasy-xiv"),
    ("diablo iv", "diablo-iv"),
    ("pathofexile", "path-of-exile"),
    ("pathofexilesteam", "path-of-exile"),
    ("pathofexile2", "path-of-exile-2"),
    ("brawlhalla", "brawlhalla"),
    ("cuphead", "cuphead"),
    ("subnautica", "subnautica"),
    ("nms", "no-man-s-sky"),
    ("skyrimse", "the-elder-scrolls-v-skyrim"),
    ("tesv", "the-elder-scrolls-v-skyrim"),
    ("fallout4", "fallout-4"),
    ("starfield", "starfield"),
    ("haloinfinite", "halo-infinite"),
    ("sotgame", "sea-of-thieves"),
    ("rustclient", "rust"),
    ("re4", "resident-evil-4"),
    ("p5r", "persona-5-royal"),
    ("nierautomata", "nier-automata"),
    ("deadcells", "dead-cells"),
    ("vampiresurvivors", "vampire-survivors"),
    ("balatro", "balatro"),
    ("left4dead2", "left-4-dead-2"),
    ("portal2", "portal-2"),
    ("fsd-win64-shipping", "deep-rock-galactic"),
    ("risk of rain 2", "risk-of-rain-2"),
    ("ittakestwo", "it-takes-two"),
    ("cod", "call-of-duty-black-ops-6"),
];

/// Non-game applications (browsers, chat apps, launchers, IDEs, system shells, overlays)
/// that must NEVER trigger game presence even if a tab or channel mentions a game name.
const IGNORED_NON_GAME_PROCESSES: &[&str] = &[
    "chrome",
    "msedge",
    "msedgewebview2",
    "brave",
    "firefox",
    "opera",
    "vivaldi",
    "arc",
    "waterfox",
    "librewolf",
    "discord",
    "discordptb",
    "discordcanary",
    "telegram",
    "whatsapp",
    "slack",
    "teams",
    "ms-teams",
    "steam",
    "steamwebhelper",
    "steamservice",
    "epicgameslauncher",
    "epicwebhelper",
    "riotclientservices",
    "riotclientux",
    "riotclientuxrender",
    "battle.net",
    "agent",
    "eadesktop",
    "eabackgroundservice",
    "upc",
    "ubisoftconnect",
    "gogalaxy",
    "hoyoplay",
    "hyp",
    "launcher",
    "playnite.desktopapp",
    "playnite.fullscreenapp",
    "xboxpcapp",
    "gamelaunchhelper",
    "explorer",
    "code",
    "devenv",
    "cursor",
    "antigravity",
    "windowsterminal",
    "powershell",
    "pwsh",
    "cmd",
    "conhost",
    "notepad",
    "notepad++",
    "obs64",
    "obs32",
    "spotify",
    "vlc",
    "wmplayer",
    "taskmgr",
    "searchhost",
    "shellexperiencehost",
    "startmenuexperiencehost",
    "applicationframehost",
    "lockapp",
    "dwm",
    "voltgeist",
    "wallpaper32",
    "wallpaper64",
    "ui32",
    "nvcontainer",
    "nvidia overlay",
    "nvidia share",
    "geforceexperience",
    "radeonsoftware",
    "msiafterburner",
    "rtss",
    "svchost",
    "system",
    "registry",
    "runtimebroker",
    "crashreportclient",
    "easyanticheat",
    "easyanticheat_eos",
    "beservice",
    "vgc",
    "vgtray",
    "unins000",
    "setup",
    "installer",
    "dllhost",
    "sihost",
    "ctfmon",
    "taskhostw",
    "fontdrvhost",
    "lsass",
    "csrss",
    "smss",
    "services",
    "wininit",
    "winlogon",
    "spoolsv",
    "audiodg",
    "wmiprvse",
    "searchindexer",
    "textinputhost",
    "backgroundtaskhost",
    "widgetservice",
    "widgets",
    "phoneexperiencehost",
    "msmpeng",
    "nissrv",
    "securityhealthservice",
    "securityhealthsystray",
    "sgrmbroker",
    "mousocoreworker",
    "tiworker",
    "trustedinstaller",
    "sppsvc",
    "wlanext",
    "dashost",
    "smartscreen",
    "compattelrunner",
    "onedrive",
    "filecoauth",
    "systemsettings",
    "wudfhost",
    "igfxem",
    "igfxtray",
    "nvdisplay.container",
    "nvtelemetrycontainer",
    "amdrsserv",
    "cncmd",
    "rtkauduservice64",
    "memory compression",
    "idle",
];

struct Catalog800Index {
    by_id: HashMap<String, usize>,
    by_norm_title: HashMap<String, usize>,
    by_compact: HashMap<String, usize>,
    known_exe: HashMap<&'static str, usize>,
    ignored_procs: HashSet<&'static str>,
}

static CATALOG800_INDEX: OnceLock<Catalog800Index> = OnceLock::new();

fn catalog800_index() -> &'static Catalog800Index {
    CATALOG800_INDEX.get_or_init(|| {
        let games = famous_800_games();
        let mut by_id = HashMap::with_capacity(games.len());
        let mut by_norm_title = HashMap::with_capacity(games.len());
        let mut by_compact = HashMap::with_capacity(games.len() * 2);

        for (idx, g) in games.iter().enumerate() {
            by_id.insert(g.id.to_ascii_lowercase(), idx);
            let norm = normalize_title(&g.title);
            if !norm.is_empty() {
                by_norm_title.entry(norm).or_insert(idx);
            }
            let comp = compact_alnum(&g.title);
            if comp.len() >= 3 {
                by_compact.entry(comp).or_insert(idx);
            }
            for al in &g.aliases {
                if al.len() >= 5 {
                    let ac = compact_alnum(al);
                    if ac.len() >= 5 {
                        by_compact.entry(ac).or_insert(idx);
                    }
                }
            }
        }

        let mut known_exe = HashMap::with_capacity(KNOWN_CATALOG800_EXES.len());
        for &(exe, cat_id) in KNOWN_CATALOG800_EXES {
            if let Some(&idx) = by_id.get(&cat_id.to_ascii_lowercase()) {
                known_exe.insert(exe, idx);
            }
        }

        let ignored_procs: HashSet<&'static str> =
            IGNORED_NON_GAME_PROCESSES.iter().copied().collect();

        Catalog800Index {
            by_id,
            by_norm_title,
            by_compact,
            known_exe,
            ignored_procs,
        }
    })
}

fn cross_platform_file_name(path: &str) -> &str {
    path.trim().rsplit(['/', '\\']).next().unwrap_or(path).trim()
}

fn cross_platform_file_stem(path: &str) -> &str {
    let fname = cross_platform_file_name(path);
    match fname.rsplit_once('.') {
        Some((stem, _)) if !stem.is_empty() => stem,
        _ => fname,
    }
}

pub fn clean_process_stem(process_name: &str) -> String {
    let base = cross_platform_file_stem(process_name);
    let compact: String = base
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { ' ' })
        .collect();
    compact.trim().to_string()
}

fn raw_exe_stem_lower(process_name: &str) -> String {
    cross_platform_file_stem(process_name)
        .trim()
        .to_ascii_lowercase()
}

fn compact_alnum(input: &str) -> String {
    input
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

pub fn is_non_game_process(process_name: &str, full_path: &str) -> bool {
    let stem = raw_exe_stem_lower(process_name);
    if stem.is_empty() {
        return true;
    }
    if catalog800_index().ignored_procs.contains(stem.as_str()) {
        return true;
    }
    if stem.contains("launcher")
        || stem.contains("updater")
        || stem.contains("crashhandler")
        || stem.contains("crashreport")
        || stem.contains("anticheat")
        || stem.contains("redist")
        || stem.contains("webhelper")
        || stem.contains("overlay")
        || stem.contains("uninstall")
    {
        return true;
    }
    let path_low = full_path.to_ascii_lowercase();
    if path_low.starts_with(r"c:\windows\")
        || path_low.contains(r"\appdata\local\discord\")
        || path_low.contains(r"\google\chrome\")
        || path_low.contains(r"\bravesoftware\")
        || path_low.contains(r"\microsoft\edge\")
        || path_low.contains(r"\mozilla firefox\")
    {
        return true;
    }
    false
}

fn lookup_catalog800_by_id(id: &str) -> Option<FamousGame> {
    let idx = *catalog800_index().by_id.get(&id.to_ascii_lowercase())?;
    famous_800_games().get(idx).cloned()
}

fn resolve_installed_entry_to_catalog800(entry: &GameEntry) -> Option<FamousGame> {
    if let Some(cat_id) = entry.matched_catalog_id.as_deref() {
        if let Some(found) = lookup_catalog800_by_id(cat_id) {
            return Some(found);
        }
    }
    let index = catalog800_index();
    let norm = normalize_title(&entry.title);
    if let Some(&idx) = index.by_norm_title.get(&norm) {
        return famous_800_games().get(idx).cloned();
    }
    let comp = compact_alnum(&entry.title);
    index
        .by_compact
        .get(&comp)
        .and_then(|&idx| famous_800_games().get(idx).cloned())
}

fn match_process_against_installed_catalog800(
    exe_name: &str,
    full_path: &str,
    installed_games: &[GameEntry],
) -> Option<FamousGame> {
    let proc_lower = exe_name.trim().to_ascii_lowercase();
    let full_norm = full_path.replace('/', "\\").to_ascii_lowercase();

    for entry in installed_games {
        if let Some(exe_path) = entry.exe_path.as_deref().filter(|s| !s.trim().is_empty()) {
            let entry_exe_norm = exe_path.replace('/', "\\").to_ascii_lowercase();
            let entry_fname = cross_platform_file_name(exe_path).to_ascii_lowercase();
            if (!full_norm.is_empty() && full_norm == entry_exe_norm)
                || (!entry_fname.is_empty() && entry_fname == proc_lower)
            {
                if let Some(cat) = resolve_installed_entry_to_catalog800(entry) {
                    return Some(cat);
                }
            }
        }

        if !full_norm.is_empty() && entry.install_dir.trim().len() >= 6 {
            let mut dir_norm = entry.install_dir.replace('/', "\\").to_ascii_lowercase();
            if !dir_norm.ends_with('\\') {
                dir_norm.push('\\');
            }
            if full_norm.starts_with(&dir_norm) {
                if let Some(cat) = resolve_installed_entry_to_catalog800(entry) {
                    return Some(cat);
                }
            }
        }
    }
    None
}

fn strip_exe_runtime_suffixes(stem: &str) -> String {
    let mut s = stem.trim().to_ascii_lowercase();
    for suffix in [
        "-win64-shipping",
        "-wingdk-shipping",
        "_win64_shipping",
        "-win32-shipping",
        "_shipping",
        "-shipping",
        "_dx12",
        "_dx11",
        "_vulkan",
        "_x64",
        "-x64",
        "_64",
        "_be",
        "_eac",
        "client",
    ] {
        if let Some(trimmed) = s.strip_suffix(suffix) {
            if trimmed.len() >= 3 {
                s = trimmed.to_string();
            }
        }
    }
    s
}

fn match_process_strict_catalog800(
    exe_name: &str,
    full_path: &str,
    installed_games: &[GameEntry],
) -> Option<FamousGame> {
    if is_non_game_process(exe_name, full_path) {
        return None;
    }

    let index = catalog800_index();
    let raw_stem = raw_exe_stem_lower(exe_name);
    if let Some(&idx) = index.known_exe.get(raw_stem.as_str()) {
        if let Some(found) = famous_800_games().get(idx) {
            return Some(found.clone());
        }
    }

    if let Some(from_installed) =
        match_process_against_installed_catalog800(exe_name, full_path, installed_games)
    {
        return Some(from_installed);
    }

    // O(1) exact normalized stem lookup against pre-indexed 800-game catalog (zero per-game allocs)
    let stripped = strip_exe_runtime_suffixes(&raw_stem);
    let stem_compact = compact_alnum(&stripped);
    if stem_compact.len() >= 5 {
        if let Some(&idx) = index.by_compact.get(&stem_compact) {
            return famous_800_games().get(idx).cloned();
        }
    }

    None
}

fn match_window_title_strict_catalog800(window_title: &str) -> Option<FamousGame> {
    let trimmed = window_title.trim();
    if trimmed.len() < 3 {
        return None;
    }

    // Strip common engine/render annotations like "Rocket League (64-bit, DX11, Cooked)" or "Minecraft 1.21.4"
    let base_before_paren = trimmed.split('(').next().unwrap_or(trimmed).trim();
    let base_before_dash = base_before_paren.split(" - ").next().unwrap_or(base_before_paren).trim();

    let index = catalog800_index();
    let candidates = [trimmed, base_before_paren, base_before_dash];
    for cand in candidates {
        let norm = normalize_title(cand);
        if let Some(&idx) = index.by_norm_title.get(&norm) {
            return famous_800_games().get(idx).cloned();
        }
        let comp = compact_alnum(cand);
        if comp.len() >= 3 {
            if let Some(&idx) = index.by_compact.get(&comp) {
                return famous_800_games().get(idx).cloned();
            }
        }
    }

    // Handle Java / UWP games whose window title begins with "<Game Title> <version>" (e.g. "Minecraft 1.21.4")
    let lower_first = base_before_paren.to_ascii_lowercase();
    if lower_first.starts_with("minecraft ") || lower_first == "minecraft" {
        return lookup_catalog800_by_id("minecraft");
    }

    None
}

/// Strictly resolves the currently running game ONLY if it exists in `famous_800_games()`.
/// Checks the active foreground window first (ignoring browsers, Discord, launchers, and tools),
/// then checks live running Windows processes so Alt-Tabbing to Discord or Voltgeist keeps
/// your exact game tracked until you close it.
pub fn match_live_catalog800_game(
    foreground_title: &str,
    foreground_exe: &str,
    foreground_full_path: &str,
    running_processes: &[(String, String)],
    installed_games: &[GameEntry],
) -> Option<FamousGame> {
    // Pass 1: Active foreground window (strictly ignoring browsers, Discord, launchers, tools)
    if !is_non_game_process(foreground_exe, foreground_full_path) {
        if let Some(found) =
            match_process_strict_catalog800(foreground_exe, foreground_full_path, installed_games)
        {
            return Some(found);
        }
        if let Some(found) = match_window_title_strict_catalog800(foreground_title) {
            return Some(found);
        }
    }

    // Pass 2: Any live running game process in Windows (keeps status live while Alt-Tabbed)
    for (exe_name, full_path) in running_processes {
        if let Some(found) = match_process_strict_catalog800(exe_name, full_path, installed_games) {
            return Some(found);
        }
    }

    None
}

pub fn match_foreground_window(
    window_title: &str,
    process_name: &str,
    installed_games: &[GameEntry],
) -> ForegroundGameMatch {
    if let Some(strict) =
        match_live_catalog800_game(window_title, process_name, "", &[], installed_games)
    {
        return ForegroundGameMatch {
            window_title: window_title.to_string(),
            process_name: process_name.to_string(),
            matched_game_title: Some(strict.title),
            recommended_profile: Some(strict.recommended_profile),
            genre: Some(strict.genre),
            accent_hex: Some(strict.accent_hex),
            auto_switched: true,
        };
    }

    if is_non_game_process(process_name, "") {
        return ForegroundGameMatch {
            window_title: window_title.to_string(),
            process_name: process_name.to_string(),
            matched_game_title: None,
            recommended_profile: None,
            genre: None,
            accent_hex: None,
            auto_switched: false,
        };
    }

    let candidates = [
        window_title.trim().to_string(),
        clean_process_stem(process_name),
    ];

    for cand in candidates.iter().filter(|s| s.len() >= 3) {
        let lower = cand.to_ascii_lowercase();
        if let Some(installed) = installed_games.iter().find(|g| {
            let gt = g.title.to_ascii_lowercase();
            gt == lower || gt.contains(&lower) || lower.contains(&gt)
        }) {
            return ForegroundGameMatch {
                window_title: window_title.to_string(),
                process_name: process_name.to_string(),
                matched_game_title: Some(installed.title.clone()),
                recommended_profile: Some(installed.profile_name.clone()),
                genre: Some(installed.genre.clone()),
                accent_hex: Some(installed.accent_hex.clone()),
                auto_switched: true,
            };
        }

        if let Some((famous, score)) = fuzzy_match_game(cand) {
            if score >= 0.78 {
                return ForegroundGameMatch {
                    window_title: window_title.to_string(),
                    process_name: process_name.to_string(),
                    matched_game_title: Some(famous.title),
                    recommended_profile: Some(famous.recommended_profile),
                    genre: Some(famous.genre),
                    accent_hex: Some(famous.accent_hex),
                    auto_switched: true,
                };
            }
        }
    }

    ForegroundGameMatch {
        window_title: window_title.to_string(),
        process_name: process_name.to_string(),
        matched_game_title: None,
        recommended_profile: None,
        genre: None,
        accent_hex: None,
        auto_switched: false,
    }
}

#[cfg(target_os = "windows")]
fn query_foreground_window_full() -> (String, String, String) {
    use core::ffi::c_void;

    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;

    #[link(name = "user32")]
    extern "system" {
        fn GetForegroundWindow() -> *mut c_void;
        fn GetWindowTextW(h_wnd: *mut c_void, lp_string: *mut u16, n_max_count: i32) -> i32;
        fn GetWindowThreadProcessId(h_wnd: *mut c_void, lpdw_process_id: *mut u32) -> u32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn OpenProcess(dw_desired_access: u32, b_inherit_handle: i32, dw_process_id: u32) -> *mut c_void;
        fn QueryFullProcessImageNameW(
            h_process: *mut c_void,
            dw_flags: u32,
            lp_exe_name: *mut u16,
            lpdw_size: *mut u32,
        ) -> i32;
        fn CloseHandle(h_object: *mut c_void) -> i32;
    }

    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return (String::new(), String::new(), String::new());
        }

        let mut title_buf = [0u16; 256];
        let title_len = GetWindowTextW(hwnd, title_buf.as_mut_ptr(), title_buf.len() as i32);
        let title = if title_len > 0 {
            String::from_utf16_lossy(&title_buf[..title_len as usize])
        } else {
            String::new()
        };

        let mut pid = 0u32;
        let _ = GetWindowThreadProcessId(hwnd, &mut pid);
        let mut proc_name = String::new();
        let mut full_path = String::new();
        if pid != 0 {
            let hproc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if !hproc.is_null() {
                let mut exe_buf = [0u16; 512];
                let mut exe_len = exe_buf.len() as u32;
                if QueryFullProcessImageNameW(hproc, 0, exe_buf.as_mut_ptr(), &mut exe_len) != 0
                    && exe_len > 0
                {
                    full_path = String::from_utf16_lossy(&exe_buf[..exe_len as usize]);
                    proc_name = Path::new(&full_path)
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .to_string();
                }
                let _ = CloseHandle(hproc);
            }
        }
        (title, proc_name, full_path)
    }
}

#[cfg(target_os = "windows")]
pub fn query_running_processes() -> Vec<(String, String)> {
    use core::ffi::c_void;

    const TH32CS_SNAPPROCESS: u32 = 0x0000_0002;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const INVALID_HANDLE_VALUE: isize = -1;

    #[repr(C)]
    struct ProcessEntry32W {
        dw_size: u32,
        cnt_usage: u32,
        th32_process_id: u32,
        th32_default_heap_id: usize,
        th32_module_id: u32,
        cnt_threads: u32,
        th32_parent_process_id: u32,
        pc_pri_class_base: i32,
        dw_flags: u32,
        sz_exe_file: [u16; 260],
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateToolhelp32Snapshot(dw_flags: u32, th32_process_id: u32) -> *mut c_void;
        fn Process32FirstW(h_snapshot: *mut c_void, lppe: *mut ProcessEntry32W) -> i32;
        fn Process32NextW(h_snapshot: *mut c_void, lppe: *mut ProcessEntry32W) -> i32;
        fn OpenProcess(dw_desired_access: u32, b_inherit_handle: i32, dw_process_id: u32) -> *mut c_void;
        fn QueryFullProcessImageNameW(
            h_process: *mut c_void,
            dw_flags: u32,
            lp_exe_name: *mut u16,
            lpdw_size: *mut u32,
        ) -> i32;
        fn CloseHandle(h_object: *mut c_void) -> i32;
    }

    let mut out = Vec::new();
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap.is_null() || (snap as isize) == INVALID_HANDLE_VALUE {
            return out;
        }

        let mut entry = ProcessEntry32W {
            dw_size: core::mem::size_of::<ProcessEntry32W>() as u32,
            cnt_usage: 0,
            th32_process_id: 0,
            th32_default_heap_id: 0,
            th32_module_id: 0,
            cnt_threads: 0,
            th32_parent_process_id: 0,
            pc_pri_class_base: 0,
            dw_flags: 0,
            sz_exe_file: [0u16; 260],
        };

        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                let nul = entry
                    .sz_exe_file
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.sz_exe_file.len());
                let exe_name = String::from_utf16_lossy(&entry.sz_exe_file[..nul]);

                if !is_non_game_process(&exe_name, "") {
                    let mut full_path = String::new();
                    if entry.th32_process_id > 4 {
                        let hproc = OpenProcess(
                            PROCESS_QUERY_LIMITED_INFORMATION,
                            0,
                            entry.th32_process_id,
                        );
                        if !hproc.is_null() {
                            let mut buf = [0u16; 512];
                            let mut len = buf.len() as u32;
                            if QueryFullProcessImageNameW(hproc, 0, buf.as_mut_ptr(), &mut len) != 0
                                && len > 0
                            {
                                full_path = String::from_utf16_lossy(&buf[..len as usize]);
                            }
                            let _ = CloseHandle(hproc);
                        }
                    }
                    if !is_non_game_process(&exe_name, &full_path) {
                        out.push((exe_name, full_path));
                    }
                }

                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
    }
    out
}

#[cfg(target_os = "linux")]
fn query_foreground_window_full() -> (String, String, String) {
    // Query active window title + PID on X11 (xdotool) when available; gracefully empty on Wayland
    let pid_str = std::process::Command::new("xdotool")
        .args(["getactivewindow", "getwindowpid"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();
    let title = std::process::Command::new("xdotool")
        .args(["getactivewindow", "getwindowname"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();
    if !pid_str.is_empty() {
        let proc_dir = format!("/proc/{pid_str}");
        let comm = std::fs::read_to_string(format!("{proc_dir}/comm"))
            .unwrap_or_default()
            .trim()
            .to_string();
        let exe = std::fs::read_link(format!("{proc_dir}/exe"))
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        return (title, comm, exe);
    }
    (title, String::new(), String::new())
}

#[cfg(target_os = "linux")]
pub fn query_running_processes() -> Vec<(String, String)> {
    let mut out = Vec::new();
    let Ok(entries) = std::fs::read_dir("/proc") else {
        return out;
    };
    for entry in entries.flatten() {
        let fname = entry.file_name();
        let pid_str = fname.to_string_lossy();
        if !pid_str.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let dir = entry.path();
        let comm = std::fs::read_to_string(dir.join("comm"))
            .unwrap_or_default()
            .trim()
            .to_string();
        if comm.is_empty() {
            continue;
        }
        let exe_path = std::fs::read_link(dir.join("exe"))
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        // Inspect cmdline too so Proton / Wine Windows .exe titles are matched identically to Windows!
        if let Ok(cmdline_bytes) = std::fs::read(dir.join("cmdline")) {
            let args: Vec<String> = cmdline_bytes
                .split(|&b| b == 0)
                .filter(|s| !s.is_empty())
                .map(|s| String::from_utf8_lossy(s).to_string())
                .collect();
            if let Some(win_exe) = args.iter().find(|a| a.to_ascii_lowercase().ends_with(".exe")) {
                let stem_name = win_exe
                    .rsplit(['/', '\\'])
                    .next()
                    .unwrap_or(win_exe)
                    .to_string();
                if !is_non_game_process(&stem_name, win_exe) {
                    out.push((stem_name, win_exe.clone()));
                    continue;
                }
            }
        }
        if !is_non_game_process(&comm, &exe_path) {
            out.push((comm, exe_path));
        }
    }
    out
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
fn query_foreground_window_full() -> (String, String, String) {
    (String::new(), String::new(), String::new())
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn query_running_processes() -> Vec<(String, String)> {
    Vec::new()
}

pub fn query_foreground_window_info() -> (String, String) {
    let (title, proc_name, _) = query_foreground_window_full();
    (title, proc_name)
}

pub fn detect_foreground_game(installed_games: &[GameEntry]) -> ForegroundGameMatch {
    let (title, proc_name, _) = query_foreground_window_full();
    match_foreground_window(&title, &proc_name, installed_games)
}

fn is_utility_library_title(title: &str) -> bool {
    let lower = title.trim().to_ascii_lowercase();
    lower.contains("wallpaper engine")
        || lower.contains("soundpad")
        || lower.contains("lossless scaling")
        || lower.contains("borderless gaming")
        || lower.contains("crosshair x")
        || lower.contains("obs studio")
}

fn match_process_against_any_installed_game<'a>(
    exe_name: &str,
    full_path: &str,
    installed_games: &'a [GameEntry],
) -> Option<&'a GameEntry> {
    if is_non_game_process(exe_name, full_path) {
        return None;
    }
    let proc_lower = exe_name.trim().to_ascii_lowercase();
    let full_norm = full_path.replace('/', "\\").to_ascii_lowercase();

    for entry in installed_games {
        if is_utility_library_title(&entry.title) {
            continue;
        }
        if let Some(exe_path) = entry.exe_path.as_deref().filter(|s| !s.trim().is_empty()) {
            let entry_exe_norm = exe_path.replace('/', "\\").to_ascii_lowercase();
            let entry_fname = cross_platform_file_name(exe_path).to_ascii_lowercase();
            if (!full_norm.is_empty() && full_norm == entry_exe_norm)
                || (!entry_fname.is_empty() && entry_fname == proc_lower)
            {
                return Some(entry);
            }
        }
        if !full_norm.is_empty() && entry.install_dir.trim().len() >= 6 {
            let mut dir_norm = entry.install_dir.replace('/', "\\").to_ascii_lowercase();
            if !dir_norm.ends_with('\\') {
                dir_norm.push('\\');
            }
            if full_norm.starts_with(&dir_norm) {
                return Some(entry);
            }
        }
    }
    None
}

/// Detects the currently running game across both the 800-game catalog and the user's
/// installed library (including custom Steam/indie games), checking the foreground window
/// first and then running Windows processes so Alt-Tabbing into Voltgeist keeps "Currently Playing"
/// accurate until the game closes.
pub fn match_currently_playing_game(
    fg_title: &str,
    fg_exe: &str,
    fg_full_path: &str,
    running_processes: &[(String, String)],
    installed_games: &[GameEntry],
) -> ForegroundGameMatch {
    if !is_non_game_process(fg_exe, fg_full_path) {
        if let Some(strict) =
            match_process_strict_catalog800(fg_exe, fg_full_path, installed_games)
                .or_else(|| match_window_title_strict_catalog800(fg_title))
        {
            return ForegroundGameMatch {
                window_title: fg_title.to_string(),
                process_name: fg_exe.to_string(),
                matched_game_title: Some(strict.title),
                recommended_profile: Some(strict.recommended_profile),
                genre: Some(strict.genre),
                accent_hex: Some(strict.accent_hex),
                auto_switched: true,
            };
        }
        if let Some(entry) =
            match_process_against_any_installed_game(fg_exe, fg_full_path, installed_games)
        {
            return ForegroundGameMatch {
                window_title: fg_title.to_string(),
                process_name: fg_exe.to_string(),
                matched_game_title: Some(entry.title.clone()),
                recommended_profile: Some(entry.profile_name.clone()),
                genre: Some(entry.genre.clone()),
                accent_hex: Some(entry.accent_hex.clone()),
                auto_switched: true,
            };
        }
    }

    for (exe_name, full_path) in running_processes {
        if let Some(strict) = match_process_strict_catalog800(exe_name, full_path, installed_games) {
            return ForegroundGameMatch {
                window_title: strict.title.clone(),
                process_name: exe_name.clone(),
                matched_game_title: Some(strict.title),
                recommended_profile: Some(strict.recommended_profile),
                genre: Some(strict.genre),
                accent_hex: Some(strict.accent_hex),
                auto_switched: true,
            };
        }
    }

    for (exe_name, full_path) in running_processes {
        if let Some(entry) =
            match_process_against_any_installed_game(exe_name, full_path, installed_games)
        {
            return ForegroundGameMatch {
                window_title: entry.title.clone(),
                process_name: exe_name.clone(),
                matched_game_title: Some(entry.title.clone()),
                recommended_profile: Some(entry.profile_name.clone()),
                genre: Some(entry.genre.clone()),
                accent_hex: Some(entry.accent_hex.clone()),
                auto_switched: true,
            };
        }
    }

    ForegroundGameMatch {
        window_title: fg_title.to_string(),
        process_name: fg_exe.to_string(),
        matched_game_title: None,
        recommended_profile: None,
        genre: None,
        accent_hex: None,
        auto_switched: false,
    }
}

pub fn detect_currently_playing_game(installed_games: &[GameEntry]) -> ForegroundGameMatch {
    let (fg_title, fg_exe, fg_path) = query_foreground_window_full();
    if !is_non_game_process(&fg_exe, &fg_path) {
        let fg_only = match_currently_playing_game(&fg_title, &fg_exe, &fg_path, &[], installed_games);
        if fg_only.matched_game_title.is_some() {
            return fg_only;
        }
    }
    let procs = query_running_processes();
    match_currently_playing_game(&fg_title, &fg_exe, &fg_path, &procs, installed_games)
}

pub fn detect_live_catalog800_game(installed_games: &[GameEntry]) -> Option<FamousGame> {
    let (fg_title, fg_exe, fg_path) = query_foreground_window_full();
    // Fast path: check active foreground window first (<0.05 ms, skips full process snapshot while gaming!)
    if !is_non_game_process(&fg_exe, &fg_path) {
        if let Some(found) = match_process_strict_catalog800(&fg_exe, &fg_path, installed_games) {
            return Some(found);
        }
        if let Some(found) = match_window_title_strict_catalog800(&fg_title) {
            return Some(found);
        }
    }
    let procs = query_running_processes();
    for (exe_name, full_path) in &procs {
        if let Some(found) = match_process_strict_catalog800(exe_name, full_path, installed_games) {
            return Some(found);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_known_exe_maps_to_a_real_catalog800_entry() {
        for &(exe, cat_id) in KNOWN_CATALOG800_EXES {
            assert!(
                lookup_catalog800_by_id(cat_id).is_some(),
                "KNOWN_CATALOG800_EXES entry ({exe} -> {cat_id}) must exist in famous_800_games.json"
            );
        }
    }

    #[test]
    fn strict_catalog800_ignores_browsers_discord_voltgeist_and_non_catalog_apps() {
        let installed = Vec::new();
        // Watching a Rocket League video in Chrome or chatting in Discord must NEVER say Playing Rocket League
        assert!(match_live_catalog800_game(
            "Rocket League RLCS Highlights - YouTube - Google Chrome",
            "chrome.exe",
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            &[],
            &installed,
        )
        .is_none());
        assert!(match_live_catalog800_game(
            "#rocket-league - Discord",
            "Discord.exe",
            r"C:\Users\Player\AppData\Local\Discord\Discord.exe",
            &[],
            &installed,
        )
        .is_none());
        // Having only Voltgeist open returns None
        assert!(match_live_catalog800_game(
            "Voltgeist",
            "voltgeist.exe",
            r"C:\Program Files\Voltgeist\voltgeist.exe",
            &[(
                "Wallpaper64.exe".into(),
                r"C:\Steam\wallpaper_engine\wallpaper64.exe".into()
            )],
            &installed,
        )
        .is_none());
        // Non-800 custom app must NOT be matched
        assert!(match_live_catalog800_game(
            "Random Indie Not In List",
            "MyRandomApp.exe",
            r"D:\Apps\MyRandomApp.exe",
            &[("MyRandomApp.exe".into(), r"D:\Apps\MyRandomApp.exe".into())],
            &installed,
        )
        .is_none());
    }

    #[test]
    fn strict_catalog800_tracks_live_games_even_when_alt_tabbed_to_discord() {
        let installed = vec![GameEntry {
            id: "wuthering".into(),
            title: "Wuthering Waves".into(),
            platform: "Custom".into(),
            install_dir: r"D:\Games\Wuthering Waves".into(),
            profile_name: "Open World Explorer".into(),
            genre: "Open World".into(),
            accent_hex: "#38BDF8".into(),
            matched_catalog_id: Some("wuthering-waves".into()),
            launch_uri: String::new(),
            exe_path: Some(r"D:\Games\Wuthering Waves\Client\Binaries\Win64\Client-Win64-Shipping.exe".into()),
            cover_data_uri: None,
            hero_data_uri: None,
            logo_data_uri: None,
        }];

        // Alt-tabbed to Discord while RocketLeague.exe is running in background
        let rl = match_live_catalog800_game(
            "Discord",
            "Discord.exe",
            r"C:\Users\Player\AppData\Local\Discord\Discord.exe",
            &[("RocketLeague.exe".into(), r"D:\Epic\rocketleague\Binaries\Win64\RocketLeague.exe".into())],
            &installed,
        )
        .expect("should detect Rocket League");
        assert_eq!(rl.title, "Rocket League");

        // Installed catalog-800 game with generic UE4 binary name resolved via install_dir
        let wuwa = match_live_catalog800_game(
            "Voltgeist",
            "voltgeist.exe",
            r"C:\Voltgeist\voltgeist.exe",
            &[(
                "Client-Win64-Shipping.exe".into(),
                r"D:\Games\Wuthering Waves\Client\Binaries\Win64\Client-Win64-Shipping.exe".into(),
            )],
            &installed,
        )
        .expect("should detect Wuthering Waves via install_dir");
        assert_eq!(wuwa.title, "Wuthering Waves");
    }

    #[test]
    fn matches_installed_and_famous800_foreground_games() {
        let installed = vec![GameEntry {
            id: "cp".into(),
            title: "Cyberpunk 2077".into(),
            platform: "Steam".into(),
            install_dir: "".into(),
            profile_name: "Action RPG Balanced".into(),
            genre: "Action RPG".into(),
            accent_hex: "#F5D042".into(),
            matched_catalog_id: Some("cyberpunk-2077".into()),
            launch_uri: String::new(),
            exe_path: None,
            cover_data_uri: None,
            hero_data_uri: None,
            logo_data_uri: None,
        }];

        let direct = match_foreground_window("Cyberpunk 2077 (C) 2020", "Cyberpunk2077.exe", &installed);
        assert!(direct.auto_switched);
        assert_eq!(direct.matched_game_title.as_deref(), Some("Cyberpunk 2077"));

        let famous = match_foreground_window("", "eldenring.exe", &installed);
        assert!(famous.auto_switched);
        assert_eq!(famous.matched_game_title.as_deref(), Some("ELDEN RING"));
    }

    #[test]
    fn currently_playing_detects_background_catalog_and_installed_games_while_ignoring_utilities() {
        let installed = vec![
            GameEntry {
                id: "spike".into(),
                title: "The Spike Cross".into(),
                platform: "Steam".into(),
                install_dir: r"D:\SteamLibrary\steamapps\common\The Spike Cross".into(),
                profile_name: "Sports Precision".into(),
                genre: "Sports".into(),
                accent_hex: "#38BDF8".into(),
                matched_catalog_id: None,
                launch_uri: String::new(),
                exe_path: Some(r"D:\SteamLibrary\steamapps\common\The Spike Cross\TheSpike.exe".into()),
                cover_data_uri: None,
                hero_data_uri: None,
                logo_data_uri: None,
            },
            GameEntry {
                id: "we".into(),
                title: "Wallpaper Engine".into(),
                platform: "Steam".into(),
                install_dir: r"C:\Program Files (x86)\Steam\steamapps\common\wallpaper_engine".into(),
                profile_name: "Default".into(),
                genre: "Utility".into(),
                accent_hex: "#60A5FA".into(),
                matched_catalog_id: None,
                launch_uri: String::new(),
                exe_path: Some(r"C:\Program Files (x86)\Steam\steamapps\common\wallpaper_engine\wallpaper64.exe".into()),
                cover_data_uri: None,
                hero_data_uri: None,
                logo_data_uri: None,
            },
        ];

        // Wallpaper Engine alone must NOT trigger Currently Playing
        let idle = match_currently_playing_game(
            "Voltgeist",
            "voltgeist.exe",
            r"C:\Voltgeist\voltgeist.exe",
            &[(
                "wallpaper64.exe".into(),
                r"C:\Program Files (x86)\Steam\steamapps\common\wallpaper_engine\wallpaper64.exe".into(),
            )],
            &installed,
        );
        assert_eq!(idle.matched_game_title, None);

        // Indie installed game running while Alt-Tabbed to Voltgeist MUST trigger Currently Playing
        let indie = match_currently_playing_game(
            "Voltgeist",
            "voltgeist.exe",
            r"C:\Voltgeist\voltgeist.exe",
            &[(
                "TheSpike.exe".into(),
                r"D:\SteamLibrary\steamapps\common\The Spike Cross\TheSpike.exe".into(),
            )],
            &installed,
        );
        assert_eq!(indie.matched_game_title.as_deref(), Some("The Spike Cross"));

        // Famous catalog game running while Alt-Tabbed to Voltgeist MUST trigger Currently Playing
        let rl = match_currently_playing_game(
            "Voltgeist",
            "voltgeist.exe",
            r"C:\Voltgeist\voltgeist.exe",
            &[(
                "RocketLeague.exe".into(),
                r"D:\Games\rocketleague\Binaries\Win64\RocketLeague.exe".into(),
            )],
            &installed,
        );
        assert_eq!(rl.matched_game_title.as_deref(), Some("Rocket League"));
    }
}
