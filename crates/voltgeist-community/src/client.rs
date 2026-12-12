use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};

pub const DEFAULT_WORKER_URL: &str = "https://api.voltgeist.app";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VoltgeistWorkerConfig {
    pub base_url: String,
    pub offline_mode: bool,
    pub account_uid: String,
    pub hw_hash: String,
}

impl Default for VoltgeistWorkerConfig {
    fn default() -> Self {
        let base_url = std::env::var("VOLTGEIST_COMMUNITY_URL")
            .or_else(|_| std::env::var("X20_COMMUNITY_URL"))
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_WORKER_URL.to_string());
        let host = std::env::var("COMPUTERNAME")
            .or_else(|_| std::env::var("HOSTNAME"))
            .unwrap_or_else(|_| "x20-host".into());
        let user = std::env::var("USERNAME")
            .or_else(|_| std::env::var("USER"))
            .unwrap_or_else(|_| "operator".into());
        let hw_seed = format!("x20ctl:{host}:{user}");
        let hw_hash = format!("hw-{}", fnv1a_64_hex(hw_seed.as_bytes()));
        Self {
            base_url,
            offline_mode: false,
            account_uid: "local-operator".into(),
            hw_hash,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SignedWorkerEnvelope {
    pub url: String,
    pub method: String,
    pub headers: Vec<(String, String)>,
    pub offline_fallback: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WorkerHttpResponse {
    pub status_code: u16,
    pub body: String,
    pub live_network: bool,
    pub summary: String,
}

fn fnv1a_64_hex(input: &[u8]) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in input {
        hash ^= u64::from(b);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

pub fn build_worker_request(
    cfg: &VoltgeistWorkerConfig,
    method: &str,
    path: &str,
    body_bytes: &[u8],
) -> SignedWorkerEnvelope {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let clean_base = cfg.base_url.trim_end_matches('/');
    let clean_path = if path.starts_with('/') {
        path.to_string()
    } else {
        format!("/{path}")
    };
    let sig_seed = format!(
        "{method}:{clean_path}:{}:{}:{ts}:{}",
        cfg.account_uid,
        cfg.hw_hash,
        fnv1a_64_hex(body_bytes)
    );
    let sig = fnv1a_64_hex(sig_seed.as_bytes());

    SignedWorkerEnvelope {
        url: format!("{clean_base}{clean_path}"),
        method: method.to_string(),
        headers: vec![
            ("x-x20-uid".into(), cfg.account_uid.clone()),
            ("x-x20-ts".into(), ts.to_string()),
            ("x-x20-hw-hash".into(), cfg.hw_hash.clone()),
            ("x-x20-sig".into(), sig),
        ],
        offline_fallback: cfg.offline_mode,
    }
}

pub fn build_ecdsa_worker_request(
    cfg: &VoltgeistWorkerConfig,
    method: &str,
    path: &str,
    uid: &str,
    ts_ms: u64,
    sig_b64: &str,
) -> SignedWorkerEnvelope {
    let clean_base = cfg.base_url.trim_end_matches('/');
    let clean_path = if path.starts_with('/') {
        path.to_string()
    } else {
        format!("/{path}")
    };
    SignedWorkerEnvelope {
        url: format!("{clean_base}{clean_path}"),
        method: method.to_string(),
        headers: vec![
            ("x-x20-uid".into(), uid.to_string()),
            ("x-x20-ts".into(), ts_ms.to_string()),
            ("x-x20-hw-hash".into(), cfg.hw_hash.clone()),
            ("x-x20-sig".into(), sig_b64.to_string()),
        ],
        offline_fallback: cfg.offline_mode,
    }
}

pub fn parse_http_url(url: &str) -> Result<(bool, String, u16, String), String> {
    let (https, rest) = if let Some(r) = url.strip_prefix("https://") {
        (true, r)
    } else if let Some(r) = url.strip_prefix("http://") {
        (false, r)
    } else {
        return Err("Worker URL must start with https:// or http://".into());
    };
    let (host_port, path) = match rest.find('/') {
        Some(idx) => (&rest[..idx], &rest[idx..]),
        None => (rest, "/"),
    };
    let (host, port) = match host_port.rsplit_once(':') {
        Some((h, p)) => (
            h.to_string(),
            p.parse::<u16>()
                .map_err(|_| format!("Invalid port in URL '{url}'"))?,
        ),
        None => (host_port.to_string(), if https { 443 } else { 80 }),
    };
    if host.is_empty() {
        return Err("Worker host cannot be empty".into());
    }
    Ok((https, host, port, path.to_string()))
}

#[cfg(target_os = "windows")]
mod win_http {
    use core::ffi::c_void;

    const WINHTTP_ACCESS_TYPE_DEFAULT_PROXY: u32 = 0;
    const WINHTTP_FLAG_SECURE: u32 = 0x0080_0000;
    const WINHTTP_ADDREQ_FLAG_ADD: u32 = 0x2000_0000;
    const WINHTTP_QUERY_STATUS_CODE: u32 = 19;
    const WINHTTP_QUERY_FLAG_NUMBER: u32 = 0x2000_0000;

    #[link(name = "winhttp")]
    extern "system" {
        fn WinHttpOpen(
            psz_agent: *const u16,
            dw_access_type: u32,
            psz_proxy: *const u16,
            psz_proxy_bypass: *const u16,
            dw_flags: u32,
        ) -> *mut c_void;
        fn WinHttpSetTimeouts(
            h_internet: *mut c_void,
            n_resolve_timeout: i32,
            n_connect_timeout: i32,
            n_send_timeout: i32,
            n_receive_timeout: i32,
        ) -> i32;
        fn WinHttpConnect(
            h_session: *mut c_void,
            pswz_server_name: *const u16,
            n_server_port: u16,
            dw_reserved: u32,
        ) -> *mut c_void;
        fn WinHttpOpenRequest(
            h_connect: *mut c_void,
            pwsz_verb: *const u16,
            pwsz_object_name: *const u16,
            pwsz_version: *const u16,
            pwsz_referrer: *const u16,
            ppwsz_accept_types: *const *const u16,
            dw_flags: u32,
        ) -> *mut c_void;
        fn WinHttpAddRequestHeaders(
            h_request: *mut c_void,
            lpsz_headers: *const u16,
            dw_headers_length: u32,
            dw_modifiers: u32,
        ) -> i32;
        fn WinHttpSendRequest(
            h_request: *mut c_void,
            lpsz_headers: *const u16,
            dw_headers_length: u32,
            lp_optional: *const c_void,
            dw_optional_length: u32,
            dw_total_length: u32,
            dw_context: usize,
        ) -> i32;
        fn WinHttpReceiveResponse(h_request: *mut c_void, lp_reserved: *mut c_void) -> i32;
        fn WinHttpQueryHeaders(
            h_request: *mut c_void,
            dw_info_level: u32,
            pwsz_name: *const u16,
            lp_buffer: *mut c_void,
            lpdw_buffer_length: *mut u32,
            lpdw_index: *mut u32,
        ) -> i32;
        fn WinHttpReadData(
            h_request: *mut c_void,
            lp_buffer: *mut c_void,
            dw_number_of_bytes_to_read: u32,
            lpdw_number_of_bytes_read: *mut u32,
        ) -> i32;
        fn WinHttpCloseHandle(h_internet: *mut c_void) -> i32;
    }

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(core::iter::once(0)).collect()
    }

    pub fn request(
        https: bool,
        host: &str,
        port: u16,
        method: &str,
        path: &str,
        headers: &[(String, String)],
        body: &[u8],
    ) -> Result<(u16, String), String> {
        unsafe {
            let agent = to_wide("Voltgeist/0.28.0");
            let session = WinHttpOpen(
                agent.as_ptr(),
                WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                core::ptr::null(),
                core::ptr::null(),
                0,
            );
            if session.is_null() {
                return Err("WinHttpOpen failed".into());
            }
            let _ = WinHttpSetTimeouts(session, 5000, 5000, 5000, 10000);

            let host_w = to_wide(host);
            let connect = WinHttpConnect(session, host_w.as_ptr(), port, 0);
            if connect.is_null() {
                WinHttpCloseHandle(session);
                return Err("WinHttpConnect failed".into());
            }

            let method_w = to_wide(method);
            let path_w = to_wide(path);
            let flags = if https { WINHTTP_FLAG_SECURE } else { 0 };
            let req = WinHttpOpenRequest(
                connect,
                method_w.as_ptr(),
                path_w.as_ptr(),
                core::ptr::null(),
                core::ptr::null(),
                core::ptr::null(),
                flags,
            );
            if req.is_null() {
                WinHttpCloseHandle(connect);
                WinHttpCloseHandle(session);
                return Err("WinHttpOpenRequest failed".into());
            }

            let mut hdr_block = String::from("Content-Type: application/json\r\n");
            for (k, v) in headers {
                hdr_block.push_str(k);
                hdr_block.push_str(": ");
                hdr_block.push_str(v);
                hdr_block.push_str("\r\n");
            }
            let hdr_w = to_wide(&hdr_block);
            let _ = WinHttpAddRequestHeaders(
                req,
                hdr_w.as_ptr(),
                (hdr_w.len() - 1) as u32,
                WINHTTP_ADDREQ_FLAG_ADD,
            );

            let opt_ptr = if body.is_empty() {
                core::ptr::null()
            } else {
                body.as_ptr() as *const c_void
            };
            let ok_send = WinHttpSendRequest(
                req,
                core::ptr::null(),
                0,
                opt_ptr,
                body.len() as u32,
                body.len() as u32,
                0,
            );
            if ok_send == 0 || WinHttpReceiveResponse(req, core::ptr::null_mut()) == 0 {
                WinHttpCloseHandle(req);
                WinHttpCloseHandle(connect);
                WinHttpCloseHandle(session);
                return Err("Voltgeist API unreachable (using signed local cache)".into());
            }

            let mut status_code: u32 = 0;
            let mut status_len = core::mem::size_of::<u32>() as u32;
            let _ = WinHttpQueryHeaders(
                req,
                WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                core::ptr::null(),
                &mut status_code as *mut u32 as *mut c_void,
                &mut status_len,
                core::ptr::null_mut(),
            );

            let mut bytes = Vec::new();
            let mut chunk = [0u8; 4096];
            loop {
                let mut read = 0u32;
                let ok = WinHttpReadData(
                    req,
                    chunk.as_mut_ptr() as *mut c_void,
                    chunk.len() as u32,
                    &mut read,
                );
                if ok == 0 || read == 0 {
                    break;
                }
                bytes.extend_from_slice(&chunk[..read as usize]);
                if bytes.len() > 4_000_000 {
                    break;
                }
            }

            WinHttpCloseHandle(req);
            WinHttpCloseHandle(connect);
            WinHttpCloseHandle(session);

            Ok((
                status_code as u16,
                String::from_utf8_lossy(&bytes).to_string(),
            ))
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod win_http {
    use std::io::Write;
    use std::process::{Command, Stdio};

    pub fn request(
        https: bool,
        host: &str,
        port: u16,
        method: &str,
        path: &str,
        headers: &[(String, String)],
        body: &[u8],
    ) -> Result<(u16, String), String> {
        let scheme = if https { "https" } else { "http" };
        let default_port = if https { 443 } else { 80 };
        let url = if port == default_port {
            format!("{scheme}://{host}{path}")
        } else {
            format!("{scheme}://{host}:{port}{path}")
        };
        let mut cmd = Command::new("curl");
        cmd.args([
            "--silent",
            "--show-error",
            "--location",
            "--max-time",
            "15",
            "-X",
            method,
            "-A",
            "Voltgeist/0.28.0",
            "-w",
            "\n%{http_code}",
        ]);
        for (k, v) in headers {
            cmd.arg("-H").arg(format!("{k}: {v}"));
        }
        if !body.is_empty() {
            cmd.arg("--data-binary").arg("@-");
            cmd.stdin(Stdio::piped());
        }
        cmd.arg(&url).stdout(Stdio::piped()).stderr(Stdio::piped());

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Could not launch curl for Community sync: {e}"))?;
        if !body.is_empty() {
            if let Some(mut stdin) = child.stdin.take() {
                let _ = stdin.write_all(body);
            }
        }
        let output = child
            .wait_with_output()
            .map_err(|e| format!("Community HTTP wait failed: {e}"))?;
        if !output.status.success() && output.stdout.is_empty() {
            return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
        }
        let raw = String::from_utf8_lossy(&output.stdout).to_string();
        if let Some((resp_body, code_str)) = raw.rsplit_once('\n') {
            if let Ok(code) = code_str.trim().parse::<u16>() {
                return Ok((code, resp_body.to_string()));
            }
        }
        Ok((200, raw))
    }
}

pub fn execute_worker_request(
    envelope: &SignedWorkerEnvelope,
    body: &[u8],
) -> WorkerHttpResponse {
    if envelope.offline_fallback {
        return WorkerHttpResponse {
            status_code: 0,
            body: String::new(),
            live_network: false,
            summary: "Offline mode active (signed local cache)".into(),
        };
    }
    let parsed = match parse_http_url(&envelope.url) {
        Ok(p) => p,
        Err(e) => {
            return WorkerHttpResponse {
                status_code: 0,
                body: String::new(),
                live_network: false,
                summary: e,
            };
        }
    };
    match win_http::request(
        parsed.0,
        &parsed.1,
        parsed.2,
        &envelope.method,
        &parsed.3,
        &envelope.headers,
        body,
    ) {
        Ok((code, text)) => WorkerHttpResponse {
            status_code: code,
            body: text,
            live_network: true,
            summary: format!("Voltgeist API HTTPS {code} ({})", envelope.url),
        },
        Err(msg) => WorkerHttpResponse {
            status_code: 0,
            body: String::new(),
            live_network: false,
            summary: msg,
        },
    }
}
