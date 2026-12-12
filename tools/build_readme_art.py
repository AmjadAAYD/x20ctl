"""Generate the full-page PlayStation 5 Console-OS animated SVG README slices
in assets/readme/bg/ and update README.md with seamless zero-seam stitching.

Usage:
    python tools/build_readme_art.py --tag v0.028
"""
from __future__ import annotations

import argparse
import base64
import html
import io
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BG_DIR = ROOT / "assets" / "readme" / "bg"
CTRL_DIR = ROOT / "public" / "controllers"
BRAND_DIR = ROOT / "public" / "brand"
BADGES_DIR = ROOT / "public" / "badges"
SHOTS_DIR = ROOT / "docs" / "screenshots"

W = 1000
MARGIN = 48
CONTENT_W = W - 2 * MARGIN  # 904

# PlayStation 5 Console-OS Palette (Obsidian Cobalt + Luminous Silk Waves, zero space/stars)
PS5_EDGE = "#040711"
PS5_MID = "#081226"
PS5_CORE = "#0D1B38"
CARD_FILL = "#0A1326"
CARD_ELEV = "#0F1C36"
PILL_FILL = "#0E1930"
PILL_PRI_TOP = "#1E40AF"
PILL_PRI_MID = "#172E6E"
PILL_PRI_BOT = "#122354"
BORDER_GLASS = "#DCEBFF"
TEXT_PRIMARY = "#F8FAFC"
TEXT_SECONDARY = "#C4D1E6"
TEXT_MUTED = "#8496B2"
PS5_CYAN = "#38BDF8"
PS5_BLUE = "#3B82F6"
EASY_GOLD = "#F59E0B"
GS_CRIMSON = "#EF4444"
XBOX_GREEN = "#22C55E"
HEART_ROSE = "#F43F75"

FONT_SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
FONT_MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'

EASYSMX_LINEUP = [
    ("X20 Pro", CTRL_DIR / "x20_pro/front-full.webp", "BLE + LCD", EASY_GOLD, True),
    ("X20", CTRL_DIR / "x20/front-full.webp", "Native BLE", EASY_GOLD, True),
    ("X10", CTRL_DIR / "x10/front-full.webp", "KRLY BLE", EASY_GOLD, True),
    ("D10", CTRL_DIR / "d10/front-full.webp", "USB + IMU", EASY_GOLD, True),
    ("X15", CTRL_DIR / "x15/front-full.webp", "PC Mode", PS5_CYAN, False),
    ("X05 Pro", CTRL_DIR / "x05_pro/front-full.webp", "PC Mode", PS5_CYAN, False),
    ("Dune 8K", CTRL_DIR / "dune/front-full.webp", "PC Mode", PS5_CYAN, False),
]

GAMESIR_XBOX_LINEUP = [
    ("G7 Pro 8K", CTRL_DIR / "gamesir_g7_pro_8k/front-full.webp", "8000 Hz HID", GS_CRIMSON, True),
    ("G7 Pro", CTRL_DIR / "gamesir_g7_pro/front-full.webp", "Tri-Mode", GS_CRIMSON, True),
    ("Cyclone 2", CTRL_DIR / "gamesir_cyclone_2/front-full.webp", "TMR + RGB", GS_CRIMSON, True),
    ("Tarantula 8K", CTRL_DIR / "gamesir_tarantula_pro_8k/front-full.webp", "9-Btn 8K", GS_CRIMSON, True),
    ("G7 SE", CTRL_DIR / "gamesir_g7_se/front-full.webp", "3-Bank HID", GS_CRIMSON, True),
    ("Xbox / Generic", CTRL_DIR / "xbox_series_x/front-full.webp", "XInput / evdev", XBOX_GREEN, True),
]


def _esc(text: str) -> str:
    return html.escape(text, quote=True)


def _display_version(tag: str) -> str:
    clean = tag.strip().lstrip("vV")
    return f"V{clean}"


def _load_webp_uri(
    path: Path, target_width: int, crop_alpha: bool = True, quality: int = 86
) -> tuple[str, int, int]:
    with Image.open(path) as img:
        rgba = img.convert("RGBA") if crop_alpha else img.convert("RGB")
        if crop_alpha:
            bbox = rgba.getbbox()
            if bbox:
                rgba = rgba.crop(bbox)
        w, h = rgba.size
        target_height = max(1, round(h * (target_width / w)))
        resized = rgba.resize((target_width, target_height), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        resized.save(buf, format="WEBP", quality=quality, method=6)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/webp;base64,{b64}", target_width, target_height


def _fit_box(uri_size: tuple[str, int, int], max_w: float, max_h: float) -> tuple[str, float, float]:
    uri, w, h = uri_size
    scale = min(max_w / w, max_h / h)
    return uri, round(w * scale, 2), round(h * scale, 2)


@dataclass(frozen=True)
class _AmbientLight:
    cx: float
    cy: float
    rx: float
    ry: float
    color: str
    opacity: float


def _build_ps5_canvas(y_offsets: dict[str, float], total_h: int) -> tuple[list[_AmbientLight], list[str]]:
    """Build PlayStation 5 flowing luminous silk wave ribbons & studio lighting washes."""
    hero_y = y_offsets["hero"]
    thx_y = y_offsets["thanks"]
    demo_y = y_offsets["demo"]
    ov_y = y_offsets["overview"]
    s1_y = y_offsets["spot_1"]
    s2_y = y_offsets["spot_2"]
    s3_y = y_offsets["spot_3"]
    s4_y = y_offsets["spot_4"]
    mod_y = y_offsets["models"]
    dl_y = y_offsets["download_head"]
    saf_y = y_offsets["safety"]
    cred_y = y_offsets["credits"]
    end_y = y_offsets["end"]

    lights = [
        # PlayStation 5 cool cobalt + silver studio keylight across Hero, with warm gold & crimson rim behind pads
        _AmbientLight(260, hero_y + 120, 420, 240, "#38BDF8", 0.11),
        _AmbientLight(690, hero_y + 190, 340, 220, "#2563EB", 0.16),
        _AmbientLight(845, hero_y + 230, 260, 180, "#EF4444", 0.11),
        _AmbientLight(620, hero_y + 245, 250, 170, "#F59E0B", 0.08),
        # Warm golden EasySMX studio wash behind Thanks card
        _AmbientLight(240, thx_y + 140, 360, 180, "#F59E0B", 0.11),
        _AmbientLight(520, thx_y + 140, 440, 190, "#2563EB", 0.09),
        _AmbientLight(800, thx_y + 140, 340, 180, "#FBBF24", 0.09),
        # Luminous PS5 sapphire studio washes behind Live Tour + Overview + Spotlights
        _AmbientLight(500, demo_y + 300, 520, 310, "#2563EB", 0.12),
        _AmbientLight(220, ov_y + 170, 460, 240, "#38BDF8", 0.08),
        _AmbientLight(780, s1_y + 300, 480, 310, "#EF4444", 0.10),
        _AmbientLight(240, s2_y + 300, 500, 310, "#38BDF8", 0.10),
        _AmbientLight(760, s3_y + 300, 480, 310, "#F59E0B", 0.09),
        _AmbientLight(260, s4_y + 300, 480, 300, "#22C55E", 0.08),
        # Brand-matched glows for Hardware Showroom (Gold EasySMX row + Crimson GameSir row + Emerald Xbox)
        _AmbientLight(500, mod_y + 170, 520, 190, "#F59E0B", 0.10),
        _AmbientLight(420, mod_y + 345, 480, 190, "#EF4444", 0.10),
        _AmbientLight(860, mod_y + 345, 240, 160, "#22C55E", 0.09),
        # Downloads, Safety, Credits, Footer
        _AmbientLight(300, dl_y + 170, 480, 240, "#3B82F6", 0.10),
        _AmbientLight(720, saf_y + 120, 460, 210, "#38BDF8", 0.08),
        _AmbientLight(500, cred_y + 120, 480, 210, "#2563EB", 0.09),
        _AmbientLight(500, end_y + 10, 460, 130, "#60A5FA", 0.09),
    ]

    # Seamless PlayStation 5 curved luminous silk wave ribbons repeating gracefully down the global canvas
    ribbons: list[str] = []
    step = 880
    for idx, ry in enumerate(range(-120, total_h + 240, step)):
        if idx % 3 == 0:
            fill_c, stroke_c = "#38BDF8", "#BAE6FD"
        elif idx % 3 == 1:
            fill_c, stroke_c = "#2563EB", "#93C5FD"
        else:
            fill_c, stroke_c = "#60A5FA", "#E0F2FE"

        # Sweeping translucent PS5 silk wave band (upper & lower curved cubic bezier)
        ribbons.append(
            f'<path d="M -40,{ry + 240} '
            f'C 240,{ry + 60} 520,{ry + 420} 1040,{ry + 160} '
            f'L 1040,{ry + 305} '
            f'C 540,{ry + 545} 250,{ry + 205} -40,{ry + 370} Z" '
            f'fill="{fill_c}" fill-opacity="0.068"/>'
        )
        # Fine luminous PS5 silk edge filament along crest
        ribbons.append(
            f'<path d="M -40,{ry + 242} C 240,{ry + 62} 520,{ry + 422} 1040,{ry + 162}" '
            f'fill="none" stroke="{stroke_c}" stroke-opacity="0.24" stroke-width="1.5"/>'
        )
        # Counter-sweeping subtle secondary ribbon for PS5 layered depth
        ribbons.append(
            f'<path d="M -40,{ry + 590} '
            f'C 320,{ry + 730} 680,{ry + 420} 1040,{ry + 610} '
            f'L 1040,{ry + 705} '
            f'C 660,{ry + 520} 310,{ry + 825} -40,{ry + 685} Z" '
            f'fill="#1D4ED8" fill-opacity="0.056"/>'
        )
        ribbons.append(
            f'<path d="M -40,{ry + 592} C 320,{ry + 732} 680,{ry + 422} 1040,{ry + 612}" '
            f'fill="none" stroke="#60A5FA" stroke-opacity="0.16" stroke-width="1.15"/>'
        )
        # Subtle etched PlayStation console geometric outline motif near outer studio margin (ultra-classy, 3% opacity)
        gx = 928 if idx % 2 == 0 else 56
        gy = ry + 130
        ribbons.append(
            f'<g opacity="0.045" fill="none" stroke="#E0F2FE" stroke-width="1.4">'
            f'<polygon points="{gx},{gy - 12} {gx + 11},{gy + 8} {gx - 11},{gy + 8}"/>'
            f'<circle cx="{gx}" cy="{gy + 34}" r="10"/>'
            f'<path d="M {gx - 9},{gy + 58} L {gx + 9},{gy + 76} M {gx + 9},{gy + 58} L {gx - 9},{gy + 76}"/>'
            f'<rect x="{gx - 9}" y="{gy + 92}" width="18" height="18" rx="2"/>'
            f'</g>'
        )
    return lights, ribbons


def _ps5_bg(
    x0: float,
    y0: float,
    sw: float,
    sh: float,
    total_h: int,
    lights: list[_AmbientLight],
    ribbons: list[str],
    clip_id: str,
    round_top: bool = False,
    round_bot: bool = False,
) -> tuple[str, str]:
    """Return (<defs> content, <g> background layers) stitched seamlessly into slice (x0, y0, sw, sh)."""
    vis_lights = [l for l in lights if l.cy + l.ry >= y0 - 40 and l.cy - l.ry <= y0 + sh + 40]
    used_cols = sorted({(l.color.lstrip("#").lower(), round(l.opacity, 3)) for l in vis_lights})

    rad_defs = []
    for col_hex, op in used_cols:
        gid = f"al_{col_hex}_{int(round(op * 1000))}"
        rad_defs.append(
            f'<radialGradient id="{gid}" cx="50%" cy="50%" r="50%">'
            f'<stop offset="0%" stop-color="#{col_hex}" stop-opacity="{op}"/>'
            f'<stop offset="50%" stop-color="#{col_hex}" stop-opacity="{round(op * 0.34, 4)}"/>'
            f'<stop offset="100%" stop-color="#{col_hex}" stop-opacity="0"/>'
            f"</radialGradient>"
        )

    card_l, card_r = 18, W - 18
    if round_top:
        r = 20
        outer_clip = (
            f'<path d="M {card_l},{r} Q {card_l},0 {card_l + r},0 H {card_r - r} Q {card_r},0 {card_r},{r} '
            f'V {sh} H {card_l} Z"/>'
        )
        border_svg = (
            f'<path d="M {card_l + 0.5},{sh} V {r} Q {card_l + 0.5},1 {card_l + 0.5 + r},1 '
            f'H {card_r - 0.5 - r} Q {card_r - 0.5},1 {card_r - 0.5},{r} V {sh}" '
            f'fill="none" stroke="{BORDER_GLASS}" stroke-opacity="0.20" stroke-width="1"/>'
            f'<line x1="{card_l + 24}" y1="2" x2="{card_r - 24}" y2="2" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="1"/>'
        )
    elif round_bot:
        r = 20
        outer_clip = (
            f'<path d="M {card_l},0 H {card_r} V {sh - r} Q {card_r},{sh} {card_r - r},{sh} '
            f'H {card_l + r} Q {card_l},{sh} {card_l},{sh - r} Z"/>'
        )
        border_svg = (
            f'<path d="M {card_l + 0.5},0 V {sh - 1 - r} Q {card_l + 0.5},{sh - 1} {card_l + 0.5 + r},{sh - 1} '
            f'H {card_r - 0.5 - r} Q {card_r - 0.5},{sh - 1} {card_r - 0.5},{sh - 1 - r} V 0" '
            f'fill="none" stroke="{BORDER_GLASS}" stroke-opacity="0.20" stroke-width="1"/>'
        )
    else:
        outer_clip = (
            f'<rect x="{max(0.0, card_l - x0)}" y="0" '
            f'width="{max(0.0, min(x0 + sw, float(card_r)) - max(x0, float(card_l)))}" height="{sh}"/>'
        )
        lines = []
        if x0 <= card_l < x0 + sw:
            bx = round(card_l + 0.5 - x0, 2)
            lines.append(
                f'<line x1="{bx}" y1="0" x2="{bx}" y2="{sh}" stroke="{BORDER_GLASS}" stroke-opacity="0.18" stroke-width="1"/>'
            )
        if x0 < card_r <= x0 + sw:
            bx = round(card_r - 0.5 - x0, 2)
            lines.append(
                f'<line x1="{bx}" y1="0" x2="{bx}" y2="{sh}" stroke="{BORDER_GLASS}" stroke-opacity="0.18" stroke-width="1"/>'
            )
        border_svg = "".join(lines)

    defs_block = (
        f'<linearGradient id="ps5_h" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1000" y2="0">'
        f'<stop offset="0%" stop-color="{PS5_EDGE}"/>'
        f'<stop offset="18%" stop-color="{PS5_MID}"/>'
        f'<stop offset="50%" stop-color="{PS5_CORE}"/>'
        f'<stop offset="82%" stop-color="{PS5_MID}"/>'
        f'<stop offset="100%" stop-color="{PS5_EDGE}"/>'
        f"</linearGradient>"
        f'<linearGradient id="ps5_vl" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="{card_l}" y2="0">'
        f'<stop offset="0%" stop-color="#010308" stop-opacity="0"/>'
        f'<stop offset="100%" stop-color="#010308" stop-opacity="0.52"/>'
        f"</linearGradient>"
        f'<linearGradient id="ps5_vr" gradientUnits="userSpaceOnUse" x1="1000" y1="0" x2="{card_r}" y2="0">'
        f'<stop offset="0%" stop-color="#010308" stop-opacity="0"/>'
        f'<stop offset="100%" stop-color="#010308" stop-opacity="0.52"/>'
        f"</linearGradient>"
        + "".join(rad_defs)
        + f'<clipPath id="{clip_id}">{outer_clip}</clipPath>'
    )

    ellipses = [
        f'<ellipse cx="{l.cx}" cy="{l.cy}" rx="{l.rx}" ry="{l.ry}" '
        f'fill="url(#al_{l.color.lstrip("#").lower()}_{int(round(l.opacity * 1000))})"/>'
        for l in vis_lights
    ]
    y_sh_top = 20 if round_top else 0
    y_sh_h = max(0, sh - (20 if round_top or round_bot else 0))
    sh_l = (
        f'<g transform="translate({round(-x0, 2)}, 0)">'
        f'<rect x="0" y="{y_sh_top}" width="{card_l}" height="{y_sh_h}" fill="url(#ps5_vl)"/>'
        f"</g>"
        if x0 < card_l
        else ""
    )
    sh_r = (
        f'<g transform="translate({round(-x0, 2)}, 0)">'
        f'<rect x="{card_r}" y="{y_sh_top}" width="{W - card_r}" height="{y_sh_h}" fill="url(#ps5_vr)"/>'
        f"</g>"
        if x0 + sw > card_r
        else ""
    )

    bg_group = (
        f'{sh_l}{sh_r}'
        f'<g clip-path="url(#{clip_id})">'
        f'<g transform="translate({round(-x0, 2)}, {round(-y0, 2)})">'
        f'<rect x="0" y="0" width="1000" height="{total_h}" fill="url(#ps5_h)"/>'
        f'{"".join(ellipses)}{"".join(ribbons)}'
        f"</g></g>{border_svg}"
    )
    return defs_block, bg_group


def _wrap_svg(w: float, h: float, aria: str, defs_extra: str, body: str, style: str = "") -> str:
    w_attr = int(w) if float(w).is_integer() else w
    h_attr = int(h) if float(h).is_integer() else h
    style_tag = f"<style>{style}</style>" if style else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
        f'viewBox="0 0 {w_attr} {h_attr}" width="{w_attr}" height="{h_attr}" '
        f'role="img" aria-label="{_esc(aria)}">'
        f"{style_tag}<defs>{defs_extra}</defs>{body}</svg>\n"
    )


def _section_heading(
    eyebrow: str,
    title: str,
    right_meta: str,
    y: float = 34.0,
    accent: str = PS5_CYAN,
) -> str:
    sid = "".join(ch for ch in eyebrow.lower() if ch.isalnum()) or "sec"
    line_y = y + 42
    sweep_start = MARGIN - 220
    sweep_end = W - MARGIN
    return (
        f"<g><defs>"
        f'<clipPath id="shc_{sid}"><rect x="{MARGIN}" y="{line_y - 0.75}" width="{CONTENT_W}" height="2.2" rx="1.1"/></clipPath>'
        f'<linearGradient id="shg_{sid}" x1="0" y1="0" x2="1" y2="0">'
        f'<stop offset="0%" stop-color="{accent}" stop-opacity="0"/>'
        f'<stop offset="40%" stop-color="{accent}" stop-opacity="0.9"/>'
        f'<stop offset="55%" stop-color="#FFFFFF" stop-opacity="0.95"/>'
        f'<stop offset="72%" stop-color="#3B82F6" stop-opacity="0.85"/>'
        f'<stop offset="100%" stop-color="#3B82F6" stop-opacity="0"/>'
        f"</linearGradient>"
        f"</defs>"
        f'<rect x="{MARGIN}" y="{y - 7.5}" width="6" height="6" rx="2" fill="{accent}">'
        f'<animate attributeName="fill-opacity" values="1;0.35;1" dur="3.0s" repeatCount="indefinite"/>'
        f"</rect>"
        f'<text x="{MARGIN + 14}" y="{y}" class="m" font-size="11" font-weight="600" fill="{TEXT_MUTED}" letter-spacing="2.1">{_esc(eyebrow)}</text>'
        f'<text x="{W - MARGIN}" y="{y}" text-anchor="end" class="m" font-size="11" fill="{TEXT_MUTED}" letter-spacing="1.6">{_esc(right_meta)}</text>'
        f'<text x="{MARGIN}" y="{y + 29}" class="s" font-size="22.5" font-weight="700" fill="{TEXT_PRIMARY}" letter-spacing="-0.35">{_esc(title)}</text>'
        f'<line x1="{MARGIN}" y1="{line_y}" x2="{W - MARGIN}" y2="{line_y}" stroke="{BORDER_GLASS}" stroke-opacity="0.16" stroke-width="1"/>'
        f'<g clip-path="url(#shc_{sid})">'
        f'<rect x="{MARGIN}" y="{line_y - 0.75}" width="84" height="2.2" fill="{accent}" fill-opacity="0.72"/>'
        f'<rect x="{sweep_start}" y="{line_y - 0.75}" width="220" height="2.2" fill="url(#shg_{sid})">'
        f'<animate attributeName="x" values="{sweep_start};{sweep_end};{sweep_end}" keyTimes="0;0.56;1" dur="5.2s" repeatCount="indefinite"/>'
        f"</rect></g></g>"
    )


def _emit_button_row(
    prefix: str,
    y0: float,
    sh: int,
    total_h: int,
    lights: list[_AmbientLight],
    ribbons: list[str],
    buttons: list[tuple[str, str, bool]],
    pad_l: int = MARGIN,
    gap: int = 10,
    btn_widths: list[int] | None = None,
) -> tuple[dict[str, str], list[tuple[str, float]], int]:
    """Slice a horizontal row of clickable PlayStation frosted-glass pills with 0px seams."""
    out: dict[str, str] = {}
    row_meta: list[tuple[str, float]] = []
    half_gap = gap // 2

    if btn_widths is None:
        inner_w = W - pad_l - pad_l - gap * (len(buttons) - 1)
        w_each = inner_w // len(buttons)
        pill_widths = [w_each] * (len(buttons) - 1) + [inner_w - w_each * (len(buttons) - 1)]
    else:
        pill_widths = list(btn_widths)

    def make_slice(
        fname: str,
        x0: float,
        sw: int,
        pad_x: int = 0,
        label: str | None = None,
        aria: str = "",
        primary: bool = False,
        pct_override: float | None = None,
    ) -> None:
        cid = f"c_{fname[:-4]}"
        defs_bg, bg_g = _ps5_bg(x0, y0, sw, sh, total_h, lights, ribbons, cid)
        defs_extra = defs_bg
        style = f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
        inner = bg_g
        if label is not None:
            pw = sw - 2 * pad_x
            bh = sh - 10
            by = 5
            if primary:
                defs_extra += (
                    f'<linearGradient id="p_{cid}" x1="0" y1="0" x2="0" y2="1">'
                    f'<stop offset="0%" stop-color="{PILL_PRI_TOP}"/>'
                    f'<stop offset="52%" stop-color="{PILL_PRI_MID}"/>'
                    f'<stop offset="100%" stop-color="{PILL_PRI_BOT}"/>'
                    f"</linearGradient>"
                    f'<clipPath id="pc_{cid}"><rect x="{pad_x}" y="{by}" width="{pw}" height="{bh}" rx="11"/></clipPath>'
                    f'<linearGradient id="ps_{cid}" x1="0" y1="0" x2="1" y2="0">'
                    f'<stop offset="0%" stop-color="#FFFFFF" stop-opacity="0"/>'
                    f'<stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.22"/>'
                    f'<stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>'
                    f"</linearGradient>"
                )
                fill = f"url(#p_{cid})"
                stroke_op = "0.46"
                text_col = TEXT_PRIMARY
                weight = "700"
                dot_col = PS5_CYAN
            else:
                fill = PILL_FILL
                stroke_op = "0.20"
                text_col = "#E2ECFA"
                weight = "600"
                dot_col = "#7FA4D4"

            fs = "12.5" if len(label) < 28 else "11.5"
            sheen = (
                f'<g clip-path="url(#pc_{cid})">'
                f'<polygon points="0,0 60,0 34,{bh} -26,{bh}" fill="url(#ps_{cid})">'
                f'<animateTransform attributeName="transform" type="translate" '
                f'values="{pad_x - 84} {by};{pad_x + pw + 84} {by};{pad_x + pw + 84} {by}" '
                f'keyTimes="0;0.38;1" dur="4.2s" repeatCount="indefinite"/>'
                f"</polygon></g>"
                if primary
                else ""
            )
            dot_anim = (
                '<animate attributeName="opacity" values="1;0.4;1" dur="2.0s" repeatCount="indefinite"/>'
                if primary
                else ""
            )
            inner += (
                f'<rect x="{pad_x}" y="{by}" width="{pw}" height="{bh}" rx="11" fill="{fill}" fill-opacity="0.93" '
                f'stroke="{BORDER_GLASS}" stroke-opacity="{stroke_op}" stroke-width="1"/>'
                f"{sheen}"
                f'<line x1="{pad_x + 14}" y1="{by + 1}" x2="{pad_x + pw - 14}" y2="{by + 1}" stroke="#FFFFFF" stroke-opacity="{"0.24" if primary else "0.09"}" stroke-width="1"/>'
                f'<circle cx="{pad_x + 16}" cy="{sh / 2}" r="2.8" fill="{dot_col}">{dot_anim}</circle>'
                f'<text x="{pad_x + 28}" y="{sh / 2 + 4.3}" class="s" font-size="{fs}" font-weight="{weight}" fill="{text_col}">{_esc(label)}</text>'
                f'<text x="{pad_x + pw - 14}" y="{sh / 2 + 4}" text-anchor="end" class="s" font-size="12" fill="{PS5_CYAN if primary else TEXT_MUTED}">&#8594;</text>'
            )
        out[fname] = _wrap_svg(sw, sh, aria, defs_extra, inner, style)
        pct = pct_override if pct_override is not None else round(sw / 10.0, 4)
        row_meta.append((fname, pct))

    cx = 0
    lead = max(0, pad_l - half_gap)
    if lead > 0:
        make_slice(f"{prefix}_0.svg", 0, lead, aria="")
        cx = lead

    for idx, (label, aria, primary) in enumerate(buttons, start=1):
        sw = pill_widths[idx - 1] + 2 * half_gap
        make_slice(f"{prefix}_{idx}.svg", cx, sw, pad_x=half_gap, label=label, aria=aria, primary=primary)
        cx += sw

    rem = W - cx
    if rem > 0:
        make_slice(f"{prefix}_f.svg", cx, rem, aria="", pct_override=round(rem / 10.0 - 0.03, 4))
    else:
        last_name, last_pct = row_meta[-1]
        row_meta[-1] = (last_name, round(last_pct - 0.03, 4))

    return out, row_meta, sh


def _render_hero(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str], tag: str) -> tuple[str, int]:
    h = 414
    ver = _display_version(tag)

    # Dual flagship floating controllers: EasySMX X20 Pro (front-left) + GameSir Cyclone 2 (back-right)
    x20_raw = _load_webp_uri(CTRL_DIR / "x20_pro/front-full.webp", 420)
    gs_raw = _load_webp_uri(CTRL_DIR / "gamesir_cyclone_2/front-full.webp", 420)
    x20_uri, xw, xh = _fit_box(x20_raw, 285, 206)
    gs_uri, gw, gh = _fit_box(gs_raw, 278, 204)

    x_cx, x_cy = 656.0, 234.0
    g_cx, g_cy = 816.0, 178.0

    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_hero", round_top=True)
    defs_extra = (
        defs_bg
        + f'<clipPath id="h_bar_c"><rect x="{MARGIN}" y="148" width="212" height="3.2" rx="1.6"/></clipPath>'
        + '<linearGradient id="h_bar" x1="0" y1="0" x2="1" y2="0">'
        + '<stop offset="0%" stop-color="#38BDF8"/>'
        + '<stop offset="30%" stop-color="#FFFFFF"/>'
        + '<stop offset="55%" stop-color="#3B82F6"/>'
        + '<stop offset="80%" stop-color="#F59E0B"/>'
        + '<stop offset="100%" stop-color="#38BDF8"/>'
        + "</linearGradient>"
        + '<linearGradient id="h_title_sweep" gradientUnits="userSpaceOnUse" x1="-220" y1="0" x2="-20" y2="0">'
        + '<stop offset="0%" stop-color="#F8FAFC"/>'
        + '<stop offset="36%" stop-color="#F8FAFC"/>'
        + '<stop offset="49%" stop-color="#7DD3FC"/>'
        + '<stop offset="54%" stop-color="#FFFFFF"/>'
        + '<stop offset="63%" stop-color="#93C5FD"/>'
        + '<stop offset="74%" stop-color="#F8FAFC"/>'
        + '<stop offset="100%" stop-color="#F8FAFC"/>'
        + '<animate attributeName="x1" values="-220;440;440" keyTimes="0;0.52;1" dur="5.0s" repeatCount="indefinite"/>'
        + '<animate attributeName="x2" values="-20;640;640" keyTimes="0;0.52;1" dur="5.0s" repeatCount="indefinite"/>'
        + "</linearGradient>"
        + '<radialGradient id="h_aura_ps5" cx="50%" cy="50%" r="50%">'
        + '<stop offset="0%" stop-color="#38BDF8" stop-opacity="0.28">'
        + '<animate attributeName="stop-color" values="#38BDF8;#3B82F6;#F59E0B;#EF4444;#38BDF8" dur="10s" repeatCount="indefinite"/>'
        + "</stop>"
        + '<stop offset="58%" stop-color="#1D4ED8" stop-opacity="0.12"/>'
        + '<stop offset="100%" stop-color="#081226" stop-opacity="0"/>'
        + "</radialGradient>"
        + '<radialGradient id="h_floor" cx="50%" cy="50%" r="50%">'
        + '<stop offset="0%" stop-color="#010308" stop-opacity="0.88"/>'
        + '<stop offset="70%" stop-color="#02050D" stop-opacity="0.45"/>'
        + '<stop offset="100%" stop-color="#02050D" stop-opacity="0"/>'
        + "</radialGradient>"
    )
    style = (
        f".s{{font-family:{FONT_SANS}}}"
        f".m{{font-family:{FONT_MONO}}}"
        "@keyframes fl1{to{transform:translateY(-8px)}}"
        "@keyframes fl2{to{transform:translateY(-6px)}}"
        ".fctrl1{animation:fl1 4.8s ease-in-out infinite alternate}"
        ".fctrl2{animation:fl2 5.6s ease-in-out -1.8s infinite alternate}"
        "@keyframes hsh{to{opacity:0.54;transform:scaleX(0.93)}}"
        ".hfloor{transform-box:fill-box;transform-origin:center;animation:hsh 4.8s ease-in-out infinite alternate}"
        "@keyframes pr{0%,16%{opacity:1}20%,96%{opacity:0}100%{opacity:1}}"
        ".p0{animation:pr 15s ease-in-out -0.4s infinite}"
        ".p1{animation:pr 15s ease-in-out 2.6s infinite;opacity:0}"
        ".p2{animation:pr 15s ease-in-out 5.6s infinite;opacity:0}"
        ".p3{animation:pr 15s ease-in-out 8.6s infinite;opacity:0}"
        ".p4{animation:pr 15s ease-in-out 11.6s infinite;opacity:0}"
        "@keyframes cur{0%,49%{opacity:1}50%,100%{opacity:0}}"
        ".cur{animation:cur 1.05s steps(1) infinite}"
        "@media (prefers-reduced-motion:reduce){*{animation:none!important}}"
    )
    body = (
        f"{bg_g}"
        # Hero PlayStation luminous sweeping light wave accent
        f'<path d="M 18,325 C 260,210 560,365 982,120" fill="none" stroke="#38BDF8" stroke-opacity="0.22" stroke-width="1.6"/>'
        f'<path d="M 18,334 C 275,222 570,378 982,135" fill="none" stroke="#FFFFFF" stroke-opacity="0.09" stroke-width="0.9"/>'
        # Live status beacon
        f'<circle cx="{MARGIN + 4}" cy="54" r="3.4" fill="{PS5_CYAN}">'
        f'<animate attributeName="opacity" values="1;0.32;1" dur="2.0s" repeatCount="indefinite"/>'
        f"</circle>"
        f'<text x="{MARGIN + 16}" y="58" class="m" font-size="11.2" font-weight="600" fill="{TEXT_SECONDARY}" letter-spacing="2.0">OPEN-SOURCE CONSOLE STUDIO · {_esc(ver)} · UP TO 8000 HZ</text>'
        # Title with shimmer sweep
        f'<text x="{MARGIN}" y="130" class="s" font-size="64" font-weight="800" fill="url(#h_title_sweep)" letter-spacing="-1.5">VOLTGEIST</text>'
        # PlayStation animated light bar
        f'<g clip-path="url(#h_bar_c)"><rect x="{MARGIN}" y="148" width="424" height="3.2" fill="url(#h_bar)">'
        f'<animateTransform attributeName="transform" type="translate" from="0 0" to="-212 0" dur="3.8s" repeatCount="indefinite"/>'
        f"</rect></g>"
        f'<text x="{MARGIN}" y="185" class="s" font-size="19.5" font-weight="500" fill="#E6EFFC">Native controller studio for EasySMX, GameSir &amp; Xbox.</text>'
        # Cycling console capability ticker box
        f'<rect x="{MARGIN}" y="208" width="446" height="40" rx="10" fill="{CARD_FILL}" fill-opacity="0.90" stroke="{BORDER_GLASS}" stroke-opacity="0.20" stroke-width="1"/>'
        f'<line x1="{MARGIN + 12}" y1="209" x2="{MARGIN + 434}" y2="209" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="1"/>'
        f'<text x="{MARGIN + 14}" y="232.5" class="m" font-size="12.5" font-weight="700" fill="{PS5_CYAN}">&gt;</text>'
        f'<text x="{MARGIN + 30}" y="232.5" class="m" font-size="12" fill="{TEXT_PRIMARY}"><tspan class="p0">EasySMX BLE/USB + GameSir 0x3537 HID up to 8000 Hz</tspan></text>'
        f'<text x="{MARGIN + 30}" y="232.5" class="m" font-size="12" fill="{TEXT_PRIMARY}"><tspan class="p1">Precision Response Curves, 12-bit Sticks &amp; 4 Banks</tspan></text>'
        f'<text x="{MARGIN + 30}" y="232.5" class="m" font-size="12" fill="{TEXT_PRIMARY}"><tspan class="p2">4-Motor Neural Audio Haptics, RGB &amp; 160x80 LCD</tspan></text>'
        f'<text x="{MARGIN + 30}" y="232.5" class="m" font-size="12" fill="{TEXT_PRIMARY}"><tspan class="p3">Smart Diagnosis, Disconnect Watchdog &amp; Pad Scan</tspan></text>'
        f'<text x="{MARGIN + 30}" y="232.5" class="m" font-size="12" fill="{TEXT_PRIMARY}"><tspan class="p4">Universal iGPU Fast Mode · Full Linux · 6 Languages</tspan></text>'
        f'<rect x="{MARGIN + 424}" y="220" width="8" height="16" rx="1.5" fill="{PS5_CYAN}" class="cur"/>'
        # Platform + stack metadata
        f'<text x="{MARGIN}" y="286" class="m" font-size="12" font-weight="700" fill="#E6F0FF" letter-spacing="0.9">RUST + TAURI V2 · WINDOWS 10/11 &amp; LINUX</text>'
        f'<text x="{MARGIN}" y="310" class="s" font-size="13" fill="{TEXT_SECONDARY}">Lean 12 MB LZMA Setup · Bluetooth-Safe PC Mode (No HidHide) · GPL-3.0</text>'
        # Brand indicator pills row
        f'<rect x="{MARGIN}" y="330" width="128" height="26" rx="13" fill="#F59E0B" fill-opacity="0.13" stroke="#F59E0B" stroke-opacity="0.40" stroke-width="1"/>'
        f'<circle cx="{MARGIN + 15}" cy="343" r="3" fill="{EASY_GOLD}"/>'
        f'<text x="{MARGIN + 25}" y="347" class="m" font-size="10.5" font-weight="600" fill="#FDE68A">EasySMX (7)</text>'
        f'<rect x="{MARGIN + 136}" y="330" width="128" height="26" rx="13" fill="#EF4444" fill-opacity="0.14" stroke="#EF4444" stroke-opacity="0.42" stroke-width="1"/>'
        f'<circle cx="{MARGIN + 151}" cy="343" r="3" fill="{GS_CRIMSON}"/>'
        f'<text x="{MARGIN + 161}" y="347" class="m" font-size="10.5" font-weight="600" fill="#FECACA">GameSir (5)</text>'
        f'<rect x="{MARGIN + 272}" y="330" width="152" height="26" rx="13" fill="#22C55E" fill-opacity="0.13" stroke="#22C55E" stroke-opacity="0.40" stroke-width="1"/>'
        f'<circle cx="{MARGIN + 287}" cy="343" r="3" fill="{XBOX_GREEN}"/>'
        f'<text x="{MARGIN + 297}" y="347" class="m" font-size="10.5" font-weight="600" fill="#BBF7D0">Xbox &amp; Generic</text>'
        # Right-side PlayStation studio floating showcase stage
        f'<ellipse cx="742" cy="208" rx="232" ry="158" fill="url(#h_aura_ps5)"/>'
        f'<circle cx="742" cy="206" r="102" fill="none" stroke="{PS5_CYAN}" stroke-width="1.3" stroke-opacity="0">'
        f'<animate attributeName="r" values="92;214" dur="4.6s" begin="0s" repeatCount="indefinite"/>'
        f'<animate attributeName="stroke-opacity" values="0.30;0" dur="4.6s" begin="0s" repeatCount="indefinite"/>'
        f"</circle>"
        f'<circle cx="742" cy="206" r="102" fill="none" stroke="#93C5FD" stroke-width="1.1" stroke-opacity="0">'
        f'<animate attributeName="r" values="92;214" dur="4.6s" begin="2.3s" repeatCount="indefinite"/>'
        f'<animate attributeName="stroke-opacity" values="0.24;0" dur="4.6s" begin="2.3s" repeatCount="indefinite"/>'
        f"</circle>"
        f'<ellipse cx="738" cy="368" rx="196" ry="19" fill="url(#h_floor)" class="hfloor"/>'
        # Back-right: GameSir Cyclone 2 levitating
        f'<g class="fctrl2"><g transform="rotate(6 {g_cx} {g_cy})">'
        f'<image x="{round(g_cx - gw / 2, 1)}" y="{round(g_cy - gh / 2, 1)}" width="{gw}" height="{gh}" preserveAspectRatio="xMidYMid meet" href="{gs_uri}" xlink:href="{gs_uri}"/>'
        f"</g></g>"
        # Front-left: EasySMX X20 Pro levitating
        f'<g class="fctrl1"><g transform="rotate(-5.5 {x_cx} {x_cy})">'
        f'<image x="{round(x_cx - xw / 2, 1)}" y="{round(x_cy - xh / 2, 1)}" width="{xw}" height="{xh}" preserveAspectRatio="xMidYMid meet" href="{x20_uri}" xlink:href="{x20_uri}"/>'
        f"</g></g>"
    )
    return _wrap_svg(W, h, f"Voltgeist {ver}: PlayStation-style controller studio for EasySMX, GameSir, and Xbox", defs_extra, body, style), h


def _render_thanks(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str]) -> tuple[str, int]:
    h = 278
    wht_raw = _load_webp_uri(CTRL_DIR / "x20_pro/finishes/white/front-full.webp", 240)
    blk_raw = _load_webp_uri(CTRL_DIR / "x20_pro/front-full.webp", 240)
    w_uri, ww, wh = _fit_box(wht_raw, 176, 116)
    b_uri, bw, bh = _fit_box(blk_raw, 176, 118)

    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_thanks")
    defs_extra = (
        defs_bg
        + '<clipPath id="tk_card"><rect x="44" y="10" width="912" height="258" rx="16"/></clipPath>'
        + '<radialGradient id="tk_g1"><stop offset="0" stop-color="#F59E0B" stop-opacity="0.30"/><stop offset="1" stop-color="#F59E0B" stop-opacity="0"/></radialGradient>'
        + '<radialGradient id="tk_g2"><stop offset="0" stop-color="#38BDF8" stop-opacity="0.26"/><stop offset="1" stop-color="#38BDF8" stop-opacity="0"/></radialGradient>'
        + '<radialGradient id="tk_g3"><stop offset="0" stop-color="#FBBF24" stop-opacity="0.28"/><stop offset="1" stop-color="#FBBF24" stop-opacity="0"/></radialGradient>'
        + '<linearGradient id="tk_led" x1="0" y1="0" x2="1" y2="0">'
        + '<stop offset="0%" stop-color="#F59E0B"/>'
        + '<stop offset="35%" stop-color="#FDE68A"/>'
        + '<stop offset="70%" stop-color="#38BDF8"/>'
        + '<stop offset="100%" stop-color="#F59E0B"/>'
        + "</linearGradient>"
        + '<clipPath id="tk_lct"><rect x="386" y="184" width="228" height="4" rx="2"/></clipPath>'
    )
    style = (
        f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
        "@keyframes tk_led{to{transform:translateX(-228px)}}"
        ".tkled{animation:tk_led 4.4s linear infinite}"
        "@keyframes tk_d1{to{transform:translate(34px,12px)}}"
        "@keyframes tk_d2{to{transform:translate(-34px,-12px)}}"
        ".d1{animation:tk_d1 14s ease-in-out infinite alternate}"
        ".d2{animation:tk_d2 17s ease-in-out infinite alternate}"
        "@keyframes tk_f{to{transform:translateY(-6px)}}"
        ".f1{animation:tk_f 5s ease-in-out infinite alternate}"
        ".f2{animation:tk_f 5s ease-in-out -2.5s infinite alternate}"
        "@keyframes tk_hb{0%,100%{transform:scale(1)}18%{transform:scale(1.18)}36%{transform:scale(1)}54%{transform:scale(1.1)}}"
        ".hb{transform-box:fill-box;transform-origin:center;animation:tk_hb 1.8s ease-in-out infinite}"
        "@media (prefers-reduced-motion:reduce){*{animation:none!important}}"
    )
    body = (
        f"{bg_g}"
        f'<rect x="44" y="10" width="912" height="258" rx="16" fill="#081020" fill-opacity="0.72"/>'
        f'<g clip-path="url(#tk_card)">'
        f'  <g class="d1"><ellipse cx="155" cy="140" rx="230" ry="140" fill="url(#tk_g1)"/></g>'
        f'  <ellipse cx="500" cy="96" rx="310" ry="125" fill="url(#tk_g2)"/>'
        f'  <g class="d2"><ellipse cx="845" cy="145" rx="230" ry="140" fill="url(#tk_g3)"/></g>'
        f'  <path d="M 44,210 C 310,120 690,260 956,140" fill="none" stroke="#FDE68A" stroke-opacity="0.16" stroke-width="1.3"/>'
        f"</g>"
        f'<ellipse cx="148" cy="206" rx="68" ry="8" fill="#010308" fill-opacity="0.72"/>'
        f'<g class="f1"><g transform="rotate(-4 148 142)">'
        f'<image x="{round(148 - ww / 2, 1)}" y="{round(142 - wh / 2, 1)}" width="{ww}" height="{wh}" preserveAspectRatio="xMidYMid meet" href="{w_uri}" xlink:href="{w_uri}"/>'
        f"</g></g>"
        f'<ellipse cx="852" cy="206" rx="68" ry="8" fill="#010308" fill-opacity="0.72"/>'
        f'<g class="f2"><g transform="rotate(4 852 142)">'
        f'<image x="{round(852 - bw / 2, 1)}" y="{round(142 - bh / 2, 1)}" width="{bw}" height="{bh}" preserveAspectRatio="xMidYMid meet" href="{b_uri}" xlink:href="{b_uri}"/>'
        f"</g></g>"
        f'<g transform="translate(500 42) scale(1.18)"><path class="hb" d="M0 9 C-17 -4 -15 -19 -7 -19 C-3 -19 0 -15 0 -12 C0 -15 3 -19 7 -19 C15 -19 17 -4 0 9Z" fill="{HEART_ROSE}"/></g>'
        f'<text x="500" y="72" text-anchor="middle" class="m" font-size="11" font-weight="600" letter-spacing="3.2" fill="#FCD34D">WITH THANKS</text>'
        f'<text x="500" y="117" text-anchor="middle" class="s" font-size="38" font-weight="800" letter-spacing="-0.9" fill="{TEXT_PRIMARY}">Thank you, EasySMX Kiin</text>'
        f'<text x="500" y="163" text-anchor="middle" class="s" font-size="38" font-weight="800" letter-spacing="-0.9" fill="{TEXT_PRIMARY}">&amp; Team EasySMX</text>'
        f'<g clip-path="url(#tk_lct)"><rect class="tkled" x="386" y="184" width="456" height="4" fill="url(#tk_led)"/></g>'
        f'<text x="500" y="226" text-anchor="middle" class="s" font-size="15.5" font-weight="500" fill="{TEXT_SECONDARY}">for supplying an EasySMX X20 Pro to build and test Voltgeist.</text>'
        f'<rect x="44" y="10" width="912" height="258" rx="16" fill="none" stroke="{BORDER_GLASS}" stroke-opacity="0.24" stroke-width="1"/>'
        f'<line x1="68" y1="11" x2="932" y2="11" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="1"/>'
    )
    return _wrap_svg(W, h, "Thank you, EasySMX Kiin and Team EasySMX", defs_extra, body, style), h


def _render_demo(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str], tag: str) -> tuple[str, int]:
    h = 614
    ver = _display_version(tag)
    slides = [
        ("brand-selector.webp", "3-Brand Console Showroom", "EasySMX Gold, GameSir Crimson & Xbox Emerald hardware decks"),
        ("hardware-showcase.webp", "GameSir 0x3537 Showcase", "Floating pad, glossy platform medallions & Rear Paddle view"),
        ("studio-workbench.webp", "Onboard Banks & Eco Saver", "4 instant banks, GAMESIR:... share codes & Eco breakdown"),
        ("precision-curves.webp", "Precision Curves & 8000 Hz", "12-bit stick resolution, Raw Mode & custom curve builder"),
        ("haptics-rgb.webp", "4-Motor Neural Haptics", "Offline audio-to-haptics reactor, 4-band crossover & Smart Blend"),
        ("community-workshop.webp", "Live Community Workshop", "Compatible with My Pad filter, presets, GIF art & Public Chat"),
    ]
    n = len(slides)
    step_s = 3.2
    dur = round(n * step_s, 2)
    p_hold = 100.0 / n
    p_fade = 2.4

    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_demo")
    defs_extra = (
        defs_bg
        + '<clipPath id="dm_clip"><rect x="48" y="44" width="904" height="508" rx="9"/></clipPath>'
        + '<linearGradient id="dm_prog" x1="0" y1="0" x2="1" y2="0">'
        + '<stop offset="0%" stop-color="#2563EB"/>'
        + '<stop offset="70%" stop-color="#38BDF8"/>'
        + '<stop offset="100%" stop-color="#FFFFFF"/>'
        + "</linearGradient>"
    )
    style = (
        f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
        f"@keyframes dm_vis{{0%{{opacity:0}}{p_fade:.2f}%{{opacity:1}}{p_hold:.2f}%{{opacity:1}}{p_hold + p_fade:.2f}%{{opacity:0}}100%{{opacity:0}}}}"
        "@keyframes dm_bar{from{width:0}to{width:904px}}"
        f".dmbar{{animation:dm_bar {dur}s linear infinite}}"
        "@media (prefers-reduced-motion:reduce){*{animation:none!important}}"
    )

    frames = []
    captions = []
    for idx, (fname, title, sub) in enumerate(slides):
        shot_uri, _, _ = _load_webp_uri(SHOTS_DIR / fname, 820, crop_alpha=False, quality=74)
        delay = round(idx * step_s - 0.7, 2)
        anim = f"animation:dm_vis {dur}s linear {delay}s infinite;"
        init_op = "1" if idx == 0 else "0"
        frames.append(
            f'<g style="opacity:{init_op};{anim}">'
            f'<image x="48" y="44" width="904" height="508" preserveAspectRatio="xMidYMid slice" href="{shot_uri}" xlink:href="{shot_uri}"/>'
            f"</g>"
        )
        captions.append(
            f'<g style="opacity:{init_op};{anim}">'
            f'<text x="58" y="579" class="s" font-size="14" font-weight="700" fill="{TEXT_PRIMARY}">{_esc(title)}</text>'
            f'<text x="298" y="579" class="s" font-size="12.5" fill="{TEXT_SECONDARY}">{_esc(sub)}</text>'
            f'<text x="942" y="579" text-anchor="end" class="m" font-size="11" font-weight="600" fill="{PS5_CYAN}">FRAME {idx + 1:02d} / {n:02d}</text>'
            f"</g>"
        )

    body = (
        f"{bg_g}"
        f'<rect x="42" y="10" width="916" height="592" rx="15" fill="#070E1E" fill-opacity="0.90" stroke="{BORDER_GLASS}" stroke-opacity="0.22" stroke-width="1"/>'
        f'<line x1="62" y1="11" x2="938" y2="11" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="1"/>'
        f'<circle cx="58" cy="27" r="3.2" fill="{PS5_CYAN}"><animate attributeName="opacity" values="1;0.35;1" dur="2.2s" repeatCount="indefinite"/></circle>'
        f'<text x="69" y="31" class="m" font-size="11" font-weight="600" fill="{TEXT_SECONDARY}" letter-spacing="1.7">CONSOLE STUDIO MONITOR // Voltgeist {_esc(ver)}</text>'
        f'<text x="942" y="31" text-anchor="end" class="m" font-size="11" fill="{TEXT_MUTED}">LIVE ANIMATED TOUR</text>'
        f'<g clip-path="url(#dm_clip)">{"".join(frames)}</g>'
        f'<rect x="48" y="44" width="904" height="508" rx="9" fill="none" stroke="{BORDER_GLASS}" stroke-opacity="0.22" stroke-width="1"/>'
        f'{"".join(captions)}'
        f'<rect x="48" y="590" width="904" height="3" rx="1.5" fill="#172542"/>'
        f'<rect x="48" y="590" width="0" height="3" rx="1.5" fill="url(#dm_prog)" class="dmbar"/>'
    )
    return _wrap_svg(W, h, f"Animated Console Studio Tour of Voltgeist {ver}", defs_extra, body, style), h


def _render_overview(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str]) -> tuple[str, int]:
    h = 426
    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_overview")
    style = f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"

    cards_data = [
        ("01 // RUST + TAURI V2", "Lean Native Core", "12 MB LZMA installer &", "Task Manager Apps visible", PS5_CYAN),
        ("02 // LINUX PARITY", "First-Class Linux", "hidraw, evdev, uinput,", "PipeWire & install.sh", XBOX_GREEN),
        ("03 // IGPU FAST MODE", "Zero-Lag Any PC", "Auto-detects Intel UHD", "& AMD Vega laptops", "#60A5FA"),
        ("04 // PC MODE SAFE", "Zero HidHide Risk", "Optional SHA-256 ViGEm,", "auto-disconnects cleanly", "#38BDF8"),
        ("05 // PRECISION MATH", "Curves & Profiles", "10-pt curves, anti-DZ &", "per-game profile launch", GS_CRIMSON),
        ("06 // ECO SAVER", "Real Battery Extender", "EasySMX BLE lock +", "GameSir 250 Hz 5m sleep", EASY_GOLD),
        ("07 // DIAGNOSTICS", "Smart Diagnosis", "Disconnect Watchdog,", "USB audit & Pad Scan", "#A78BFA"),
        ("08 // GLOBAL + LOCAL", "6 Languages + Agent", "EN FR DE ES JA AR +", "100% offline Voltgeist", "#2DD4BF"),
    ]
    cw, ch, gx, gy = 218.5, 102, 10, 12
    cards = []
    for idx, (kicker, head, sub1, sub2, acc) in enumerate(cards_data):
        col = idx % 4
        row = idx // 4
        cx = round(MARGIN + col * (cw + gx), 1)
        cy = 200 + row * (ch + gy)
        cards.append(
            f'<rect x="{cx}" y="{cy}" width="{cw}" height="{ch}" rx="11" fill="{CARD_FILL}" fill-opacity="0.92" stroke="{BORDER_GLASS}" stroke-opacity="0.18" stroke-width="1"/>'
            f'<rect x="{cx + 12}" y="{cy}" width="44" height="2.4" rx="1.2" fill="{acc}"/>'
            f'<text x="{cx + 14}" y="{cy + 23}" class="m" font-size="9.6" font-weight="600" fill="{acc}" letter-spacing="1.0">{_esc(kicker)}</text>'
            f'<text x="{cx + 14}" y="{cy + 47}" class="s" font-size="14.5" font-weight="700" fill="{TEXT_PRIMARY}">{_esc(head)}</text>'
            f'<text x="{cx + 14}" y="{cy + 69}" class="s" font-size="11.5" fill="{TEXT_SECONDARY}">{_esc(sub1)}</text>'
            f'<text x="{cx + 14}" y="{cy + 86}" class="s" font-size="11.5" fill="{TEXT_SECONDARY}">{_esc(sub2)}</text>'
        )

    body = (
        f"{bg_g}"
        f'<rect x="{MARGIN}" y="12" width="{CONTENT_W}" height="64" rx="12" fill="{CARD_FILL}" fill-opacity="0.92" stroke="{BORDER_GLASS}" stroke-opacity="0.18" stroke-width="1"/>'
        f'<rect x="{MARGIN}" y="22" width="3.5" height="44" rx="1.75" fill="{PS5_CYAN}"/>'
        f'<text x="{MARGIN + 18}" y="38" class="s" font-size="13" fill="{TEXT_SECONDARY}"><tspan font-weight="700" fill="{TEXT_PRIMARY}">Independent open-source project.</tspan> Voltgeist is not affiliated with, endorsed by, or supported by EasySMX, GameSir,</text>'
        f'<text x="{MARGIN + 18}" y="58" class="s" font-size="13" fill="{TEXT_SECONDARY}">or Microsoft. Runs as a standard user with zero telemetry and never flashes controller firmware.</text>'
        f"{_section_heading('STUDIO // 01', 'EVERYTHING BUILT INTO Voltgeist V0.028', 'WINDOWS · LINUX · OFFLINE-FIRST', y=104)}"
        f'<text x="{MARGIN}" y="168" class="s" font-size="13.8" fill="{TEXT_SECONDARY}">Rewritten from the ground up in Rust and Tauri v2 with a PlayStation-grade console interface. Configure onboard banks,</text>'
        f'<text x="{MARGIN}" y="189" class="s" font-size="13.8" fill="{TEXT_SECONDARY}">sculpt precision stick curves, run 4-motor neural haptics, diagnose disconnects, and tune pads smoothly on any GPU.</text>'
        f'{"".join(cards)}'
    )
    return _wrap_svg(W, h, "Overview of all Voltgeist V0.028 features and architecture", defs_bg, body, style), h


def _render_spotlight(
    y0: float,
    total_h: int,
    lights: list[_AmbientLight],
    ribbons: list[str],
    clip_id: str,
    eyebrow: str,
    title: str,
    badge: str,
    line1: str,
    line2: str,
    shot_file: str,
    accent: str,
    aria: str,
) -> tuple[str, int]:
    h = 642
    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, clip_id)
    shot_uri, _, _ = _load_webp_uri(SHOTS_DIR / shot_file, 904, crop_alpha=False, quality=84)
    sc_id = f"{clip_id}_s"
    defs_extra = defs_bg + f'<clipPath id="{sc_id}"><rect x="{MARGIN}" y="116" width="904" height="508" rx="11"/></clipPath>'
    style = f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
    body = (
        f"{bg_g}"
        f'<rect x="{MARGIN}" y="19" width="6" height="6" rx="2" fill="{accent}"/>'
        f'<text x="{MARGIN + 13}" y="26" class="m" font-size="11" font-weight="600" fill="{accent}" letter-spacing="1.8">{_esc(eyebrow)}</text>'
        f'<text x="{W - MARGIN}" y="26" text-anchor="end" class="m" font-size="11" fill="{TEXT_MUTED}">{_esc(badge)} · CLICK FOR FULL 1280x720</text>'
        f'<text x="{MARGIN}" y="54" class="s" font-size="21.5" font-weight="700" fill="{TEXT_PRIMARY}">{_esc(title)}</text>'
        f'<text x="{MARGIN}" y="78" class="s" font-size="13.5" fill="{TEXT_SECONDARY}">{_esc(line1)}</text>'
        f'<text x="{MARGIN}" y="98" class="s" font-size="13.5" fill="{TEXT_SECONDARY}">{_esc(line2)}</text>'
        f'<g clip-path="url(#{sc_id})">'
        f'<image x="{MARGIN}" y="116" width="904" height="508" preserveAspectRatio="xMidYMid slice" href="{shot_uri}" xlink:href="{shot_uri}"/>'
        f"</g>"
        f'<rect x="{MARGIN}" y="116" width="904" height="508" rx="11" fill="none" stroke="{BORDER_GLASS}" stroke-opacity="0.26" stroke-width="1.1"/>'
    )
    return _wrap_svg(W, h, aria, defs_extra, body, style), h


def _render_shots_head(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str]) -> tuple[str, int]:
    h = 44
    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_shead")
    style = f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
    body = (
        f"{bg_g}"
        f'<text x="{MARGIN}" y="29" class="m" font-size="11" font-weight="600" fill="{PS5_CYAN}" letter-spacing="1.8">OPEN FULL-RESOLUTION 1280x720 STUDIO SCREENS</text>'
        f'<text x="{W - MARGIN}" y="29" text-anchor="end" class="m" font-size="11" fill="{TEXT_MUTED}">ALL 8 VERIFIED V0.028 VIEWS</text>'
    )
    return _wrap_svg(W, h, "More studio screenshots", defs_bg, body, style), h


def _render_models(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str]) -> tuple[str, int]:
    h = 776
    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_models")
    total_pads = len(EASYSMX_LINEUP) + len(GAMESIR_XBOX_LINEUP)
    mfl_rules = "".join(
        f".mf{i}{{animation:mfl 4.6s ease-in-out -{round(i * 0.38, 2)}s infinite}}"
        for i in range(total_pads)
    )
    style = (
        f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
        "@keyframes mfl{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}"
        + mfl_rules
        + "@media (prefers-reduced-motion:reduce){*{animation:none!important}}"
    )

    pedestals: list[str] = []

    # Row 1: 7 EasySMX models (Warm Golden accent)
    cw1, ch1, gap1 = 119.5, 140, 11.2
    sx1 = 48.0
    pedestals.append(
        f'<text x="{MARGIN}" y="96" class="m" font-size="10.5" font-weight="700" fill="{EASY_GOLD}" letter-spacing="1.8">EASYSMX LINEUP · 7 CONTROLLERS (KEYLINKER BLE · KRLY · WINUSB · PC MODE)</text>'
    )
    for i, (label, path, badge, dot_col, native) in enumerate(EASYSMX_LINEUP):
        px = round(sx1 + i * (cw1 + gap1), 1)
        py = 106.0
        cx = round(px + cw1 / 2, 1)
        raw = _load_webp_uri(path, 200)
        uri, iw, ih = _fit_box(raw, 100, 66)
        border_c = EASY_GOLD if native else BORDER_GLASS
        op = "0.34" if native else "0.14"
        pedestals.append(
            f'<rect x="{px}" y="{py}" width="{cw1}" height="{ch1}" rx="11" fill="{CARD_ELEV if native else CARD_FILL}" fill-opacity="0.90" stroke="{border_c}" stroke-opacity="{op}" stroke-width="1"/>'
            f'<ellipse cx="{cx}" cy="{py + 82}" rx="37" ry="5" fill="#010308" fill-opacity="0.72"/>'
            f'<g class="mf{i}"><image x="{round(cx - iw / 2, 1)}" y="{round(py + 46 - ih / 2, 1)}" width="{iw}" height="{ih}" preserveAspectRatio="xMidYMid meet" href="{uri}" xlink:href="{uri}"/></g>'
            f'<text x="{cx}" y="{py + 107}" text-anchor="middle" class="s" font-size="12.5" font-weight="700" fill="{TEXT_PRIMARY}">{_esc(label)}</text>'
            f'<text x="{cx}" y="{py + 126}" text-anchor="middle" class="m" font-size="9.5" font-weight="600" fill="{dot_col}">{_esc(badge)}</text>'
        )

    # Row 2: 5 GameSir models (Crimson accent) + Xbox / Generic (Emerald accent)
    cw2, ch2, gap2 = 141.5, 146, 11.0
    sx2 = 48.0
    pedestals.append(
        f'<text x="{MARGIN}" y="272" class="m" font-size="10.5" font-weight="700" fill="{GS_CRIMSON}" letter-spacing="1.8">GAMESIR NATIVE VID 0x3537 (5 MODELS UP TO 8000 HZ) + XBOX &amp; GENERIC</text>'
    )
    for j, (label, path, badge, dot_col, _native) in enumerate(GAMESIR_XBOX_LINEUP):
        idx = len(EASYSMX_LINEUP) + j
        px = round(sx2 + j * (cw2 + gap2), 1)
        py = 282.0
        cx = round(px + cw2 / 2, 1)
        if path is not None:
            raw = _load_webp_uri(path, 220)
            uri, iw, ih = _fit_box(raw, 108, 70)
            artwork = (
                f'<image x="{round(cx - iw / 2, 1)}" y="{round(py + 48 - ih / 2, 1)}" '
                f'width="{iw}" height="{ih}" preserveAspectRatio="xMidYMid meet" href="{uri}" xlink:href="{uri}"/>'
            )
        else:
            # Crisp glossy green Xbox / Generic vector orb matching the app brand picker
            artwork = (
                f'<circle cx="{cx}" cy="{py + 48}" r="30" fill="#16A34A" stroke="#86EFAC" stroke-opacity="0.55" stroke-width="1.5"/>'
                f'<circle cx="{cx}" cy="{py + 48}" r="22" fill="#FFFFFF" fill-opacity="0.95"/>'
                f'<path d="M {cx - 15},{py + 35} Q {cx},{py + 45} {cx + 15},{py + 35} M {cx - 16},{py + 60} Q {cx},{py + 47} {cx + 16},{py + 60}" '
                f'fill="none" stroke="#15803D" stroke-width="5.2" stroke-linecap="round"/>'
                f'<path d="M {cx - 13},{py + 34} Q {cx},{py + 48} {cx + 13},{py + 62} M {cx + 13},{py + 34} Q {cx},{py + 48} {cx - 13},{py + 62}" '
                f'fill="none" stroke="#15803D" stroke-width="4.4" stroke-linecap="round"/>'
            )
        pedestals.append(
            f'<rect x="{px}" y="{py}" width="{cw2}" height="{ch2}" rx="11" fill="{CARD_ELEV}" fill-opacity="0.90" stroke="{dot_col}" stroke-opacity="0.34" stroke-width="1"/>'
            f'<ellipse cx="{cx}" cy="{py + 86}" rx="41" ry="5.5" fill="#010308" fill-opacity="0.72"/>'
            f'<g class="mf{idx}">{artwork}</g>'
            f'<text x="{cx}" y="{py + 112}" text-anchor="middle" class="s" font-size="12.5" font-weight="700" fill="{TEXT_PRIMARY}">{_esc(label)}</text>'
            f'<text x="{cx}" y="{py + 131}" text-anchor="middle" class="m" font-size="9.5" font-weight="600" fill="{dot_col}">{_esc(badge)}</text>'
        )

    # Concise multi-brand capability summary table
    rows = [
        ("EasySMX X20 Pro & X20", "KeyLinker BLE remaps, curves, M1-M6 macros, 2-strip RGB & 160x80 LCD Screen", "Native BLE + USB", EASY_GOLD),
        ("EasySMX X10 & D10", "X10 native KRLY BLE (battery, remaps, macros) · D10 Direct USB 500 Hz IMU", "Native BLE / WinUSB", EASY_GOLD),
        ("EasySMX X15 / X05 Pro / Dune", "Live telemetry, custom curves, macros, audio haptics & BT-safe PC Mode", "PC Mode", PS5_CYAN),
        ("GameSir G7 Pro 8K & Tarantula", "Up to 8000 Hz, 4-quadrant Home Ring & Dock, 9-btn/ABXY/NFC, fast battery, Eco", "Native 0x3537 HID", GS_CRIMSON),
        ("GameSir G7 Pro, Cyclone 2, SE", "Onboard banks, 4-zone Bank 0x20 RGB, GAMESIR:... codes, rear paddle view, Eco", "Native 0x3537 HID", GS_CRIMSON),
        ("Xbox & Generic Gamepads", "Honest XInput / Linux evdev detection, live battery, Smart Diagnosis & PC Mode", "Windows & Linux", XBOX_GREEN),
    ]
    tbl_y = 450
    row_h = 37
    tbl = [
        f'<rect x="{MARGIN}" y="{tbl_y}" width="{CONTENT_W}" height="{34 + len(rows) * row_h}" rx="12" fill="{CARD_FILL}" fill-opacity="0.92" stroke="{BORDER_GLASS}" stroke-opacity="0.16" stroke-width="1"/>',
        f'<rect x="{MARGIN}" y="{tbl_y}" width="{CONTENT_W}" height="34" rx="12" fill="#101D38"/>',
        f'<text x="{MARGIN + 18}" y="{tbl_y + 21}" class="m" font-size="10.5" font-weight="700" fill="{TEXT_MUTED}" letter-spacing="1.4">BRAND &amp; MODELS</text>',
        f'<text x="{MARGIN + 236}" y="{tbl_y + 21}" class="m" font-size="10.5" font-weight="700" fill="{TEXT_MUTED}" letter-spacing="1.4">NATIVE CAPABILITIES &amp; STUDIO SUPPORT</text>',
        f'<text x="{W - MARGIN - 18}" y="{tbl_y + 21}" text-anchor="end" class="m" font-size="10.5" font-weight="700" fill="{TEXT_MUTED}" letter-spacing="1.4">PROTOCOL</text>',
    ]
    for r_i, (model, feat, status, scol) in enumerate(rows):
        ry = tbl_y + 34 + r_i * row_h
        if r_i % 2 == 1:
            tbl.append(f'<rect x="{MARGIN + 1}" y="{ry}" width="{CONTENT_W - 2}" height="{row_h}" fill="#0E1930" fill-opacity="0.60"/>')
        tbl.append(
            f'<line x1="{MARGIN}" y1="{ry}" x2="{W - MARGIN}" y2="{ry}" stroke="{BORDER_GLASS}" stroke-opacity="0.07" stroke-width="1"/>'
            f'<text x="{MARGIN + 18}" y="{ry + 23}" class="s" font-size="12.5" font-weight="700" fill="{TEXT_PRIMARY}">{_esc(model)}</text>'
            f'<text x="{MARGIN + 236}" y="{ry + 23}" class="s" font-size="12" fill="{TEXT_SECONDARY}">{_esc(feat)}</text>'
            f'<text x="{W - MARGIN - 30}" y="{ry + 23}" text-anchor="end" class="m" font-size="11" font-weight="600" fill="{scol}">{_esc(status)}</text>'
            f'<circle cx="{W - MARGIN - 19}" cy="{ry + 19}" r="2.8" fill="{scol}">'
            f'<animate attributeName="opacity" values="1;0.38;1" dur="2.6s" begin="{round(r_i * 0.25, 2)}s" repeatCount="indefinite"/>'
            f"</circle>"
        )

    tip_y = tbl_y + 34 + len(rows) * row_h + 14
    body = (
        f"{bg_g}"
        f"{_section_heading('HARDWARE SHOWROOM // 02', 'SUPPORTED CONTROLLERS', '12+ NATIVE & GENERIC MODELS', y=34)}"
        f'{"".join(pedestals)}'
        f'{"".join(tbl)}'
        f'<rect x="{MARGIN}" y="{tip_y}" width="{CONTENT_W}" height="38" rx="9" fill="#0E1A33" fill-opacity="0.90" stroke="{BORDER_GLASS}" stroke-opacity="0.14" stroke-width="1"/>'
        f'<text x="{MARGIN + 16}" y="{tip_y + 23}" class="s" font-size="12.2" fill="{TEXT_SECONDARY}">'
        f'<tspan font-weight="700" fill="{TEXT_PRIMARY}">Zero phantom detection:</tspan> Voltgeist only marks hardware live when verified by USB VID:PID, HID, or BLE, and disconnects PC Mode when removed.'
        f"</text>"
    )
    return _wrap_svg(W, h, "Supported EasySMX, GameSir, and Xbox controllers showroom", defs_bg, body, style), h


def _render_download_head(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str], tag: str) -> tuple[str, int]:
    h = 132
    ver = _display_version(tag)
    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_dlhead")
    style = f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
    body = (
        f"{bg_g}"
        f"{_section_heading('RELEASES // 03', f'DOWNLOAD Voltgeist {ver}', 'WINDOWS 10/11 & LINUX X64', y=34)}"
        f'<text x="{MARGIN}" y="102" class="s" font-size="13.5" fill="{TEXT_SECONDARY}">Lean LZMA Windows setup (with optional SHA-256 ViGEmBus PC Mode prompt), standalone portable EXE, and native Linux bundles.</text>'
        f'<text x="{MARGIN}" y="122" class="m" font-size="11.2" fill="{PS5_CYAN}">Every build is compiled cleanly from source in GitHub Actions with SHA256SUMS.txt verification.</text>'
    )
    return _wrap_svg(W, h, f"Download Voltgeist {ver} for Windows and Linux", defs_bg, body, style), h


def _render_download_foot(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str]) -> tuple[str, int]:
    h = 90
    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_dlfoot")
    style = f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
    body = (
        f"{bg_g}"
        f'<rect x="{MARGIN}" y="12" width="{CONTENT_W}" height="68" rx="11" fill="{CARD_FILL}" fill-opacity="0.90" stroke="{BORDER_GLASS}" stroke-opacity="0.16" stroke-width="1"/>'
        f'<text x="{MARGIN + 16}" y="38" class="m" font-size="11.5" font-weight="600" fill="{PS5_CYAN}">LINUX ONE-COMMAND PC MODE &amp; UDEV SETUP:</text>'
        f'<text x="{MARGIN + 16}" y="61" class="m" font-size="12" fill="{TEXT_PRIMARY}">chmod +x packaging/linux/install-linux.sh &amp;&amp; ./packaging/linux/install-linux.sh --with-pc-mode</text>'
    )
    return _wrap_svg(W, h, "Linux setup command and release utilities", defs_bg, body, style), h


def _render_safety(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str]) -> tuple[str, int]:
    h = 224
    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_safety")
    style = f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
    body = (
        f"{bg_g}"
        f"{_section_heading('TRUST & PRIVACY // 04', 'IS Voltgeist A VIRUS? · LOCAL-FIRST SECURITY', '100% OPEN SOURCE · ZERO TELEMETRY', y=34, accent=XBOX_GREEN)}"
        f'<rect x="{MARGIN}" y="94" width="{CONTENT_W}" height="118" rx="12" fill="{CARD_FILL}" fill-opacity="0.92" stroke="{XBOX_GREEN}" stroke-opacity="0.28" stroke-width="1"/>'
        f'<rect x="{MARGIN}" y="106" width="3.5" height="94" rx="1.75" fill="{XBOX_GREEN}"/>'
        f'<text x="{MARGIN + 20}" y="122" class="s" font-size="14" font-weight="700" fill="{TEXT_PRIMARY}">No. Windows SmartScreen flags almost every unsigned open-source EXE.</text>'
        f'<text x="{MARGIN + 20}" y="146" class="s" font-size="13" fill="{TEXT_SECONDARY}">Every line of Voltgeist is public under GPL-3.0, releases compile transparently in GitHub Actions with SHA256SUMS.txt,</text>'
        f'<text x="{MARGIN + 20}" y="167" class="s" font-size="13" fill="{TEXT_SECONDARY}">and you can build it yourself with cargo test --workspace &amp; npm run tauri build. Profiles stay on your machine,</text>'
        f'<text x="{MARGIN + 20}" y="188" class="s" font-size="13" fill="{TEXT_SECONDARY}">Voltgeist is 100% offline, and optional PC Mode verifies ViGEmBus SHA-256 while never installing HidHide.</text>'
    )
    return _wrap_svg(W, h, "Security, Privacy, and SmartScreen FAQ for Voltgeist", defs_bg, body, style), h


def _render_credits(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str]) -> tuple[str, int]:
    h = 236
    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_credits")
    style = f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
    lines = [
        ("Amjad AAYD", "Creator & maintainer of Voltgeist · Special thanks to Kiin & Team EasySMX for hardware testing."),
        ("EasyGamepad (Edgard)", "GPL-3.0 EasySMX X10 KRLY / QMacro BLE GATT protocol (0xFF00 battery, remaps, macros)."),
        ("PadLab (Murphy605 & diniskss)", "GPL-3.0 EasySMX D10 Direct USB & 2.4 GHz WinUSB IMU/rumble protocol research."),
        ("GameSir OSS Community", "ucon, gamesir-linux-tools, gamesir-reverse-engineering & gamesir-connect-codec (MIT) + Gopher360."),
    ]
    rows_svg = []
    for idx, (who, desc) in enumerate(lines):
        ry = 104 + idx * 31
        rows_svg.append(
            f'<circle cx="{MARGIN + 8}" cy="{ry - 4}" r="2.8" fill="{PS5_CYAN}"/>'
            f'<text x="{MARGIN + 20}" y="{ry}" class="s" font-size="13" font-weight="700" fill="{TEXT_PRIMARY}">{_esc(who)}:</text>'
            f'<text x="{MARGIN + 230}" y="{ry}" class="s" font-size="12.5" fill="{TEXT_SECONDARY}">{_esc(desc)}</text>'
        )
    body = (
        f"{bg_g}"
        f"{_section_heading('COMMUNITY // 05', 'CREDITS & OPEN-SOURCE PROTOCOL RESEARCH', 'GPL-3.0-OR-LATER', y=34)}"
        f'<rect x="{MARGIN}" y="84" width="{CONTENT_W}" height="140" rx="12" fill="{CARD_FILL}" fill-opacity="0.90" stroke="{BORDER_GLASS}" stroke-opacity="0.16" stroke-width="1"/>'
        f'{"".join(rows_svg)}'
    )
    return _wrap_svg(W, h, "Credits and open-source hardware protocol acknowledgments", defs_bg, body, style), h


def _render_license_note(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str]) -> tuple[str, int]:
    h = 62
    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_licnote")
    style = f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
    body = (
        f"{bg_g}"
        f'<line x1="{MARGIN}" y1="10" x2="{W - MARGIN}" y2="10" stroke="{BORDER_GLASS}" stroke-opacity="0.14" stroke-width="1"/>'
        f'<text x="{MARGIN}" y="36" class="s" font-size="13" fill="{TEXT_SECONDARY}">'
        f'<tspan font-weight="700" fill="{TEXT_PRIMARY}">Licensed under GNU GPL v3.0 or later.</tspan> Free and open-source software; third-party notices and pre-4.1.0 MIT history included.'
        f"</text>"
        f'<text x="{MARGIN}" y="54" class="m" font-size="10.8" fill="{TEXT_MUTED}">Build from source: cargo test --workspace · npm ci &amp;&amp; npm run build · npm run tauri build</text>'
    )
    return _wrap_svg(W, h, "GPL-3.0-or-later license note", defs_bg, body, style), h


def _render_end(y0: float, total_h: int, lights: list[_AmbientLight], ribbons: list[str], tag: str) -> tuple[str, int]:
    h = 74
    ver = _display_version(tag)
    defs_bg, bg_g = _ps5_bg(0, y0, W, h, total_h, lights, ribbons, "c_end", round_bot=True)
    style = f".s{{font-family:{FONT_SANS}}}.m{{font-family:{FONT_MONO}}}"
    body = (
        f"{bg_g}"
        f'<line x1="{MARGIN}" y1="16" x2="{W - MARGIN}" y2="16" stroke="{BORDER_GLASS}" stroke-opacity="0.14" stroke-width="1"/>'
        f'<circle cx="{MARGIN + 4}" cy="44" r="3" fill="{PS5_CYAN}">'
        f'<animate attributeName="opacity" values="1;0.35;1" dur="2.4s" repeatCount="indefinite"/>'
        f"</circle>"
        f'<text x="{MARGIN + 15}" y="48" class="m" font-size="11.5" font-weight="600" fill="{TEXT_SECONDARY}" letter-spacing="1.8">Voltgeist {_esc(ver)} · RUST + TAURI V2 · WINDOWS &amp; LINUX</text>'
        f'<text x="{W - MARGIN}" y="48" text-anchor="end" class="m" font-size="11" fill="{TEXT_MUTED}">EASYSMX · GAMESIR · XBOX · GPL-3.0</text>'
    )
    return _wrap_svg(W, h, f"Voltgeist {ver} footer", defs_bg, body, style), h


def _img_tag(fname: str, alt: str, pct: float, vq: str, href: str | None = None) -> str:
    img = f'<img src="assets/readme/bg/{fname}?v={vq}" alt="{_esc(alt)}" width="{pct:.4f}%" align="top">'
    if href:
        return f'<a href="{href}">{img}</a>'
    return img


def generate_all(tag: str) -> None:
    ver = _display_version(tag)
    vq = f"ps5-{tag}"
    BG_DIR.mkdir(parents=True, exist_ok=True)
    for old_svg in BG_DIR.glob("*.svg"):
        old_svg.unlink()

    band_heights = [
        ("hero", 414),
        ("nav", 62),
        ("thanks", 278),
        ("thanks_links", 52),
        ("demo", 614),
        ("overview", 426),
        ("spot_1", 642),
        ("spot_2", 642),
        ("spot_3", 642),
        ("spot_4", 642),
        ("shots_head", 44),
        ("shots_r1", 52),
        ("shots_r2", 56),
        ("models", 776),
        ("models_links", 52),
        ("download_head", 132),
        ("dl_win", 54),
        ("dl_lin", 54),
        ("download_foot", 90),
        ("dl_meta", 52),
        ("safety", 224),
        ("safety_links", 52),
        ("credits", 236),
        ("cred_links", 52),
        ("license_note", 62),
        ("lic_links", 52),
        ("end", 74),
    ]
    y_offsets: dict[str, float] = {}
    cy = 0
    for key, bh in band_heights:
        y_offsets[key] = float(cy)
        cy += bh
    total_h = cy

    lights, ribbons = _build_ps5_canvas(y_offsets, total_h)
    slices: dict[str, str] = {}
    html_parts: list[str] = []

    def add_full(fname: str, svg: str, alt: str, href: str | None = None) -> None:
        slices[fname] = svg
        html_parts.append(_img_tag(fname, alt, 100.0, vq, href=href))

    def add_row(prefix: str, row_slices: dict[str, str], row_meta: list[tuple[str, float]], links: list[tuple[str | None, str]]) -> None:
        slices.update(row_slices)
        # row_meta has optional leading _0, then 1..N buttons, then optional trailing _f
        btn_idx = 0
        for fname, pct in row_meta:
            if fname.endswith("_0.svg") or fname.endswith("_f.svg"):
                html_parts.append(_img_tag(fname, "", pct, vq))
            else:
                href, alt = links[btn_idx]
                btn_idx += 1
                html_parts.append(_img_tag(fname, alt, pct, vq, href=href))

    # 1. Hero
    svg, _ = _render_hero(y_offsets["hero"], total_h, lights, ribbons, tag)
    add_full("hero.svg", svg, f"Voltgeist {ver}: PlayStation-style controller studio for EasySMX, GameSir, and Xbox")

    # 2. Top console navigation strip
    rel_url = f"https://github.com/AmjadAAYD/voltgeist/releases/tag/{tag}"
    s_nav, m_nav, _ = _emit_button_row(
        "nav",
        y_offsets["nav"],
        62,
        total_h,
        lights,
        ribbons,
        [
            (f"Download {ver}", f"Download Voltgeist {ver}", True),
            ("FAQ & Virus Check", "Open FAQ and open-source safety guide", False),
            ("Changelog", "Open Changelog", False),
            ("Controller Not Working?", "Open Troubleshooting guide", False),
        ],
        btn_widths=[252, 206, 174, 242],
        gap=10,
    )
    add_row(
        "nav",
        s_nav,
        m_nav,
        [
            (rel_url, f"Download Voltgeist {ver}"),
            ("docs/FAQ.md", "FAQ and open-source safety"),
            ("CHANGELOG.md", "Changelog"),
            ("IF-YOUR-CONTROLLER-ISNT-WORKING.md", "Troubleshooting guide"),
        ],
    )

    # 3. Thanks showcase + links
    svg, _ = _render_thanks(y_offsets["thanks"], total_h, lights, ribbons)
    add_full("thanks.svg", svg, "Thank you EasySMX Kiin and Team EasySMX")

    s_tkl, m_tkl, _ = _emit_button_row(
        "thanks_links",
        y_offsets["thanks_links"],
        52,
        total_h,
        lights,
        ribbons,
        [
            ("Shop EasySMX Controllers (10% Off)", "Buy EasySMX Controllers with referral link", True),
            ("Support Voltgeist on Ko-fi", "Support Voltgeist on Ko-fi", False),
        ],
        btn_widths=[447, 447],
        gap=10,
    )
    add_row(
        "thanks_links",
        s_tkl,
        m_tkl,
        [
            ("https://www.easysmx.com/?ref=X20CTL", "Buy EasySMX Controllers"),
            ("https://ko-fi.com/x20ctl", "Support on Ko-fi"),
        ],
    )

    # 4. Animated 6-frame Console Studio Tour
    svg, _ = _render_demo(y_offsets["demo"], total_h, lights, ribbons, tag)
    add_full("demo.svg", svg, f"Animated live studio tour of Voltgeist {ver}")

    # 5. Overview & 8 Bento capabilities
    svg, _ = _render_overview(y_offsets["overview"], total_h, lights, ribbons)
    add_full("overview.svg", svg, "Overview of all Voltgeist V0.028 features")

    # 6. Four full-width clickable Spotlights
    spotlights = [
        (
            "spot_1.svg",
            "c_s1",
            "HIGHLIGHT 01 // MULTI-BRAND NATIVE SHOWCASE",
            "EasySMX, GameSir & Xbox Console Hardware Showroom",
            "GLOSSY BADGES · REAR PADDLE VIEW",
            "Explore 7 EasySMX models, 5 native GameSir VID 0x3537 pads up to 8000 Hz, and Xbox/Generic controllers.",
            "Every controller ships with tailored hardware artwork, platform badges, and interactive rear paddle inspection.",
            "hardware-showcase.webp",
            GS_CRIMSON,
        ),
        (
            "spot_2.svg",
            "c_s2",
            "HIGHLIGHT 02 // PRECISION RESPONSE & ONBOARD BANKS",
            "Stick Curves, 12-Bit Raw Mode & Per-Game Profiles",
            "8000 HZ · 4 MEMORY BANKS",
            "Craft smooth custom curves with anti-deadzone boost, outer threshold caps, circular/square gates, and radial/axial deadzones.",
            "Flash directly to onboard banks, share GAMESIR:... codes, or right-click any Dashboard game to Play with a Profile.",
            "precision-curves.webp",
            PS5_CYAN,
        ),
        (
            "spot_3.svg",
            "c_s3",
            "HIGHLIGHT 03 // 4-MOTOR NEURAL AUDIO HAPTICS & ECO",
            "Acoustic Haptics Reactor, Dual-Strip RGB & Eco Saver",
            "WASAPI + PIPEWIRE · 4 MOTORS",
            "Offline Rust neural audio-to-haptics engine fusing game audio with live controller feedback across all 4 motors.",
            "Includes 1024-pt FFT Audio Reactive RGB, X20 Pro 160x80 LCD Studio, and real EasySMX/GameSir Eco Battery Saver.",
            "haptics-rgb.webp",
            EASY_GOLD,
        ),
        (
            "spot_4.svg",
            "c_s4",
            "HIGHLIGHT 04 // SMART DIAGNOSIS, WATCHDOG & IGPU MODE",
            "Guided Root-Cause Probes, Controller Scan & Fast Mode",
            "ZERO LAG ON IGPU · 6 LANGUAGES",
            "Pinpoint 2.4 GHz / 8000 Hz dropouts with the live Disconnect Watchdog, USB Selective Suspend audit, and Smart Diagnosis.",
            "Auto-enables Fast (iGPU) mode on Intel UHD / AMD Vega laptops so clicks stay instant, plus built-in FAQ & Feedback Scan.",
            "settings-diagnostics.webp",
            XBOX_GREEN,
        ),
    ]
    for fname, cid, eye, title, badge, l1, l2, shot, acc in spotlights:
        svg, _ = _render_spotlight(y_offsets[fname[:-4]], total_h, lights, ribbons, cid, eye, title, badge, l1, l2, shot, acc, title)
        add_full(fname, svg, title, href=f"docs/screenshots/{shot}")

    # 7. More full-resolution screenshots pill grid (all 8 verified V0.028 screens)
    svg, _ = _render_shots_head(y_offsets["shots_head"], total_h, lights, ribbons)
    add_full("shots_head.svg", svg, "Open full-resolution V0.028 screenshots")

    s_sr1, m_sr1, _ = _emit_button_row(
        "shots_r1",
        y_offsets["shots_r1"],
        52,
        total_h,
        lights,
        ribbons,
        [
            ("3-Brand Selector", "Open 3-Brand Selector screenshot", False),
            ("GameSir Showcase", "Open GameSir Hardware Showcase screenshot", False),
            ("Onboard Banks", "Open GameSir Hardware Banks screenshot", False),
            ("X20 Pro Studio", "Open EasySMX X20 Pro Studio screenshot", False),
        ],
        btn_widths=[218, 218, 219, 219],
        gap=10,
    )
    add_row(
        "shots_r1",
        s_sr1,
        m_sr1,
        [
            ("docs/screenshots/brand-selector.webp", "3-Brand Selector"),
            ("docs/screenshots/hardware-showcase.webp", "GameSir Showcase"),
            ("docs/screenshots/studio-workbench.webp", "Onboard Banks"),
            ("docs/screenshots/rgb-screen-studio.webp", "X20 Pro Studio"),
        ],
    )

    s_sr2, m_sr2, _ = _emit_button_row(
        "shots_r2",
        y_offsets["shots_r2"],
        56,
        total_h,
        lights,
        ribbons,
        [
            ("Precision Curves", "Open Precision Curves screenshot", False),
            ("Buttons & Paddles", "Open Buttons and Rear Paddles screenshot", False),
            ("4-Motor Haptics", "Open 4-Motor Audio Haptics screenshot", False),
            ("Community Hub", "Open Live Community Workshop screenshot", False),
        ],
        btn_widths=[218, 218, 219, 219],
        gap=10,
    )
    add_row(
        "shots_r2",
        s_sr2,
        m_sr2,
        [
            ("docs/screenshots/precision-curves.webp", "Precision Curves"),
            ("docs/screenshots/buttons-paddles.webp", "Buttons and Rear Paddles"),
            ("docs/screenshots/haptics-rgb.webp", "4-Motor Audio Haptics"),
            ("docs/screenshots/community-workshop.webp", "Community Workshop"),
        ],
    )

    # 8. Supported Hardware Showroom (13 models)
    svg, _ = _render_models(y_offsets["models"], total_h, lights, ribbons)
    add_full("models.svg", svg, "Supported EasySMX, GameSir, and Xbox controllers")

    s_mdl, m_mdl, _ = _emit_button_row(
        "models_links",
        y_offsets["models_links"],
        52,
        total_h,
        lights,
        ribbons,
        [
            ("Request New Controller Support", "Open controller support request issue template", False),
            ("Support Development on Ko-fi", "Support Voltgeist on Ko-fi", False),
        ],
        btn_widths=[447, 447],
        gap=10,
    )
    add_row(
        "models_links",
        s_mdl,
        m_mdl,
        [
            ("https://github.com/AmjadAAYD/voltgeist/issues/new?template=controller_request.yml", "Request Controller Support"),
            ("https://ko-fi.com/x20ctl", "Support on Ko-fi"),
        ],
    )

    # 9. Downloads section (Windows + Linux + Metadata)
    svg, _ = _render_download_head(y_offsets["download_head"], total_h, lights, ribbons, tag)
    add_full("download_head.svg", svg, f"Download Voltgeist {ver}")

    dl_base = f"https://github.com/AmjadAAYD/voltgeist/releases/download/{tag}"
    site_dl = "https://voltgeist.app/#download"
    s_win, m_win, _ = _emit_button_row(
        "dl_win",
        y_offsets["dl_win"],
        54,
        total_h,
        lights,
        ribbons,
        [
            (f"Windows Setup ({ver} LZMA .exe)", f"Download Voltgeist-{ver}-windows-x64-setup.exe", True),
            ("Windows Portable (.exe)", f"Download Voltgeist-{ver}-windows-x64.exe", False),
            ("Windows MSI (.msi)", f"Download Voltgeist-{ver}-windows-x64.msi", False),
        ],
        btn_widths=[364, 270, 250],
        gap=10,
    )
    add_row(
        "dl_win",
        s_win,
        m_win,
        [
            (site_dl, "Windows NSIS Setup"),
            (site_dl, "Windows Portable EXE"),
            (site_dl, "Windows MSI Installer"),
        ],
    )

    s_lin, m_lin, _ = _emit_button_row(
        "dl_lin",
        y_offsets["dl_lin"],
        54,
        total_h,
        lights,
        ribbons,
        [
            ("Linux AppImage (.AppImage)", f"Download Voltgeist-{ver}-linux-x86_64.AppImage", False),
            ("Linux Debian / Ubuntu (.deb)", f"Download Voltgeist-{ver}-linux-amd64.deb", False),
            ("Linux Setup + udev (.tar.gz)", f"Download Voltgeist-{ver}-linux-x64-setup.tar.gz", False),
        ],
        btn_widths=[294, 294, 296],
        gap=10,
    )
    add_row(
        "dl_lin",
        s_lin,
        m_lin,
        [
            (site_dl, "Linux AppImage"),
            (site_dl, "Linux Debian Package"),
            (site_dl, "Linux Setup Tarball"),
        ],
    )

    svg, _ = _render_download_foot(y_offsets["download_foot"], total_h, lights, ribbons)
    add_full("download_foot.svg", svg, "Linux setup command")

    s_dmeta, m_dmeta, _ = _emit_button_row(
        "dl_meta",
        y_offsets["dl_meta"],
        52,
        total_h,
        lights,
        ribbons,
        [
            ("SHA256SUMS.txt", "Verify release SHA256SUMS.txt", False),
            ("All Releases", "View all GitHub Releases", False),
            ("Legacy V0.027 (.NET)", "Browse archived legacy V0.027 branch", False),
            ("Build From Source", "Open Contributing and Build Guide", False),
        ],
        btn_widths=[216, 210, 232, 216],
        gap=10,
    )
    add_row(
        "dl_meta",
        s_dmeta,
        m_dmeta,
        [
            (f"{dl_base}/SHA256SUMS.txt", "SHA256SUMS.txt"),
            ("https://github.com/AmjadAAYD/voltgeist/releases", "All Releases"),
            ("https://github.com/AmjadAAYD/voltgeist/tree/legacy/v0.027-dotnet", "Legacy V0.027 Branch"),
            ("CONTRIBUTING.md", "Build From Source"),
        ],
    )

    # 10. Safety, Virus FAQ & Local-First Privacy
    svg, _ = _render_safety(y_offsets["safety"], total_h, lights, ribbons)
    add_full("safety.svg", svg, "Open-source security, SmartScreen FAQ, and privacy guarantees")

    s_saf, m_saf, _ = _emit_button_row(
        "safety_links",
        y_offsets["safety_links"],
        52,
        total_h,
        lights,
        ribbons,
        [
            ("FAQ & Virus Check", "Read full FAQ", False),
            ("Privacy Policy", "Read Privacy Policy", False),
            ("Security Policy", "Read Security Policy", False),
            ("Troubleshooting", "Read Controller Troubleshooting Guide", False),
        ],
        btn_widths=[224, 210, 214, 226],
        gap=10,
    )
    add_row(
        "safety_links",
        s_saf,
        m_saf,
        [
            ("docs/FAQ.md", "FAQ"),
            ("PRIVACY.md", "Privacy Policy"),
            ("SECURITY.md", "Security Policy"),
            ("IF-YOUR-CONTROLLER-ISNT-WORKING.md", "Troubleshooting"),
        ],
    )

    # 11. Credits & Open-Source Research
    svg, _ = _render_credits(y_offsets["credits"], total_h, lights, ribbons)
    add_full("credits.svg", svg, "Credits and open-source hardware protocol acknowledgments")

    s_cred, m_cred, _ = _emit_button_row(
        "cred_links",
        y_offsets["cred_links"],
        52,
        total_h,
        lights,
        ribbons,
        [
            ("EasyGamepad (X10)", "Visit EasyGamepad repository", False),
            ("PadLab (D10)", "Visit PadLab repository", False),
            ("ucon (GameSir)", "Visit ucon repository", False),
            ("Support on Ko-fi", "Support Voltgeist on Ko-fi", False),
        ],
        btn_widths=[220, 210, 218, 226],
        gap=10,
    )
    add_row(
        "cred_links",
        s_cred,
        m_cred,
        [
            ("https://github.com/edgardmessias/easygamepad", "EasyGamepad"),
            ("https://github.com/Murphy605/PadLab", "PadLab"),
            ("https://github.com/iitzrohan/ucon", "ucon"),
            ("https://ko-fi.com/x20ctl", "Support on Ko-fi"),
        ],
    )

    # 12. License & Footer
    svg, _ = _render_license_note(y_offsets["license_note"], total_h, lights, ribbons)
    add_full("license_note.svg", svg, "GPL-3.0-or-later license")

    s_lic, m_lic, _ = _emit_button_row(
        "lic_links",
        y_offsets["lic_links"],
        52,
        total_h,
        lights,
        ribbons,
        [
            ("GPL-3.0 License", "Read LICENSE", False),
            ("NOTICE", "Read NOTICE", False),
            ("Third-Party Notices", "Read THIRD_PARTY.md", False),
            ("Contributing", "Read CONTRIBUTING.md", False),
        ],
        btn_widths=[222, 184, 240, 228],
        gap=10,
    )
    add_row(
        "lic_links",
        s_lic,
        m_lic,
        [
            ("LICENSE", "GPL-3.0 License"),
            ("NOTICE", "NOTICE"),
            ("THIRD_PARTY.md", "Third-Party Notices"),
            ("CONTRIBUTING.md", "Contributing"),
        ],
    )

    svg, _ = _render_end(y_offsets["end"], total_h, lights, ribbons, tag)
    add_full("end.svg", svg, f"Voltgeist {ver} footer")

    # Validate XML strictly and write every SVG slice
    max_kb = 0.0
    for fname, content in slices.items():
        ET.fromstring(content)
        out_path = BG_DIR / fname
        out_path.write_text(content, encoding="utf-8", newline="\n")
        max_kb = max(max_kb, out_path.stat().st_size / 1024.0)

    # Write stitched PlayStation-style README.md
    badges_bar = (
        '<p align="center">\n'
        '  <a href="https://voltgeist.app"><img src="https://img.shields.io/badge/Website-voltgeist.app-0B0F1A?style=flat-square" alt="voltgeist.app"></a> '
'  <a href="https://github.com/AmjadAAYD/voltgeist/releases"><img src="https://img.shields.io/github/v/release/AmjadAAYD/voltgeist?style=flat-square&color=2563EB&label=Release" alt="Latest release"></a>\n'
        '  <a href="https://github.com/AmjadAAYD/voltgeist/releases"><img src="https://img.shields.io/github/downloads/AmjadAAYD/voltgeist/total?style=flat-square&color=16A34A&label=Downloads" alt="Total downloads"></a>\n'
        '  <a href="https://github.com/AmjadAAYD/voltgeist/stargazers"><img src="https://img.shields.io/github/stars/AmjadAAYD/voltgeist?style=flat-square&color=F59E0B&label=Stars" alt="GitHub stars"></a>\n'
        '  <img src="https://img.shields.io/badge/Windows%20%7C%20Linux-Rust%20%2B%20Tauri%20v2-0F172A?style=flat-square" alt="Windows and Linux Rust Tauri v2">\n'
        '  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-0F172A?style=flat-square" alt="GPL-3.0 License"></a>\n'
        '  <a href="https://ko-fi.com/x20ctl"><img src="https://img.shields.io/badge/Ko--fi-Support-E11D48?style=flat-square&logo=kofi&logoColor=white" alt="Support on Ko-fi"></a>\n'
        '  <a href="https://www.easysmx.com/?ref=X20CTL"><img src="https://img.shields.io/badge/Shop-EasySMX-059669?style=flat-square" alt="Buy EasySMX Controllers"></a>\n'
        '  <a href="https://x.com/AmjadCTL"><img src="https://img.shields.io/badge/X-%40AmjadCTL-09090B?style=flat-square&logo=x&logoColor=white" alt="Follow @AmjadCTL on X"></a>\n'
        "</p>\n\n"
    )
    stitched = f'<p align="center">{"".join(html_parts)}</p>\n\n'
    highlights_block = (
        "<details>\n"
        f"<summary><strong>Voltgeist {ver} Release Highlights &amp; Build Verification</strong></summary>\n\n"
        "- **Always-On-Top Transparent 3D Controller &amp; Battery HUD Overlay:** Dedicated transparent desktop and in-game widget (`overlay.html`) with a frosted console glass pill bar, inline scale controls (`65%`-`150%`), saved per-game screen placement, Bottom Dock **HUD Overlay** toggle, and a zoomed-in real-time 3D rendering of your exact chosen controller and color edition.\n"
        "- **Full Color Editions, Rear Paddles &amp; Official Brand Selector:** Smooth crossfade brand picker with an official-style Xbox Sphere emblem and complete front/rear color editions across EasySMX, GameSir (`G7 Pro 8K`, `G7 Pro`, `G7 SE`, `Cyclone 2`, `Tarantula Pro 8K`), and Xbox Series X|S (`Carbon Black`, `Robot White`, `Pulse Red`, `Shock Blue`, `Electric Volt`, `Velocity Green`, `Astral Purple`, `Elite Series 2` with 4 rear paddles `P1`-`P4`).\n"
        "- **Community Profile, Live Badge Equip &amp; `#easysmx` Channel:** Pure-Rust NIST P-256 (`secp256r1`) ECDSA registration with SHA-256 proof-of-work so every new member appears live in Cloudflare D1 Members, plus a **My Profile &amp; Badges** modal for viewing owned badges, equipping/unequipping badges live, and chatting in `#easysmx` and `#gamesir`.\n"
        "- **Multi-Source Game Metadata, Game-File Discovery &amp; Native Launching:** Scans games directly by game files and manifests across **LaunchBox GamesDB** (`100,000+` local sync), **Steam**, **SteamGridDB**, **TheGamesDB**, **IGDB**, and **EmuMovies**, launching titles natively via Win32 `ShellExecuteW` (with UAC, Riot, Roblox, Epic, and Steam support) and Linux `xdg-open`.\n"
        "- **Upgraded Controller Battery Telemetry:** Accurate multi-endpoint GameSir HID (`0x12` + G7 Pro `0x10`/`0xA2`/`0xE0`), non-RGB-safe EasySMX KeyLinker (`0x1D`) and X10 KRLY (`0x31`) polling, Bluetooth SIG GATT Battery Service (`0x180F`/`0x2A19`), and native OS Bluetooth battery (`DEVPKEY_Bluetooth_Battery` on Windows, `/sys/class/power_supply` on Linux).\n"
        "- **Verify &amp; Build From Source:** `cargo test --workspace` (149 unit tests) and `npm ci && npm run build` (`tsc && vite build`). Full source instructions in [`README.plain.md`](README.plain.md) and [`CHANGELOG.md`](CHANGELOG.md).\n\n"
        "</details>\n\n"
    )
    footer_note = (
        '<p align="center"><sub>Like Voltgeist? Star the repo to help other EasySMX, GameSir &amp; Xbox owners find it · '
        '<a href="docs/FAQ.md">FAQ</a> · '
        '<a href="IF-YOUR-CONTROLLER-ISNT-WORKING.md">Troubleshooting</a> · '
        '<a href="https://x.com/AmjadCTL">Updates on X (@AmjadCTL)</a> · '
        '<a href="https://voltgeist.app">voltgeist.app</a> · <a href="https://github.com/AmjadAAYD/voltgeist/discussions">Discussions</a> · '
        '<a href="https://github.com/AmjadAAYD/voltgeist/tree/legacy/v0.027-dotnet">Legacy V0.027 (.NET)</a> · '
        'Plain text in <a href="README.plain.md">README.plain.md</a>.</sub></p>\n'
    )
    (ROOT / "README.md").write_text(
        "[![Voltgeist controller studio for Windows and Linux](assets/readme/signal.png)](https://voltgeist.app)\n\n# Voltgeist\n\nTune sticks and triggers, remap buttons and save game profiles for EasySMX, GameSir and Xbox controllers. Free and open source for Windows and Linux.\n\n[Download Voltgeist](https://voltgeist.app/#download) · [Controller lineup](https://voltgeist.app/#controllers) · [FAQ](https://faq.voltgeist.app/) · [Community Workshop](https://workshop.voltgeist.app/) · [Upgrade guide](UPGRADING.md)\n\n[![Release asset downloads](https://img.shields.io/github/downloads/AmjadAAYD/voltgeist/total?style=flat-square&label=release%20downloads&color=6633ed)](https://github.com/AmjadAAYD/voltgeist/releases)\n\n## Get started\n\n1. Choose Windows or Linux in the [download chooser](https://voltgeist.app/#download). The release page lists checksums and package sizes. Historical builds still carry the X20CTL name.\n2. Open Studio and connect your controller. To explore first, choose **Add Controller** and **Assign Offline**. See [installation and usage](README.plain.md).\n3. Try the [stick response preview](https://voltgeist.app/#curves) or design a [160 × 80 screen animation](https://voltgeist.app/#display) for the EasySMX X20 Pro.\n4. Browse [community setups](https://workshop.voltgeist.app/) or claim a handle in the desktop app to share your own.\n\n## Behind the project\n\nI’m Amjad AAYD, an independent data scientist and controller owner. Voltgeist started as a spare-time project, inspired by the people sharing their findings in r/EasySMX and r/GameSir. [Read the story and credits](https://voltgeist.app/#about).\n\nIf Voltgeist helps you, a star makes it easier for other players to find. You can also [support development on Ko-fi](https://ko-fi.com/x20ctl) or [shop EasySMX](https://www.easysmx.com/?ref=X20CTL). I may earn a commission on qualifying purchases through the EasySMX link.\n\n" + highlights_block.replace("Voltgeist V", "V", 1) + footer_note,
        encoding="utf-8",
        newline="\n",
    )
    print(f"Generated {len(slices)} PlayStation 5 SVG slices (max slice: {max_kb:.1f} KB, total height: {total_h}px) and updated README.md for {tag}.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build PlayStation 5 Console-OS animated SVG README.")
    parser.add_argument("--tag", default="v0.028", help="Release tag (e.g. v0.028)")
    args = parser.parse_args()
    generate_all(args.tag)


if __name__ == "__main__":
    main()
