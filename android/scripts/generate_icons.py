"""
Generate luxury industrial-finance Android launcher icons for 金算盘收货Pro:
Deep Navy (#0D1B30 -> #162B4D) + Forged Gold (#D4A648 / #FDE6A4 / #9E6E1E) stylized Gold Abacus emblem.
Outputs mipmap-mdpi .. mipmap-xxxhdpi ic_launcher.png and ic_launcher_foreground.png.
"""
import math
import os
from PIL import Image, ImageDraw, ImageFilter

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES_DIR = os.path.join(BASE_DIR, "app", "src", "main", "res")

LEGACY_SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

FOREGROUND_SIZES = {
    "mipmap-mdpi": 108,
    "mipmap-hdpi": 162,
    "mipmap-xhdpi": 216,
    "mipmap-xxhdpi": 324,
    "mipmap-xxxhdpi": 432,
}


def lerp_color(c1, c2, t):
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(len(c1)))


def draw_gold_bead(draw, cx, cy, rx, ry):
    # Subtle drop shadow
    draw.ellipse(
        [cx - rx, cy - ry + ry * 0.22, cx + rx, cy + ry + ry * 0.22],
        fill=(6, 12, 24, 150),
    )
    # Outer dark forged gold rim
    draw.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(166, 114, 30, 255))
    # Main brushed gold body
    draw.ellipse(
        [cx - rx * 0.90, cy - ry * 0.88, cx + rx * 0.90, cy + ry * 0.82],
        fill=(220, 170, 68, 255),
    )
    # Bright specular gold highlight
    draw.ellipse(
        [cx - rx * 0.62, cy - ry * 0.65, cx + rx * 0.42, cy + ry * 0.05],
        fill=(253, 232, 168, 255),
    )
    # Center pin highlight
    draw.ellipse(
        [cx - rx * 0.25, cy - ry * 0.45, cx + rx * 0.08, cy - ry * 0.16],
        fill=(255, 248, 224, 245),
    )


def render_abacus_emblem(size, padding_ratio):
    """Render the forged gold abacus emblem on a transparent canvas."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = size * padding_ratio
    left = pad
    top = pad + size * 0.04
    right = size - pad
    bottom = size - pad - size * 0.04
    w = right - left
    h = bottom - top

    # Soft golden ambient glow behind frame
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.rounded_rectangle(
        [left - w * 0.04, top - h * 0.04, right + w * 0.04, bottom + h * 0.04],
        radius=int(size * 0.08),
        fill=(212, 166, 72, 65),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(radius=max(1, size * 0.04)))
    img = Image.alpha_composite(img, glow)
    draw = ImageDraw.Draw(img)

    border = max(3, int(size * 0.042))
    radius = int(size * 0.075)

    # Outer gold frame shadow
    draw.rounded_rectangle(
        [left, top + size * 0.015, right, bottom + size * 0.015],
        radius=radius,
        fill=(5, 11, 22, 170),
    )

    # Outer gold frame (rich gradient effect via layered rects)
    draw.rounded_rectangle([left, top, right, bottom], radius=radius, fill=(176, 122, 34, 255))
    draw.rounded_rectangle(
        [left + border * 0.22, top + border * 0.22, right - border * 0.22, bottom - border * 0.22],
        radius=max(2, radius - 2),
        fill=(232, 186, 86, 255),
    )
    draw.rounded_rectangle(
        [left + border * 0.45, top + border * 0.45, right - border * 0.45, bottom - border * 0.45],
        radius=max(2, radius - 4),
        fill=(250, 222, 148, 255),
    )

    # Inner deep navy recessed plate
    in_l = left + border
    in_t = top + border
    in_r = right - border
    in_b = bottom - border
    draw.rounded_rectangle(
        [in_l, in_t, in_r, in_b],
        radius=max(2, int(radius * 0.55)),
        fill=(11, 24, 46, 255),
    )
    # Subtle inner top sheen
    draw.rounded_rectangle(
        [in_l + 2, in_t + 2, in_r - 2, in_t + (in_b - in_t) * 0.34],
        radius=max(2, int(radius * 0.4)),
        fill=(20, 41, 74, 255),
    )

    # Vertical metallic rods (3 columns)
    in_w = in_r - in_l
    in_h = in_b - in_t
    beam_y = in_t + in_h * 0.36
    rod_w = max(2, int(size * 0.014))
    col_xs = [in_l + in_w * f for f in (0.23, 0.50, 0.77)]

    for cx in col_xs:
        draw.rectangle(
            [cx - rod_w, in_t + 2, cx + rod_w, in_b - 2],
            fill=(148, 108, 40, 255),
        )
        draw.rectangle(
            [cx - rod_w * 0.35, in_t + 2, cx + rod_w * 0.35, in_b - 2],
            fill=(242, 206, 120, 255),
        )

    # Horizontal divider beam (算盘横梁)
    beam_h = max(3, int(size * 0.032))
    draw.rectangle(
        [in_l - 2, beam_y - beam_h * 0.5, in_r + 2, beam_y + beam_h * 0.5],
        fill=(182, 130, 38, 255),
    )
    draw.rectangle(
        [in_l - 2, beam_y - beam_h * 0.35, in_r + 2, beam_y + beam_h * 0.08],
        fill=(252, 228, 158, 255),
    )

    # Beads: 1 upper heaven bead per column (varying positions for dynamic look) + lower earth beads
    bead_rx = in_w * 0.115
    bead_ry = in_h * 0.072

    upper_top = in_t + bead_ry * 1.35
    upper_bot = beam_y - beam_h * 0.5 - bead_ry * 1.15
    upper_positions = [upper_bot, upper_top, upper_bot]
    for cx, cy in zip(col_xs, upper_positions):
        draw_gold_bead(draw, cx, cy, bead_rx, bead_ry)

    lower_top = beam_y + beam_h * 0.5 + bead_ry * 1.25
    lower_bot = in_b - bead_ry * 1.35
    step = bead_ry * 2.08

    # Column 1: 2 beads up, 1 bead down
    draw_gold_bead(draw, col_xs[0], lower_top, bead_rx, bead_ry)
    draw_gold_bead(draw, col_xs[0], lower_top + step, bead_rx, bead_ry)
    draw_gold_bead(draw, col_xs[0], lower_bot, bead_rx, bead_ry)

    # Column 2: 3 beads (ascending wealth pattern)
    draw_gold_bead(draw, col_xs[1], lower_top, bead_rx, bead_ry)
    draw_gold_bead(draw, col_xs[1], lower_bot - step, bead_rx, bead_ry)
    draw_gold_bead(draw, col_xs[1], lower_bot, bead_rx, bead_ry)

    # Column 3: 1 bead up, 2 beads down
    draw_gold_bead(draw, col_xs[2], lower_top, bead_rx, bead_ry)
    draw_gold_bead(draw, col_xs[2], lower_bot - step, bead_rx, bead_ry)
    draw_gold_bead(draw, col_xs[2], lower_bot, bead_rx, bead_ry)

    # Subtle 4-point gold glint star at top-right corner of frame
    sx = right - border * 0.35
    sy = top + border * 0.35
    sr = size * 0.055
    star_pts = [
        (sx, sy - sr),
        (sx + sr * 0.26, sy - sr * 0.26),
        (sx + sr, sy),
        (sx + sr * 0.26, sy + sr * 0.26),
        (sx, sy + sr),
        (sx - sr * 0.26, sy + sr * 0.26),
        (sx - sr, sy),
        (sx - sr * 0.26, sy - sr * 0.26),
    ]
    draw.polygon(star_pts, fill=(255, 250, 232, 240))

    return img


def render_legacy_icon(size):
    """Render full-bleed rounded-square icon for pre-API-26 launchers."""
    master = 512
    bg = Image.new("RGBA", (master, master), (13, 27, 48, 255))
    px = bg.load()
    c_top = (22, 46, 82)
    c_bot = (9, 19, 36)
    cx, cy = master * 0.35, master * 0.25
    max_d = master * 0.95
    for y in range(master):
        ty = y / float(master - 1)
        base = lerp_color(c_top, c_bot, ty)
        for x in range(master):
            d = math.hypot(x - cx, y - cy) / max_d
            boost = max(0.0, 1.0 - d) * 26.0
            r = min(255, int(base[0] + boost * 0.9))
            g = min(255, int(base[1] + boost * 0.95))
            b = min(255, int(base[2] + boost * 1.15))
            px[x, y] = (r, g, b, 255)

    # Subtle gold outer bezel ring
    draw = ImageDraw.Draw(bg)
    draw.rounded_rectangle(
        [14, 14, master - 14, master - 14],
        radius=104,
        outline=(212, 166, 72, 120),
        width=6,
    )

    emblem = render_abacus_emblem(master, padding_ratio=0.145)
    composed = Image.alpha_composite(bg, emblem)

    # Apply smooth squircle-like rounded mask
    mask = Image.new("L", (master, master), 0)
    mdraw = ImageDraw.Draw(mask)
    mdraw.rounded_rectangle([8, 8, master - 8, master - 8], radius=112, fill=255)
    out = Image.new("RGBA", (master, master), (0, 0, 0, 0))
    out.paste(composed, (0, 0), mask)
    return out.resize((size, size), Image.Resampling.LANCZOS)


def render_adaptive_foreground(size):
    """Render adaptive icon foreground respecting 66% safe zone (padding ~23%)."""
    master = 512
    emblem = render_abacus_emblem(master, padding_ratio=0.225)
    return emblem.resize((size, size), Image.Resampling.LANCZOS)


def main():
    for folder, sz in LEGACY_SIZES.items():
        d = os.path.join(RES_DIR, folder)
        os.makedirs(d, exist_ok=True)
        img = render_legacy_icon(sz)
        img.save(os.path.join(d, "ic_launcher.png"), "PNG")

    for folder, sz in FOREGROUND_SIZES.items():
        d = os.path.join(RES_DIR, folder)
        os.makedirs(d, exist_ok=True)
        fg = render_adaptive_foreground(sz)
        fg.save(os.path.join(d, "ic_launcher_foreground.png"), "PNG")

    print("Generated mipmap icons successfully in:", RES_DIR)


if __name__ == "__main__":
    main()
