"""Design tokens for the site, and the design panel's save endpoint.

static/theme.json holds the chosen look. The server turns it into CSS
variables on every page, so whatever is saved there is what ships. The design
panel (static/tuner.js) only appears when the CVS_TUNER environment variable is
set (CVS_TUNER=1 flask run), so players never see it.
"""

import json
import os
from pathlib import Path

from flask import Blueprint, abort, jsonify, request

ROOT = Path(__file__).parent
THEME_FILE = ROOT / "static" / "theme.json"

GF = "https://fonts.googleapis.com/css2?display=swap&family="
# Font name -> CSS font stack, and its Google Fonts family (None = already on the computer).
FONTS = {
    "Inter": ('"Inter", system-ui, sans-serif', "Inter:wght@300..800"),
    "Geist": ('"Geist", system-ui, sans-serif', "Geist:wght@300..800"),
    "DM Sans": ('"DM Sans", system-ui, sans-serif', "DM+Sans:opsz,wght@9..40,300..800"),
    "Manrope": ('"Manrope", system-ui, sans-serif', "Manrope:wght@300..800"),
    "Space Grotesk": ('"Space Grotesk", system-ui, sans-serif', "Space+Grotesk:wght@300..700"),
    "IBM Plex Sans": ('"IBM Plex Sans", system-ui, sans-serif', "IBM+Plex+Sans:wght@300;400;500;600;700"),
    "Fraunces (serif)": ('"Fraunces", Georgia, serif', "Fraunces:opsz,wght@9..144,300..800"),
    "Instrument Serif": ('"Instrument Serif", Georgia, serif', "Instrument+Serif"),
    "Geist Mono": ('"Geist Mono", ui-monospace, Menlo, monospace', "Geist+Mono:wght@300..700"),
    "JetBrains Mono": ('"JetBrains Mono", ui-monospace, Menlo, monospace', "JetBrains+Mono:wght@300..700"),
    "IBM Plex Mono": ('"IBM Plex Mono", ui-monospace, Menlo, monospace', "IBM+Plex+Mono:wght@400;500"),
    "System sans": ('system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', None),
    "System mono": ("ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", None),
}
FONT_SLOTS = {"body": "--t-font-body", "head": "--t-font-head", "label": "--t-font-label"}
OPTIONS = {  # option name -> allowed values (first is the default)
    "texture": ["none", "iso", "grid", "dots", "glow"],
    "avatar": ["circle", "hex", "square"],
    "labelcase": ["none", "upper"],
    "btn": ["ghost", "solid", "pill"],
    "illus": ["on", "off"],
    "motion": ["on", "off"],
    "cursor": ["off", "cards", "page", "both"],
    "hero": ["rise", "scan", "type", "none"],
    "herocolour": ["plain", "gradient", "split"],
    "heroshine": ["off", "on"],
    "herovis": ["wave", "off"],
}
DEFAULT = {"vars": {}, "fonts": {"body": "Inter", "head": "Inter", "label": "Geist Mono"},
           "options": {k: v[0] for k, v in OPTIONS.items()}, "snapshots": {}, "note": ""}


def load():
    """Read the saved look from static/theme.json, filling gaps with the defaults.

    Pseudocode:
        data = static/theme.json (or {} if missing or broken)
        out = a copy of DEFAULT
        for each part (vars, fonts, options, ...): merge in the saved values
        return out
    """
    try:
        data = json.loads(THEME_FILE.read_text())
    except (OSError, ValueError):
        data = {}
    out = json.loads(json.dumps(DEFAULT))
    for key in out:
        if isinstance(out[key], dict):
            out[key].update(data.get(key) or {})
        elif key in data:
            out[key] = data[key]
    return out


def tuner_enabled():
    """Whether to show the design panel: only when the CVS_TUNER environment variable is set."""
    return bool(os.environ.get("CVS_TUNER"))


def css_for(theme):
    """Turn a theme into the CSS block that applies it on every page.

    Pseudocode:
        lines = "name: value;" for each safe --t- variable
        for each font slot (body, headings, labels): add its font stack
        return ":root { " + lines + " }"
    """
    parts = [f"{k}: {v};" for k, v in theme["vars"].items() if k.startswith("--t-") and _safe(str(v))]
    for slot, prop in FONT_SLOTS.items():
        name = theme["fonts"].get(slot)
        if name in FONTS:
            parts.append(f"{prop}: {FONTS[name][0]};")
    return ":root { " + " ".join(parts) + " }"


def font_links(theme):
    """Google Fonts links for the fonts the theme uses (none for fonts already on the computer)."""
    names = {theme["fonts"].get(s) for s in FONT_SLOTS}
    return [GF + FONTS[n][1] for n in names if n in FONTS and FONTS[n][1]]


def _safe(value):
    """True if a value cannot break out of the CSS block (no { } ; < >)."""
    return all(ch not in value for ch in "{};<>")


def context():
    """Values every template receives: the theme, its CSS, font links and whether to show the design panel."""
    theme = load()
    return {"theme": theme, "theme_css": css_for(theme), "theme_fonts": font_links(theme),
            "tuner": tuner_enabled(),
            "tuner_config": {"fonts": {k: [v[0], GF + v[1] if v[1] else None] for k, v in FONTS.items()},
                             "options": OPTIONS, "default": DEFAULT}}


bp = Blueprint("tuner", __name__)


@bp.route("/__tuner/theme", methods=["POST"])
def save_theme():
    """Save the design panel's settings to static/theme.json (only when the panel is switched on).

    Pseudocode:
        if the panel is off: return 404
        keep only known, safe variables, fonts and options from the posted JSON
        write them to static/theme.json
        return ok and the file path
    """
    if not tuner_enabled():
        abort(404)
    data = request.get_json(silent=True) or {}
    theme = {
        "vars": {k: str(v) for k, v in (data.get("vars") or {}).items() if k.startswith("--t-") and _safe(str(v))},
        "fonts": {k: v for k, v in (data.get("fonts") or {}).items() if k in FONT_SLOTS and v in FONTS},
        "options": {k: v for k, v in (data.get("options") or {}).items() if k in OPTIONS and v in OPTIONS[k]},
        "snapshots": data.get("snapshots") or {},
        "note": str(data.get("note") or "")[:4000],
    }
    THEME_FILE.write_text(json.dumps(theme, indent=2) + "\n")
    return jsonify(ok=True, path=str(THEME_FILE.relative_to(ROOT)))
