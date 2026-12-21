"""The parts that are not skin: eyes, tongue, moons and the caught day."""
import numpy as np
from PIL import Image

import sculpt
from paint import fbm, mix, noise, ramp, rgb
from sculpt import EYE_R, WORK, smoothstep


def grid_faces(rows, cols, wrap=False):
    idx = np.arange(rows * cols).reshape(rows, cols)
    if wrap:
        idx = np.concatenate([idx, idx[:, :1]], 1)
    a, b, c, d = idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]
    return np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])


def outward(v, f, n):
    """Flip triangles that disagree with the normals."""
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    bad = (face * n[f].sum(1)).sum(1) < 0
    f = f.copy()
    f[bad] = f[bad][:, ::-1]
    return f.astype(np.int32)


# --- eyes -------------------------------------------------------------------

EYE_SPAN = 112.0  # degrees from the gaze that the eye texture covers
IRIS = 57.0


def eyeball(rings=30, cols=56):
    """Centred at the origin, looking down +z, mapped outwards from the pupil."""
    th = np.radians(np.linspace(0, EYE_SPAN, rings))
    ph = np.linspace(0, 2 * np.pi, cols, endpoint=False)
    t, p = np.meshgrid(th, ph, indexing="ij")
    n = np.stack([np.sin(t) * np.cos(p), np.sin(t) * np.sin(p), np.cos(t)], -1).reshape(-1, 3).astype(np.float32)
    r = (np.degrees(t) / EYE_SPAN * 0.49).ravel()
    uv = np.stack([0.5 + r * np.cos(p.ravel()), 0.5 + r * np.sin(p.ravel())], 1).astype(np.float32)
    return n * EYE_R, n, uv, outward(n, grid_faces(rings, cols, True), n)


def eye_maps(size=1024):
    g = (np.arange(size, dtype=np.float32) + 0.5) / size - 0.5
    x, y = np.meshgrid(g, g)
    x, y = x.ravel() / 0.49 * EYE_SPAN, y.ravel() / 0.49 * EYE_SPAN  # degrees
    r, a = np.hypot(x, y), np.arctan2(y, x)
    ring = np.stack([np.cos(a), np.sin(a), r * 0.004], 1).astype(np.float32)

    # a toad's pupil: a wide bean, flat along the top
    px, py = x / 30.0, (y + 0.8) / np.where(y > 0, 15.5, 18.5)
    pupil_d = (np.abs(px) ** 2.35 + np.abs(py) ** 2.35) ** (1 / 2.35)
    pupil = smoothstep(1.03, 0.97, pupil_d)

    t = np.clip(r / IRIS, 0, 1)
    fibres = fbm(ring * [1, 1, 1], 17, 3, 50) * 0.6 + noise(ring, 48, 60) * 0.4
    flat = np.stack([x, y, 0 * x], 1).astype(np.float32)
    lace = np.abs(fbm(flat, 0.17, 4, 70))
    gold = ramp(t + 0.10 * fibres, [(0.0, "#f8d56a"), (0.45, "#f2bb45"), (0.72, "#d98a2c"), (0.90, "#96481c"), (1.0, "#4a2114")])
    gold = mix(gold, rgb("#fff0b0"), 0.55 * smoothstep(0.35, 0.95, fibres) * smoothstep(0.95, 0.5, t))
    gold = mix(gold, rgb("#7a3a17"), 0.62 * smoothstep(0.085, 0.015, lace) * smoothstep(0.30, 0.62, t))
    # the darker band that runs through the pupil from corner to corner
    band = np.exp(-((y / 9.0) ** 2)) * smoothstep(0.42, 0.75, t)
    gold = mix(gold, rgb("#6e3517"), 0.50 * band)
    gold = mix(gold, rgb("#fff3c4"), 0.85 * np.exp(-(((pupil_d - 1.085) / 0.040) ** 2)))
    white = mix(np.tile(rgb("#2b1712"), (len(x), 1)), rgb("#5c3423"), smoothstep(-0.2, 0.6, fbm(flat, 0.10, 3, 90)))
    colour = mix(gold, white, smoothstep(0.965, 1.03, r / IRIS))
    colour = colour * (1 - 0.72 * np.exp(-(((r / IRIS - 1.0) / 0.055) ** 2)))[:, None]
    colour = mix(colour, rgb("#070404"), pupil)
    # the brow's own shadow
    colour = colour * (1 - 0.42 * smoothstep(8, 46, y))[:, None]

    # under the smooth cornea the iris is a bowl, so light from above pools low
    lean = np.where(r < IRIS, -1.25 * np.radians(r) * smoothstep(1.0, 0.8, r / IRIS), 0) * (1 - pupil)
    bump = 0.16 * fibres * (r < IRIS) * (1 - pupil)
    n = np.stack([np.sin(lean) * np.cos(a) - bump * np.sin(a), np.sin(lean) * np.sin(a) + bump * np.cos(a), np.cos(lean)], 1)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    write("eye_colour", colour.reshape(size, size, 3), 90)
    write("eye_normal", (n * 0.5 + 0.5).reshape(size, size, 3), 90)


def write(name, img, quality):
    out = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
    out.save(WORK / f"{name}.webp", quality=quality, method=4)


# --- tongue -----------------------------------------------------------------


def tongue(spine, rings=26, cols=18):
    """A flat strap with a round, sticky tip. Returns weights for three bones."""
    s = np.linspace(0, 1, rings)
    length = spine[2, 2] - spine[0, 2] + 0.085
    z = spine[0, 2] + s * length
    half = 0.062 + 0.040 * smoothstep(0.45, 0.80, s)
    half = half * np.sqrt(np.clip(1 - np.clip((s - 0.78) / 0.22, 0, 1) ** 2.4, 0, 1)) + 0.0006
    thick = 0.017 + 0.011 * smoothstep(0.5, 0.85, s)
    thick = thick * np.sqrt(np.clip(1 - np.clip((s - 0.80) / 0.20, 0, 1) ** 2.4, 0, 1)) + 0.0004
    a = np.linspace(0, 2 * np.pi, cols, endpoint=False)
    y = spine[0, 1] + (spine[2, 1] - spine[0, 1]) * s
    v = np.stack([half[:, None] * np.cos(a), y[:, None] + thick[:, None] * np.sin(a), np.tile(z[:, None], cols)], -1)
    dv, da = np.gradient(v, axis=0), np.roll(v, -1, 1) - np.roll(v, 1, 1)
    n = np.cross(da, dv)
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
    if (n[4, :, 1] * np.sin(a)).sum() < 0:
        n = -n
    n[-1] = [0, 0, 1]
    at = (z - spine[0, 2]) / (spine[1, 2] - spine[0, 2])
    w = np.stack([np.clip(1 - at, 0, 1), 1 - np.abs(np.clip(at, 0, 2) - 1), np.clip(at - 1, 0, 1)], 1)
    w = np.repeat(w, cols, 0).astype(np.float32)
    v, n = v.reshape(-1, 3).astype(np.float32), n.reshape(-1, 3).astype(np.float32)
    return v, n, outward(v, grid_faces(rings, cols, True), n), w


# --- moons ------------------------------------------------------------------

PHASES = [0.12, 0.27, 0.40, 0.50, 0.60, 0.73, 0.88]  # share of the lunar month


def moon_dome(centre, normal, radius, tile, lift=0.0, rings=9, cols=28):
    up = np.array([0, 0, 1], np.float32)
    north = up - normal * (up @ normal)
    north /= np.linalg.norm(north)
    east = np.cross(north, normal)
    r = np.sin(np.linspace(0, np.pi / 2, rings))
    a = np.linspace(0, 2 * np.pi, cols, endpoint=False)
    dome = 0.46
    h = dome * np.sqrt(np.clip(1 - r**2, 0, 1))
    x, y = np.outer(r, np.cos(a)).ravel(), np.outer(r, np.sin(a)).ravel()
    z = np.repeat(h, cols)
    size = radius * (1.0 + lift)
    base = centre - normal * radius * 0.16
    v = base + size * (x[:, None] * east + y[:, None] * north + z[:, None] * normal)
    n = x[:, None] * east + y[:, None] * north + (z / dome**2)[:, None] * normal
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    u = (tile % 4 + 0.5 + 0.47 * x) / 4
    t = (tile // 4 + 0.5 - 0.47 * y) / 2
    uv = np.stack([u, t], 1).astype(np.float32)
    v, n = v.astype(np.float32), n.astype(np.float32)
    return v, n, uv, outward(v, grid_faces(rings, cols, True), n)


def moon_maps(tile=256):
    base = np.zeros((tile * 2, tile * 4, 3), np.float32)
    glow = np.zeros((tile * 2, tile * 4, 4), np.float32)
    g = ((np.arange(tile) + 0.5) / tile - 0.5) / 0.47
    x, y = [a.ravel().astype(np.float32) for a in np.meshgrid(g, -g)]
    z = np.sqrt(np.clip(1 - x * x - y * y, 0, 1))
    p = np.stack([x, y, z], 1)
    seas = smoothstep(0.02, 0.30, fbm(p + 3.1, 1.7, 4, 5))
    pits = smoothstep(0.35, 0.7, noise(p, 7, 33)) * 0.5
    bright = mix(np.tile(rgb("#f0dcab"), (len(p), 1)), rgb("#b5945f"), 0.72 * seas)
    bright = mix(bright, rgb("#97794c"), 0.35 * pits)
    for i, share in enumerate(PHASES):
        sun = np.array([np.sin(2 * np.pi * share), 0.0, -np.cos(2 * np.pi * share)])
        lit = smoothstep(-0.10, 0.12, p @ sun)
        dark = mix(np.tile(rgb("#22323c"), (len(p), 1)), rgb("#2f4650"), seas)
        r, c = i // 4 * tile, i % 4 * tile
        base[r : r + tile, c : c + tile] = mix(dark, bright, lit).reshape(tile, tile, 3)
        warm = bright * rgb("#ffe2a0")
        glow[r : r + tile, c : c + tile] = np.concatenate([warm, lit[:, None]], 1).reshape(tile, tile, 4)
    write("moon_colour", base, 90)
    write("moon_glow", glow, 90)


# --- the day: a small sun ---------------------------------------------------


def day(rays=10):
    """Centred at the origin: a ball with a crown of soft rays, facing +z."""
    vs, ns, fs, base = [], [], [], 0
    t, p = np.meshgrid(np.linspace(0, np.pi, 15), np.linspace(0, 2 * np.pi, 24, endpoint=False), indexing="ij")
    ball = np.stack([np.sin(t) * np.cos(p), np.cos(t), np.sin(t) * np.sin(p)], -1).reshape(-1, 3)
    vs.append(ball * 0.052)
    ns.append(ball)
    fs.append(outward(ball, grid_faces(15, 24, True), ball))
    base += len(ball)
    for k in range(rays):
        a = 2 * np.pi * k / rays
        reach = 0.034 if k % 2 == 0 else 0.022
        s = np.linspace(0, 1, 9)
        r = 0.0125 * np.sqrt(np.clip(1 - s**2.2, 0, 1)) + 0.0002
        along = 0.062 + s * reach
        b = np.linspace(0, 2 * np.pi, 10, endpoint=False)
        ray = np.stack([np.tile(along[:, None], 10), r[:, None] * np.cos(b), r[:, None] * np.sin(b)], -1).reshape(-1, 3)
        n = np.stack([np.tile(0.35 + 0 * s[:, None], 10), np.tile(np.cos(b), (9, 1)), np.tile(np.sin(b), (9, 1))], -1).reshape(-1, 3)
        turn = np.array([[np.cos(a), np.sin(a), 0], [-np.sin(a), np.cos(a), 0], [0, 0, 1]])
        ray, n = ray @ turn, n @ turn
        vs.append(ray)
        ns.append(n / np.linalg.norm(n, axis=1, keepdims=True))
        fs.append(outward(ray, grid_faces(9, 10, True), n) + base)
        base += len(ray)
    return np.concatenate(vs).astype(np.float32), np.concatenate(ns).astype(np.float32), np.concatenate(fs).astype(np.int32)


if __name__ == "__main__":
    eye_maps()
    moon_maps()
    print("eye and moon maps painted")
