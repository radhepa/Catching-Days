"""Gibbous's skin: a dusk sky, from night teal on his back down to the last
warm light on his belly. Every function takes points in the sculpt's space."""
import numpy as np
from scipy.spatial import cKDTree

import sculpt
from assemble import LID, LOWER_LID, MOUTH, UPPER_LID
from sculpt import WORK, smoothstep


def rgb(code):
    return np.array([int(code[i : i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


DUSK = [(0.00, "#f3dcae"), (0.26, "#efc98e"), (0.40, "#dc9f58"), (0.52, "#a98a48"),
        (0.65, "#6d7646"), (0.78, "#3a6158"), (0.90, "#1f4a53"), (1.00, "#163541")]


def ramp(t, stops=DUSK):
    x = np.array([s[0] for s in stops])
    c = np.array([rgb(s[1]) for s in stops])
    return np.stack([np.interp(t, x, c[:, i]) for i in range(3)], 1).astype(np.float32)


def mix(a, b, t):
    return a + (b - a) * t[:, None]


# --- noise ------------------------------------------------------------------


def hashed(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 974634777) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF).astype(np.float32) / 32767.5 - 1.0


def noise(p, freq, seed=0):
    """Smooth value noise in -1..1."""
    q = p * freq + 100.0
    i = np.floor(q).astype(np.int64)
    t = (q - i).astype(np.float32)
    t = t * t * (3 - 2 * t)
    out = 0.0
    for dx in (0, 1):
        wx = t[:, 0] if dx else 1 - t[:, 0]
        for dy in (0, 1):
            wy = t[:, 1] if dy else 1 - t[:, 1]
            for dz in (0, 1):
                wz = t[:, 2] if dz else 1 - t[:, 2]
                out = out + wx * wy * wz * hashed(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed)
    return out


def fbm(p, freq, octaves, seed=0):
    out, amp, total = 0.0, 1.0, 0.0
    for o in range(octaves):
        out = out + amp * noise(p, freq * 2.03**o, seed + o)
        total += amp
        amp *= 0.5
    return out / total


# --- scattered detail -------------------------------------------------------


class Pebbles:
    """Fine cobbled grain: raised cells between a blue-noise set of points."""

    def __init__(self, seed=5):
        d = np.load(WORK / "smooth.npz")
        rng = np.random.default_rng(seed)
        v = d["v"] + rng.normal(0, 0.003, d["v"].shape).astype(np.float32)
        v = v[rng.permutation(len(v))]
        coarse = (v[:, 1] < 0.52) & (np.abs(v[:, 0]) < 0.55)
        gap = np.where(coarse, 0.0165, 0.0115)
        taken = np.ones(len(v), bool)
        near = cKDTree(v).query_ball_point(v, gap, workers=-1)
        for i, js in enumerate(near):
            if taken[i]:
                for j in js:
                    if j > i:
                        taken[j] = False
        self.points = v[taken]
        self.tree = cKDTree(self.points)
        self.shade = rng.random(len(self.points)).astype(np.float32)

    def __call__(self, p):
        d, i = self.tree.query(p, k=2, workers=1)
        cell = smoothstep(0.0, 0.0065, (d[:, 1] - d[:, 0]).astype(np.float32))
        return cell, self.shade[i[:, 0]]


class Freckles:
    """Small round spots, scattered where `weight` is high."""

    def __init__(self, weight, seed, n, smallest, spread):
        v = np.load(WORK / "smooth.npz")["v"]
        rng = np.random.default_rng(seed)
        w = weight(v) * (0.15 + smoothstep(-0.1, 0.4, noise(v, 5.0, seed)))
        self.points = v[rng.choice(len(v), n, p=w / w.sum(), replace=False)]
        self.size = (smallest + spread * rng.random(n) ** 3).astype(np.float32)
        self.tree = cKDTree(self.points)

    def __call__(self, p):
        d, i = self.tree.query(p, workers=1)
        return smoothstep(1.25, 0.75, d.astype(np.float32) / self.size[i])


# --- the skin ---------------------------------------------------------------


class Skin:
    def __init__(self):
        self.pebbles = Pebbles()
        # pale stars on the night side, warm freckles on the throat and belly
        self.stars = Freckles(lambda v: smoothstep(0.55, 0.95, v[:, 1]) + 0.25 * smoothstep(0.2, 0.5, v[:, 1]),
                              77, 900, 0.0026, 0.0042)
        self.specks = Freckles(lambda v: smoothstep(0.66, 0.50, v[:, 1]) * (0.12 + smoothstep(0.15, 0.55, np.abs(v[:, 0]))
                                                                       + 0.7 * smoothstep(0.42, 0.56, v[:, 1])),
                               19, 700, 0.0035, 0.0065)
        self.warts = sculpt.warts()
        rng = np.random.default_rng(3)
        self.ember = rng.random(len(self.warts.centre)).astype(np.float32)

    def height(self, p, part):
        """Fine relief too small for the mesh."""
        cell, _ = self.pebbles(p)
        belly = smoothstep(0.60, 0.40, p[:, 1])
        h = (0.0011 + 0.0011 * belly) * cell + 0.0009 * fbm(p, 55, 3, 21)
        q, _ = self.warts.nearest(p, 1)
        h = h * (1 - 0.55 * smoothstep(1.0, 0.5, q)) - 0.0016 * smoothstep(0.17, 0.05, q)
        lids = part == LID
        ring = np.linalg.norm((sculpt.mirror(p) - sculpt.EYE) @ sculpt.eye_frame()[:1].T, axis=1)
        h = np.where(lids, 0.45 * h + 0.0007 * np.sin(ring * 40 + p[:, 1] * 330), h)
        return np.where(part == MOUTH, 0.0012 * fbm(p, 40, 2, 9), h).astype(np.float32)

    def __call__(self, p, soft, part):
        """Colour (sRGB) and roughness. soft is the normal of the smooth form."""
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        ax = np.abs(x)
        q = sculpt.mirror(p)

        lip = y - sculpt.mouth_height(x, z)
        front = smoothstep(0.02, 0.24, z)
        t = 0.62 * smoothstep(0.08, 0.98, y) + 0.40 * smoothstep(-0.45, 0.95, soft[:, 1])
        t += 0.10 * smoothstep(0.1, -0.6, z) * smoothstep(0.2, 0.6, y)
        t -= 0.34 * front * smoothstep(0.045, -0.02, lip) * smoothstep(0.80, 0.50, ax)
        limbs = np.minimum(np.minimum(sculpt.part_arm(p), sculpt.part_hand(p)),
                           np.minimum(sculpt.part_leg(p), sculpt.part_foot(p)))
        limb = smoothstep(-0.01, 0.09, np.minimum(sculpt.part_body(p), sculpt.part_head(p)) - limbs)
        # limbs carry their own small dusk, dark along the top, pale beneath
        outward = 0.75 * soft[:, 1] + 0.45 * np.sign(x) * soft[:, 0]
        t = t + (0.10 + 0.60 * smoothstep(-0.55, 0.70, outward) + 0.09 * smoothstep(0.1, 0.5, y) - t) * limb
        wander = p + 0.05 * np.stack([noise(p, 6, 1), noise(p, 6, 2), noise(p, 6, 3)], 1)
        t += 0.055 * fbm(wander, 5, 3, 31)
        colour = ramp(np.clip(t, 0, 1))
        top = smoothstep(0.50, 0.68, t)

        # blotches with a pale margin, and bars across the limbs
        b = fbm(wander, 3.6, 4, 40)
        along = np.where(z > 0.2, ax * 0.6 + y * 1.0 - z * 0.7, ax * 0.9 + z * 0.9)
        bars = np.sin(along * 27 + 1.5 * noise(p, 7, 8)) * 0.24
        b = b * (1 - limb) + (bars + 0.35 * b) * limb
        show = np.maximum(top, limb * smoothstep(0.34, 0.5, t))
        colour = mix(colour, rgb("#c5bd7c"), 0.32 * show * smoothstep(0.015, 0.07, b) * smoothstep(0.155, 0.10, b))
        colour = mix(colour, colour * rgb("#5f7f86") * 0.92, 0.80 * show * smoothstep(0.105, 0.150, b))

        # the pale line down the spine that the moons sit on
        width = 0.019 + 0.006 * noise(p, 14, 12)
        stripe = np.exp(-((x / width) ** 4)) * smoothstep(0.60, 0.40, z) * smoothstep(0.55, 0.70, y)
        colour = mix(colour, rgb("#e6cf8d"), 0.72 * stripe)

        # warmth: cheeks, armpits, and the edge of the belly
        cheek = np.exp(-(np.linalg.norm((q - [0.560, 0.700, 0.440]) * [1, 1.35, 1], axis=1) / 0.125) ** 2)
        colour = mix(colour, rgb("#dd7f4e"), 0.42 * cheek)
        glow = np.exp(-(((t - 0.36) / 0.10) ** 2))
        colour = mix(colour, rgb("#e08a55"), 0.20 * glow * (0.6 + 0.4 * noise(p, 9, 6)))

        # glands: copper, pricked with pores
        gland = smoothstep(0.020, -0.034, sculpt.part_glands(p) - 0.010)
        colour = mix(colour, rgb("#a9744a"), 0.40 * gland)

        # warts: russet embers on the dark skin, a dark ring round each
        dist, idx = self.warts.nearest(p, 2)
        w, ember, r = dist[:, 0], self.ember[idx[:, 0]], self.warts.radius[idx[:, 0]]
        dark_side = smoothstep(0.46, 0.66, t)
        ring = np.exp(-(((dist - 1.12) / 0.20) ** 2)).max(1)
        colour = colour * (1 - 0.17 * ring * (0.35 + 0.65 * dark_side))[:, None]
        lit = smoothstep(1.04, 0.50, w) * smoothstep(0.30, 0.45, ember) * (1 - 0.55 * gland)
        lit = lit * smoothstep(0.007, 0.014, r)
        russet = mix(np.tile(rgb("#b85a30"), (len(p), 1)), rgb("#e0964f"), smoothstep(0.55, 0.05, w) * 0.8)
        colour = mix(colour, russet, lit * (0.30 + 0.52 * dark_side))
        colour = mix(colour, colour * 1.22, smoothstep(0.9, 0.3, w) * (1 - lit) * 0.6)
        pore = smoothstep(0.24, 0.08, w) * smoothstep(0.008, 0.012, r)
        colour = colour * (1 - (0.30 + 0.25 * gland) * pore)[:, None]

        # stars
        night = smoothstep(0.62, 0.80, t) * (w > 1.15)
        colour = mix(colour, rgb("#f2ecca"), 0.78 * self.stars(p) * night)

        colour = mix(colour, rgb("#c08a4c"), 0.30 * self.specks(p) * smoothstep(0.42, 0.30, t))

        # grain
        cell, shade = self.pebbles(p)
        colour = colour * (0.90 + 0.10 * cell + 0.07 * (shade - 0.5))[:, None]

        # lips: a pale upper lip with soft bars, and a dark seam
        reach = smoothstep(0.72, 0.62, ax) * smoothstep(0.20, 0.30, z)
        upper = reach * smoothstep(0.004, 0.014, lip) * smoothstep(0.070, 0.045, lip)
        colour = mix(colour, rgb("#d8b877"), 0.50 * upper)
        teeth = smoothstep(0.35, 0.75, np.sin(np.arctan2(x, z - 0.05) * 15 + 0.6 * noise(p, 10, 4) + 1.57))
        colour = mix(colour, rgb("#5b5a3a"), 0.42 * upper * teeth)
        colour = mix(colour, rgb("#4a2a22"), 0.82 * reach * np.exp(-((lip / 0.0065) ** 2)))
        nostril = np.linalg.norm(q - np.array([0.078, 0.822, 0.735], np.float32), axis=1)
        colour = colour * (1 - 0.75 * smoothstep(0.025, 0.010, nostril))[:, None]
        drum = np.linalg.norm((q - [0.640, 0.806, 0.192]) * [0.6, 1.0, 1.15], axis=1)
        colour = mix(colour, rgb("#9c6a40"), 0.55 * smoothstep(0.050, 0.036, drum))

        # eyes: a lined socket
        eye = q - sculpt.EYE
        local = eye @ sculpt.eye_frame().T
        near = np.linalg.norm(eye, axis=1)
        edge = np.sqrt((local[:, 0] / 0.156) ** 2 + ((local[:, 1] + 0.004) / 0.132) ** 2)
        liner = smoothstep(1.13, 1.00, edge) * (local[:, 2] > 0) * smoothstep(0.26, 0.22, near)
        colour = mix(colour, rgb("#2a1c1a"), 0.80 * liner)
        gilt = np.exp(-(((edge - 1.20) / 0.055) ** 2)) * (local[:, 2] > 0) * smoothstep(0.27, 0.23, near)
        colour = mix(colour, rgb("#d9a24c"), 0.40 * gilt)
        rough = 0.60 - 0.10 * smoothstep(1.0, 0.5, w) + 0.05 * noise(p, 22, 15) - 0.08 * upper - 0.10 * liner

        # toes fade to a pale tip
        tips = np.array([(a, 0.036, c) for a, c in sculpt.FINGERS + sculpt.TOES], np.float32)
        toe = np.linalg.norm(q[:, None] - tips[None], axis=2).min(1)
        colour = mix(colour, rgb("#ecc58c"), 0.60 * smoothstep(0.065, 0.030, toe))

        # eyelids: a shade warmer than the brow, with a gilt free edge
        lid = part == LID
        if lid.any():
            e = local[lid]
            lat = np.degrees(np.arctan2(e[:, 1], np.hypot(e[:, 2], 0)))
            is_upper = lat > -5
            shade = np.where(is_upper, 0.80, 0.52) + 0.05 * noise(p[lid], 30, 3)
            c = mix(ramp(shade), rgb("#8f5a3a"), np.full(lid.sum(), 0.34, np.float32))
            free = np.where(is_upper, lat - UPPER_LID["start"], LOWER_LID["start"] - lat) + 8 * np.where(is_upper, 1, 0.4) * e[:, 0] / 0.17
            c = mix(c, rgb("#e2ae5a"), 0.80 * smoothstep(7.0, 3.5, free))
            c = mix(c, rgb("#33201b"), 0.85 * smoothstep(1.2, -1.0, free))
            c = c * (0.93 + 0.09 * np.sin(free * 1.15 + noise(p[lid], 25, 2)))[:, None]
            colour[lid], rough[lid] = c, 0.46
        inner = part == MOUTH
        if inner.any():
            deep = smoothstep(0.62, 0.22, z[inner])
            colour[inner] = mix(np.tile(rgb("#c25a62"), (inner.sum(), 1)), rgb("#3d101d"), deep)
            rough[inner] = 0.50
        return np.clip(colour, 0, 1).astype(np.float32), np.clip(rough, 0.05, 1).astype(np.float32)
