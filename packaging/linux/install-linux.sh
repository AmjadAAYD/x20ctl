#!/usr/bin/env bash
set -euo pipefail

# Voltgeist Linux Installer
# Supports AppImage, standalone binary, or .deb install + optional PC Mode (uinput + udev rules).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_NAME="Voltgeist"
BIN_NAME="voltgeist"
INSTALL_DIR="${HOME}/.local/bin"
DESKTOP_DIR="${HOME}/.local/share/applications"
ICON_DIR="${HOME}/.local/share/icons/hicolor/128x128/apps"
INSTALL_PC_MODE=""
SOURCE_BIN=""

usage() {
  cat <<EOF
Voltgeist Linux Setup

Usage:
  ./install-linux.sh [options]

Options:
  --binary <path>     Path to voltgeist binary or AppImage to install
  --with-pc-mode      Install Linux PC Mode (uinput kernel module + udev controller rules)
  --no-pc-mode        Skip PC Mode udev/uinput installation
  -h, --help          Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --binary)
      SOURCE_BIN="${2:-}"
      shift 2
      ;;
    --with-pc-mode)
      INSTALL_PC_MODE="yes"
      shift
      ;;
    --no-pc-mode)
      INSTALL_PC_MODE="no"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage
      exit 1
      ;;
  esac
done

echo "=================================================="
echo "  Voltgeist Linux Setup"
echo "=================================================="

# 1. Locate binary or AppImage if not passed explicitly
if [[ -z "${SOURCE_BIN}" ]]; then
  for cand in \
    "${SCRIPT_DIR}/voltgeist" \
    "${SCRIPT_DIR}/../../target/release/voltgeist" \
    "${SCRIPT_DIR}"/*.AppImage; do
    if [[ -f "${cand}" ]]; then
      SOURCE_BIN="${cand}"
      break
    fi
  done
fi

mkdir -p "${INSTALL_DIR}" "${DESKTOP_DIR}" "${ICON_DIR}"

if [[ -n "${SOURCE_BIN}" && -f "${SOURCE_BIN}" ]]; then
  install -m 755 "${SOURCE_BIN}" "${INSTALL_DIR}/${BIN_NAME}"
  echo "[OK] Installed ${BIN_NAME} to ${INSTALL_DIR}/${BIN_NAME}"
else
  echo "[INFO] No prebuilt Linux binary passed via --binary; installing desktop entry and hardware rules."
fi

# 2. Install application icon and .desktop launcher
ICON_SRC="${SCRIPT_DIR}/../../src-tauri/icons/128x128.png"
if [[ -f "${SCRIPT_DIR}/voltgeist.png" ]]; then ICON_SRC="${SCRIPT_DIR}/voltgeist.png"; fi
if [[ -f "${ICON_SRC}" ]]; then
  install -m 644 "${ICON_SRC}" "${ICON_DIR}/voltgeist.png"
fi

cat > "${DESKTOP_DIR}/voltgeist.desktop" <<EOF
[Desktop Entry]
Name=Voltgeist
Comment=Controller Studio for EasySMX, GameSir, and Standard Gamepads
Exec=${INSTALL_DIR}/${BIN_NAME}
Icon=voltgeist
Terminal=false
Type=Application
Categories=Game;Utility;Settings;
Keywords=controller;gamepad;gamesir;easysmx;voltgeist;
StartupWMClass=voltgeist
EOF
echo "[OK] Created desktop launcher at ${DESKTOP_DIR}/voltgeist.desktop"

# 3. Optional PC Mode & Hardware Permissions (uinput + udev rules)
if [[ -z "${INSTALL_PC_MODE}" ]]; then
  echo ""
  echo "PC Mode on Linux uses the built-in kernel uinput driver plus udev rules for:"
  echo "  - Native GameSir (VID 0x3537) 0xFFF0 HID banks, RGB, and fast battery reader"
  echo "  - Native EasySMX USB / 2.4 GHz & X20 Pro screen flash serial access"
  echo "  - Virtual PC Mode (custom curves, remaps, macros, mouse/keyboard injection)"
  read -r -p "Install PC Mode (uinput + udev controller rules) now? [Y/n] " REPLY
  if [[ -z "${REPLY}" || "${REPLY}" =~ ^[Yy]$ ]]; then
    INSTALL_PC_MODE="yes"
  else
    INSTALL_PC_MODE="no"
  fi
fi

if [[ "${INSTALL_PC_MODE}" == "yes" ]]; then
  RULES_SRC="${SCRIPT_DIR}/99-voltgeist-controllers.rules"
  if [[ ! -f "${RULES_SRC}" ]]; then
    echo "[ERROR] Missing ${RULES_SRC}" >&2
    exit 1
  fi
  echo "[INFO] Installing udev rules and enabling kernel uinput (requires sudo)..."
  sudo install -m 644 "${RULES_SRC}" /etc/udev/rules.d/99-voltgeist-controllers.rules
  printf 'uinput\n' | sudo tee /etc/modules-load.d/voltgeist-uinput.conf >/dev/null
  sudo modprobe uinput || true
  sudo usermod -aG input "${USER}" || true
  sudo udevadm control --reload-rules
  sudo udevadm trigger
  echo "[OK] Linux PC Mode (uinput + udev rules) installed."
  echo "     Replug your controller (or log out/in once for 'input' group membership)."
else
  echo "[INFO] Skipped PC Mode udev/uinput setup. You can enable it later in Settings -> PC Mode."
fi

echo ""
echo "Setup complete. Launch Voltgeist from your application menu or run: ${INSTALL_DIR}/${BIN_NAME}"
