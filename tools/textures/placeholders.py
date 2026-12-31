"""Weaver's simple vector textures: the fallback for every texture until a painted image replaces it.

Run from the repository root: python3 tools/textures/placeholders.py
Writes assets/textures/<name>.svg (transits) and assets/textures/walls/<name>.svg (Threshold strips, 5:1).
Way up / way out is the top edge (north).
"""
import os, random

OUT = "assets/textures"
WALLS = os.path.join(OUT, "walls")
os.makedirs(WALLS, exist_ok=True)

PAL = {
    "wood": dict(base="#93622f", light="#e8c890", dark="#3a2410", edge="#5c3b1c"),
    "stone": dict(base="#8a8780", light="#d8d4c8", dark="#2e2c28", edge="#5b5852"),
    "metal": dict(base="#6d7178", light="#c9ced6", dark="#1e2023", edge="#3e4248"),
}

def svg(w, h, body, defs=""):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" preserveAspectRatio="none"><defs>{defs}</defs>{body}</svg>\n'

def write(path, text):
    with open(path, "w") as f:
        f.write(text)

def stairs(mat):
    p = PAL[mat]; n, w, h = 12, 200, 600; step = h / n; out = []
    for i in range(n):
        y = i * step; shade = 0.05 + 0.45 * i / (n - 1)
        out.append(f'<rect x="14" y="{y:.1f}" width="172" height="{step:.1f}" fill="{p["base"]}"/>'
                   f'<rect x="14" y="{y:.1f}" width="172" height="{step:.1f}" fill="#000" opacity="{shade:.2f}"/>'
                   f'<rect x="14" y="{y:.1f}" width="172" height="5" fill="{p["light"]}" opacity="0.55"/>'
                   f'<rect x="14" y="{y + step - 3:.1f}" width="172" height="3" fill="{p["dark"]}" opacity="0.7"/>')
        if mat == "metal":
            out.append("".join(f'<path d="M{x} {y + 12:.0f} l8 -5" stroke="{p["light"]}" stroke-width="2" opacity="0.4"/>' for x in range(24, 180, 22)))
    out.append(f'<rect x="0" y="0" width="14" height="{h}" fill="{p["edge"]}"/><rect x="186" y="0" width="14" height="{h}" fill="{p["edge"]}"/>')
    return svg(w, h, "".join(out))

def ladder(mat):
    p = PAL[mat]; rungs = "".join(f'<rect x="40" y="{y}" width="120" height="12" rx="5" fill="{p["base"]}"/><rect x="40" y="{y}" width="120" height="4" rx="2" fill="{p["light"]}" opacity="0.6"/>' for y in range(30, 600, 60))
    return svg(200, 600, f'<rect x="30" y="0" width="16" height="600" rx="5" fill="{p["edge"]}"/><rect x="154" y="0" width="16" height="600" rx="5" fill="{p["edge"]}"/>{rungs}')

def floor(mat):
    p = PAL["wood" if mat == "wood" else "stone"]
    return f'<rect width="200" height="200" fill="{p["edge"]}"/>'

def hatch(mat):
    p = PAL[mat]
    return svg(200, 200, f'{floor(mat)}<rect x="14" y="14" width="172" height="172" fill="#0b0806"/>'
               f'<rect x="52" y="14" width="12" height="172" fill="{p["edge"]}"/><rect x="136" y="14" width="12" height="172" fill="{p["edge"]}"/>'
               + "".join(f'<rect x="52" y="{y}" width="96" height="10" fill="{p["base"]}" opacity="{o}"/>' for y, o in ((40, 1), (100, .7), (160, .45))))

def trapdoor(mat):
    p = PAL[mat]
    if mat == "wood":
        lid = "".join(f'<rect x="{x}" y="16" width="34" height="168" fill="{c}"/>' for x, c in zip(range(16, 186, 34), ("#8f6034", "#9a6a3a", "#875a30", "#956637", "#8a5d31")))
        lid += '<rect x="16" y="42" width="168" height="14" fill="#3e3e44"/><rect x="16" y="144" width="168" height="14" fill="#3e3e44"/>'
    else:
        lid = f'<rect x="16" y="16" width="168" height="168" fill="{p["base"]}"/>' + "".join(f'<path d="M{x} {y} l9 -6" stroke="{p["light"]}" stroke-width="3" opacity="0.4"/>' for x in range(26, 180, 24) for y in range(34, 184, 24))
    return svg(200, 200, f'{floor(mat)}{lid}<circle cx="100" cy="100" r="15" fill="none" stroke="#2a2a2e" stroke-width="5"/>')

def lift(mat):
    p = PAL[mat]
    plate = "".join(f'<path d="M{x} {y} l8 -5" stroke="{p["light"]}" stroke-width="3" opacity="0.35"/>' for x in range(22, 180, 20) for y in range(32, 186, 20)) if mat == "metal" else "".join(f'<rect x="12" y="{y}" width="176" height="2" fill="{p["dark"]}" opacity="0.6"/>' for y in range(34, 190, 22))
    return svg(200, 200, f'<rect width="200" height="200" fill="{p["dark"]}"/><rect x="12" y="12" width="176" height="176" fill="{p["base"]}"/>{plate}'
               f'<rect x="12" y="0" width="176" height="12" fill="#d8b030"/><rect x="12" y="0" width="176" height="12" fill="url(#hz)"/>',
               '<pattern id="hz" width="24" height="12" patternUnits="userSpaceOnUse"><path d="M0 12 L12 0 H24 L12 12z" fill="#1e1e1e"/></pattern>')

def shaft(mat):
    p = PAL["stone" if mat == "wood" else "metal"]
    extra = '<path d="M100 0 V200" stroke="#a88a5a" stroke-width="5"/>' if mat == "wood" else '<rect x="26" y="0" width="10" height="200" fill="#55595f"/><rect x="164" y="0" width="10" height="200" fill="#55595f"/><path d="M92 0 V200 M108 0 V200" stroke="#333" stroke-width="3"/>'
    return svg(200, 200, f'<rect width="200" height="200" fill="{p["edge"]}"/><rect x="14" y="14" width="172" height="172" fill="url(#pit)"/>{extra}',
               '<radialGradient id="pit"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#26221d"/></radialGradient>')

def strip(kind):
    """A 500x100 wall strip; Threshold repeats it once per grid square along the wall."""
    random.seed(kind)
    W, H = 500, 100
    if kind in ("stone", "brick", "bunker", "concrete", "plaster"):
        col = {"stone": "#86837b", "brick": "#9a4b33", "bunker": "#7d7f70", "concrete": "#8e8f8c", "plaster": "#ddd6c4"}[kind]
        body = f'<rect width="{W}" height="{H}" fill="{col}"/>'
        if kind in ("stone", "brick"):
            bw = 62 if kind == "brick" else 90
            for row, y in enumerate((0, 50)):
                off = 0 if row == 0 else bw / 2
                x = -off
                while x < W:
                    w = bw if kind == "brick" else bw * random.uniform(.7, 1.3)
                    sh = random.uniform(-.12, .12)
                    body += f'<rect x="{x + 2:.0f}" y="{y + 2}" width="{w - 4:.0f}" height="46" fill="{"#fff" if sh > 0 else "#000"}" opacity="{abs(sh):.2f}"/>'
                    x += w
            body += f'<path d="M0 50 H{W}" stroke="#3a3833" stroke-width="3"/>'
        elif kind == "plaster":
            body += "".join(f'<rect x="{x}" y="0" width="22" height="{H}" fill="#3b2a1a"/>' for x in range(0, W, 125))
        elif kind == "bunker":
            body += f'<rect x="0" y="40" width="{W}" height="20" fill="#5f6b3e" opacity="0.6"/>'
        else:
            body += "".join(f'<circle cx="{random.randint(0, W)}" cy="{random.randint(0, H)}" r="{random.randint(2, 6)}" fill="#5b5c59" opacity="0.5"/>' for _ in range(40))
    elif kind in ("wood",):
        body = "".join(f'<circle cx="{x + 25}" cy="50" r="24" fill="#8a5c30" stroke="#3b2612" stroke-width="3"/><circle cx="{x + 25}" cy="50" r="12" fill="none" stroke="#5c3b1c" stroke-width="2"/>' for x in range(0, W, 50))
        body = f'<rect width="{W}" height="{H}" fill="#3b2612"/>' + body
    elif kind in ("metal", "scrap"):
        body = f'<rect width="{W}" height="{H}" fill="#6b5a4a"/>' + "".join(f'<rect x="{x}" y="0" width="12" height="{H}" fill="#000" opacity="0.18"/>' for x in range(0, W, 25))
        if kind == "scrap":
            body += "".join(f'<rect x="{x}" y="{random.randint(0, 30)}" width="{random.randint(60, 120)}" height="{random.randint(50, 70)}" fill="{random.choice(["#7d3b26", "#5d6b6e", "#8c6b3a"])}" opacity="0.8"/>' for x in range(0, W, 110))
    elif kind in ("fence-wood", "railing-wood", "railing-metal", "fence-chainlink"):
        wood = "wood" in kind
        c1, c2 = ("#8a5c30", "#5c3b1c") if wood else ("#c9a227" if kind == "railing-metal" else "#8d9198", "#3e4248")
        posts = "".join(f'<rect x="{x}" y="22" width="20" height="56" rx="4" fill="{c2}"/>' for x in range(0, W, 125 if kind != "fence-wood" else 50))
        rail = f'<rect x="0" y="42" width="{W}" height="16" rx="6" fill="{c1}"/>'
        mesh = "".join(f'<path d="M{x} 30 l20 40 M{x + 20} 30 l-20 40" stroke="#8d9198" stroke-width="2"/>' for x in range(0, W, 20)) if kind == "fence-chainlink" else ""
        body = mesh + rail + posts
    return svg(W, H, body)

TRANSIT = {"stairs": stairs, "ladder": ladder, "hatch": hatch, "trapdoor": trapdoor, "lift": lift, "shaft": shaft}
MATS = {"stairs": ("wood", "stone", "metal")}
for name, fn in TRANSIT.items():
    for mat in MATS.get(name, ("wood", "metal")):
        write(os.path.join(OUT, f"{name}-{mat}.svg"), fn(mat))
for kind in ("stone", "brick", "wood", "plaster", "concrete", "metal", "scrap", "bunker"):
    write(os.path.join(WALLS, f"wall-{kind}.svg"), strip(kind))
for kind in ("fence-wood", "railing-wood", "railing-metal", "fence-chainlink"):
    write(os.path.join(WALLS, f"{kind}.svg"), strip(kind))
print("ok")
