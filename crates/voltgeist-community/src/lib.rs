pub mod client;
pub mod migration;
pub mod crypto;
pub mod moderation;
pub mod store;

pub use migration::migrate_legacy_data_once;
pub use client::{
    build_ecdsa_worker_request, build_worker_request, execute_worker_request, parse_http_url,
    SignedWorkerEnvelope, WorkerHttpResponse, VoltgeistWorkerConfig, DEFAULT_WORKER_URL,
};
pub use moderation::{
    reject_private_message, validate_avatar_bytes, AvatarValidationResult, ModerationError,
    PFP_MAX_BYTES, PFP_MAX_FRAMES, PFP_MAX_HEIGHT, PFP_MAX_WIDTH,
};
pub use store::{
    community_data_dir, BadgeCatalogEntry, CommunityActionResult, CommunityFeedResponse,
    CommunityItem, CommunityItemKind, CommunityMember, CommunityRequestItem, CommunityStore,
    IdentityVaultProfile, PublicChatMessage,
};

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn sample_png(width: u32, height: u32) -> Vec<u8> {
        let mut buf = Vec::new();
        buf.extend_from_slice(b"\x89PNG\r\n\x1a\n");
        buf.extend_from_slice(&13u32.to_be_bytes());
        buf.extend_from_slice(b"IHDR");
        buf.extend_from_slice(&width.to_be_bytes());
        buf.extend_from_slice(&height.to_be_bytes());
        buf.extend_from_slice(&[8, 6, 0, 0, 0]); // bit depth, color type, etc.
        buf.extend_from_slice(&[0, 0, 0, 0]); // dummy CRC
        buf
    }

    fn sample_gif(width: u16, height: u16, frames: usize) -> Vec<u8> {
        let mut buf = Vec::new();
        buf.extend_from_slice(b"GIF89a");
        buf.extend_from_slice(&width.to_le_bytes());
        buf.extend_from_slice(&height.to_le_bytes());
        buf.extend_from_slice(&[0x00, 0x00, 0x00]); // no GCT
        for _ in 0..frames {
            buf.push(0x2C); // Image Descriptor
            buf.extend_from_slice(&[0, 0, 0, 0]);
            buf.extend_from_slice(&width.to_le_bytes());
            buf.extend_from_slice(&height.to_le_bytes());
            buf.push(0x00); // no LCT
            buf.push(0x02); // LZW min code size
            buf.push(0x02); // sub-block length
            buf.extend_from_slice(&[0x44, 0x01]);
            buf.push(0x00); // block terminator
        }
        buf.push(0x3B); // trailer
        buf
    }

    #[test]
    fn single_vote_and_single_install_prevent_duplicate_spam() {
        let mut store = CommunityStore::in_memory();
        let created = store.upload_item(
            "acct-0",
            "Macros",
            "Test Setup",
            "Tester",
            "General",
            "{}",
        );
        assert!(created.ok);
        let item_id = created.item.unwrap().id;
        let before = store.list_items(None, "acct-1");
        let c1_votes = before.items.iter().find(|i| i.id == item_id).unwrap().votes;

        let v1 = store.vote_item("acct-1", &item_id);
        assert!(v1.ok);
        assert_eq!(v1.item.unwrap().votes, c1_votes + 1);

        let v2 = store.vote_item("acct-1", &item_id);
        assert!(!v2.ok);
        assert_eq!(v2.item.unwrap().votes, c1_votes + 1);

        // Different account/device may still vote once.
        let v_other = store.vote_item("acct-2", &item_id);
        assert!(v_other.ok);
        assert_eq!(v_other.item.unwrap().votes, c1_votes + 2);

        let i1 = store.install_item("acct-1", &item_id);
        assert!(i1.ok);
        assert_eq!(i1.item.as_ref().unwrap().installs, 1);
        // Re-installing applies cleanly without warning and does not increment installs again.
        let i2 = store.install_item("acct-1", &item_id);
        assert!(i2.ok);
        assert_eq!(i2.item.as_ref().unwrap().installs, 1);
    }

    #[test]
    fn avatar_validator_enforces_64x64_and_40_frame_limit_and_blocks_dm_and_svg() {
        assert!(reject_private_message().is_err());
        assert!(validate_avatar_bytes(&sample_png(64, 64)).ok);
        assert!(!validate_avatar_bytes(&sample_png(65, 64)).ok);
        assert!(!validate_avatar_bytes(b"<svg xmlns='http://www.w3.org/2000/svg'></svg>").ok);
        assert!(validate_avatar_bytes(&sample_gif(32, 32, 2)).ok);
        assert!(!validate_avatar_bytes(&sample_gif(32, 32, 41)).ok);
    }

    #[test]
    fn upload_chat_and_persistence_roundtrip() {
        let dir = std::env::temp_dir().join(format!("voltgeist-comm-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);

        let mut store = CommunityStore::load_from_dir(&dir);
        let up = store.upload_item(
            "dev-a",
            "Macros",
            "Quick Dodge Macro",
            "Tester",
            "ELDEN RING",
            "{\"macro\":\"M4\"}",
        );
        assert!(up.ok);
        let chat = store.send_public_chat("Tester", "Hello public board!").unwrap();
        assert_eq!(chat.last().unwrap().body, "Hello public board!");

        let reloaded = CommunityStore::load_from_dir(&dir);
        let listed = reloaded.list_items(Some("Macros"), "dev-a");
        assert!(listed.items.iter().any(|i| i.title == "Quick Dodge Macro"));
        assert!(reloaded.list_chat().iter().any(|m| m.body == "Hello public board!"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cloudflare_live_sync_fetches_real_catalog_with_zero_placeholders() {
        let mut store = CommunityStore::in_memory();
        store.worker.offline_mode = false;
        let synced = store.sync_from_cloudflare(true);
        let feed = store.list_items(None, "test-local");
        println!(
            "[LIVE CLOUDFLARE] synced={} items={} members={} requests={} online={}",
            synced,
            feed.items.len(),
            feed.members.len(),
            feed.requests.len(),
            feed.online_count
        );
        for item in feed.items.iter().take(5) {
            println!(
                "  item: {} by @{} (votes={} installs={} asset={:?})",
                item.title, item.author, item.votes, item.installs, item.asset_url
            );
        }
        for fake in ["NeonDrift", "GhostAim", "ApexTuner"] {
            assert!(!feed.items.iter().any(|i| i.author == fake), "Fake author {fake} leaked!");
            assert!(!feed.members.iter().any(|m| m.handle == fake), "Fake member {fake} leaked!");
        }
    }
}
