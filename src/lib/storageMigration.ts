// Silent one-time localStorage key migration preserving existing user settings
// (theme, language, audio volume, Discord RPC prefs, cached identity, and hidden games).
const LEGACY_PREFIX_UNDERSCORE = "x20ctl_";
const LEGACY_PREFIX_DOT = "x20ctl.";

export function migrateLegacyStorageOnce(): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    if (window.localStorage.getItem("voltgeist_storage_migrated_v1") === "1") return;
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k) keys.push(k);
    }
    for (const key of keys) {
      let target: string | null = null;
      if (key.startsWith(LEGACY_PREFIX_UNDERSCORE)) {
        target = "voltgeist_" + key.slice(LEGACY_PREFIX_UNDERSCORE.length);
      } else if (key.startsWith(LEGACY_PREFIX_DOT)) {
        target = "voltgeist." + key.slice(LEGACY_PREFIX_DOT.length);
      }
      if (target && window.localStorage.getItem(target) === null) {
        const val = window.localStorage.getItem(key);
        if (val !== null) window.localStorage.setItem(target, val);
      }
    }
    window.localStorage.setItem("voltgeist_storage_migrated_v1", "1");
  } catch {
    // Non-fatal in restricted webview contexts
  }
}

migrateLegacyStorageOnce();
