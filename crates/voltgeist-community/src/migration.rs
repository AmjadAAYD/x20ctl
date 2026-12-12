use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Once;

static MIGRATION_ONCE: Once = Once::new();

// Legacy directory names retained strictly inside this one-time migration helper
// so existing users upgrading to Voltgeist preserve their P-256 identity vault,
// badges, overlay positions, studio drafts, backups, and game databases.
const LEGACY_APP_DIR_MIXED: &str = "X20Ctl";
const LEGACY_APP_DIR_UPPER: &str = "X20CTL";
const LEGACY_APP_DIR_LOWER: &str = "x20ctl";
const LEGACY_VAULT_DIR: &str = "X20CTL-Vault";
const LEGACY_STUDIO_DRAFT: &str = "x20ctl-studio-draft.json";
const NEW_STUDIO_DRAFT: &str = "voltgeist-studio-draft.json";

// Publish complete files only. A competing process or an existing destination
// wins, even when both instances checked for it at the same time.
fn copy_tree(src: &Path, dst: &Path) -> std::io::Result<usize> {
    if src == dst || !src.try_exists()? || src.is_symlink() || dst.is_symlink() {
        return Ok(0);
    }
    fs::create_dir_all(dst)?;
    let mut copied = 0;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let path = entry.path();
        let name = entry.file_name();
        let target = if name
            .to_string_lossy()
            .eq_ignore_ascii_case(LEGACY_STUDIO_DRAFT)
        {
            dst.join(NEW_STUDIO_DRAFT)
        } else {
            dst.join(name)
        };
        let kind = entry.file_type()?;
        if kind.is_dir() {
            copied += copy_tree(&path, &target)?;
        } else if kind.is_file() && !target.try_exists()? && !target.is_symlink() {
            let tmp = dst.join(format!(".import-{}-{}", std::process::id(), copied));
            let mut opts = fs::OpenOptions::new();
            opts.write(true).create_new(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                opts.mode(0o600);
            }
            let mut out = opts.open(&tmp)?;
            let result = (|| {
                std::io::copy(&mut fs::File::open(&path)?, &mut out)?;
                out.sync_all()?;
                drop(out);
                match fs::hard_link(&tmp, &target) {
                    Ok(()) => Ok(1),
                    Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Ok(0),
                    Err(e) => Err(e),
                }
            })();
            fs::remove_file(&tmp)?;
            copied += result?;
        }
    }
    Ok(copied)
}

fn migrate_directory_missing_only(src: &Path, dst: &Path) -> usize {
    let marker = dst.join(".legacy-import-v1");
    if !src.is_dir() || src.is_symlink() || dst.is_symlink() || marker.exists() {
        return 0;
    }
    match copy_tree(src, dst) {
        Ok(n) => {
            let _ = fs::File::create_new(marker);
            n
        }
        Err(e) => {
            eprintln!("Voltgeist will retry the legacy data import on next launch ({e})");
            0
        }
    }
}

/// Runs a silent, non-destructive one-time migration from legacy user data and
/// ECDSA P-256 vault directories into the Voltgeist local storage folders.
pub fn migrate_legacy_data_once() {
    MIGRATION_ONCE.call_once(|| {
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            let root = PathBuf::from(&local);
            let dst = root.join("Voltgeist");
            let _ = migrate_directory_missing_only(&root.join(LEGACY_APP_DIR_MIXED), &dst);
            let _ = migrate_directory_missing_only(&root.join(LEGACY_APP_DIR_UPPER), &dst);
        }
        if let Ok(roaming) = std::env::var("APPDATA") {
            let root = PathBuf::from(&roaming);
            let _ = migrate_directory_missing_only(
                &root.join(LEGACY_VAULT_DIR),
                &root.join("Voltgeist-Vault"),
            );
            let _ = migrate_directory_missing_only(
                &root.join(LEGACY_APP_DIR_MIXED),
                &root.join("Voltgeist"),
            );
        }
        for xdg in ["XDG_CONFIG_HOME", "XDG_CACHE_HOME"]
            .into_iter()
            .filter_map(|key| std::env::var_os(key))
        {
            let root = PathBuf::from(&xdg);
            let _ = migrate_directory_missing_only(
                &root.join(LEGACY_APP_DIR_LOWER),
                &root.join("voltgeist"),
            );
        }
        if let Ok(home) = std::env::var("HOME") {
            let h = PathBuf::from(&home);
            let _ = migrate_directory_missing_only(
                &h.join(".local").join("share").join(LEGACY_APP_DIR_MIXED),
                &h.join(".local").join("share").join("Voltgeist"),
            );
            let _ = migrate_directory_missing_only(
                &h.join(".config").join(LEGACY_APP_DIR_LOWER),
                &h.join(".config").join("voltgeist"),
            );
            let _ = migrate_directory_missing_only(
                &h.join(".cache").join(LEGACY_APP_DIR_LOWER),
                &h.join(".cache").join("voltgeist"),
            );
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrates_legacy_vault_and_draft_without_overwriting_existing() {
        let base = std::env::temp_dir().join(format!("voltgeist-mig-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let legacy = base.join("legacy");
        let dst = base.join("voltgeist");
        fs::create_dir_all(legacy.join("backups")).unwrap();

        fs::write(
            legacy.join("community-identity.json"),
            r#"{"Handle":"LegacyMaker"}"#,
        )
        .unwrap();
        fs::write(legacy.join(LEGACY_STUDIO_DRAFT), r#"{"draft":1}"#).unwrap();
        fs::write(legacy.join("backups").join("b1.json"), r#"{"ok":true}"#).unwrap();

        fs::create_dir_all(&dst).unwrap();
        fs::write(dst.join("overlay-config.json"), r#"{"scale":1.25}"#).unwrap();
        fs::write(legacy.join("overlay-config.json"), r#"{"scale":0.80}"#).unwrap();

        let copied = migrate_directory_missing_only(&legacy, &dst);
        assert_eq!(copied, 3);
        assert_eq!(
            fs::read_to_string(dst.join("community-identity.json")).unwrap(),
            r#"{"Handle":"LegacyMaker"}"#
        );
        assert_eq!(
            fs::read_to_string(dst.join(NEW_STUDIO_DRAFT)).unwrap(),
            r#"{"draft":1}"#
        );
        assert_eq!(
            fs::read_to_string(dst.join("backups").join("b1.json")).unwrap(),
            r#"{"ok":true}"#
        );
        assert_eq!(
            fs::read_to_string(dst.join("overlay-config.json")).unwrap(),
            r#"{"scale":1.25}"#
        );

        assert!(legacy.join(LEGACY_STUDIO_DRAFT).exists());
        fs::remove_file(dst.join(NEW_STUDIO_DRAFT)).unwrap();
        assert_eq!(migrate_directory_missing_only(&legacy, &dst), 0);
        assert!(!dst.join(NEW_STUDIO_DRAFT).exists());
        let _ = fs::remove_dir_all(&base);
    }
}
