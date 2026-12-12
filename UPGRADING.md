# Upgrading to Voltgeist

The current historical installers are named X20CTL. Future packages use Voltgeist. Get the [official build](https://voltgeist.app/#download) for your operating system. Check the file against SHA256SUMS.txt from the same release before opening it.

Close the previous app, including its tray process. Keep your existing data until you have checked your profiles and identity in Voltgeist. Use the same Windows or Linux account.

- **Windows MSI** — Use the same installer format. Voltgeist retains the x64 UpgradeCode from the published v0.028 MSI. The next installer must have a higher product version.
- **Windows setup** — The NSIS product name changes. An older installation or shortcut can remain alongside Voltgeist. Confirm your settings before removing an older build. Leave any option to delete user data unchecked.
- **Portable** — Keep the existing adjacent `data` folder. Put the new executable next to it.
- **Linux** — For the setup archive, extract it and run `./install-linux.sh --binary ./voltgeist`. An older launcher may remain. For AppImage or Debian packages see [Installation](README.plain.md#installation).

## What stays compatible

The internal application identifier remains `com.x20ctl.app` to keep access to the same WebView profile. On first launch, settings with the old storage prefixes are copied to missing Voltgeist keys. Original keys stay in place.

Windows data comes from the X20Ctl directory under LocalAppData and the X20CTL-Vault directory under roaming AppData. Linux data comes from `~/.local/share/X20Ctl` and the x20ctl config and cache directories, including custom XDG paths. The migration preserves originals and skips existing files. It renames the studio draft when copying. Avoid sharing identity or vault files with anyone.

Both X20C1 and VGC1 curve codes, earlier setup exports and version 1 backups remain readable. Hardware model names, identity derivation, the Discord artwork key, referral links and Ko-fi account remain compatible with earlier releases.
