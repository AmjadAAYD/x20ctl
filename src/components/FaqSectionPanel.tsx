import { useState } from "react";
import { backend } from "../bridge";
import { playCue } from "../audio";
import { GITHUB_REPO_URL } from "./SupportPopover";

interface FaqItem {
  id: string;
  question: string;
  badge?: string;
  answer: string[];
  linkLabel?: string;
  linkUrl?: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: "is-it-a-virus",
    question: "Is Voltgeist a virus? Why did Windows SmartScreen show a warning?",
    badge: "Security",
    answer: [
      "No. Voltgeist is 100% open-source, transparent, and safe. Windows Defender SmartScreen warns on almost every independent free Windows application that does not pay hundreds of dollars per year for an EV code-signing certificate.",
      "Every single line of Rust, TypeScript, HID transport, and installer packaging is publicly auditable on GitHub. There is zero hidden telemetry, zero ads, zero keylogging, and zero background crypto or data collection.",
      "Why does Voltgeist talk to USB, Bluetooth LE, and ViGEmBus? Only to read battery levels, apply deadzones/curves/RGB/vibration to your controller, and emulate a standard virtual Xbox 360 gamepad when you intentionally turn on PC Mode.",
      "You can verify every release binary using its published SHA-256 checksum on GitHub Releases or compile the exact executable yourself from source.",
    ],
    linkLabel: "Inspect Full Source on GitHub",
    linkUrl: GITHUB_REPO_URL,
  },
  {
    id: "affiliation",
    question: "Is Voltgeist an official EasySMX or GameSir application?",
    answer: [
      "No. Voltgeist is an independent community-built controller studio. It is not affiliated with, endorsed by, or sponsored by EasySMX or GameSir.",
      "All controller names, logos, and hardware trademarks belong to their respective owners. Protocol support is built from open research, clean hardware testing, and community captures.",
    ],
  },
  {
    id: "firmware-safety",
    question: "Can Voltgeist brick my controller or flash bad firmware?",
    badge: "Hardware Guard",
    answer: [
      "No. Voltgeist permanently blocks OTA firmware flashing at the protocol level (including EasySMX OTA command 0x1D and GameSir firmware upload packets). It is physically impossible for Voltgeist to overwrite your controller bootloader.",
      "All tuning writes target standard user settings only (remaps, deadzones, curves, trigger stops, vibration, RGB, polling rate, and onboard memory banks). Always use official EasySMX or GameSir Nexus / Connect tools if you want to upgrade firmware.",
    ],
  },
  {
    id: "anticheat",
    question: "Is PC Mode safe with competitive anti-cheat systems?",
    answer: [
      "Voltgeist PC Mode uses the Microsoft WHQL-signed ViGEmBus virtual Xbox 360 driver to present a normal standard gamepad to games. It never injects DLLs into games, never reads game memory, and never installs HidHide automatically.",
      "On native EasySMX and GameSir models, onboard settings (deadzones, curves, triggers, vibration, polling rate) are saved straight onto the controller hardware itself, so you do not even need PC Mode running during competitive matches.",
    ],
  },
  {
    id: "disconnects",
    question: "Why does my 8000 Hz or wireless controller randomly disconnect mid-game?",
    answer: [
      "Mid-game disconnects are usually caused by Windows USB Selective Suspend putting the dongle hub to sleep, an unpowered front-panel USB port struggling with 4000 Hz to 8000 Hz polling current, or a weak Bluetooth battery reading.",
      "Open Hardware & Diagnostics in Settings and run the Smart Diagnosis Wizard or USB Power Audit. Voltgeist checks your real Windows power plan, USB root hubs, and live link stability and tells you the exact cause.",
    ],
  },
  {
    id: "linux",
    question: "Does Voltgeist support Linux and Steam Deck?",
    answer: [
      "Yes. Voltgeist includes full Linux support for USB/HID (/dev/hidraw), GameSir native HID, EasySMX BLE via BlueZ, virtual gamepad PC Mode via /dev/uinput, PulseAudio/PipeWire audio haptics, Steam/Lutris/Heroic game detection, and an automated install script with udev rules.",
    ],
  },
  {
    id: "offline",
    question: "Does Voltgeist work completely offline?",
    answer: [
      "Yes. Enable Offline Mode in Settings (System Updates) at any time. All controller profiles, Studio tuning, onboard bank flashing, Eco Saver, curves, and local game artwork stay 100% functional without any internet connection.",
    ],
  },
];

export function FaqSectionPanel() {
  const [openId, setOpenId] = useState<string>("is-it-a-virus");

  return (
    <div
      data-testid="ps5-faq-panel"
      style={{ display: "flex", flexDirection: "column", gap: 12 }}
    >
      {FAQ_ITEMS.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div
            key={item.id}
            className="ps5-gloss-tile"
            data-testid={`faq-item-${item.id}`}
            style={{
              padding: "16px 20px",
              transition: "background 160ms ease",
            }}
          >
            <button
              type="button"
              onClick={() => {
                playCue("nav");
                setOpenId(isOpen ? "" : item.id);
              }}
              style={{
                width: "100%",
                background: "transparent",
                border: "none",
                padding: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 14,
                cursor: "pointer",
                textAlign: "left",
                color: "#FFFFFF",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <span style={{ fontSize: 16, fontWeight: 600, color: "#FFFFFF", lineHeight: 1.35 }}>
                  {item.question}
                </span>
                {item.badge && (
                  <span
                    className="ps5-status-indicator"
                    style={{ fontSize: 11, padding: "2px 10px", flexShrink: 0 }}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <span
                style={{
                  fontSize: 18,
                  color: "rgba(210, 224, 245, 0.72)",
                  flexShrink: 0,
                  transform: isOpen ? "rotate(45deg)" : "none",
                  transition: "transform 160ms ease",
                }}
              >
                +
              </span>
            </button>

            {isOpen && (
              <div
                style={{
                  marginTop: 12,
                  paddingTop: 12,
                  borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 9,
                }}
              >
                {item.answer.map((para, idx) => (
                  <p
                    key={idx}
                    style={{
                      margin: 0,
                      fontSize: 14,
                      color: "rgba(214, 228, 244, 0.84)",
                      lineHeight: 1.6,
                    }}
                  >
                    {para}
                  </p>
                ))}
                {item.linkLabel && item.linkUrl && (
                  <div style={{ marginTop: 4 }}>
                    <button
                      type="button"
                      onClick={() => {
                        playCue("enter");
                        void backend.openExternalUrl(item.linkUrl!).catch(() => {});
                      }}
                      className="ps5-frosted-pill"
                      style={{ height: 38, padding: "0 18px", fontSize: 13 }}
                    >
                      {item.linkLabel}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
