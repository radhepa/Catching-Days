"""Gibbous, sculpted as a signed distance field.

Units are arbitrary (the toad is about 1.5 wide). Axes follow glTF: +x is the
toad's left, +y is up, +z is the way he faces. Every form is symmetric, so the
part functions work on |x|; the warts and the paint break the symmetry later.
"""
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

WORK = Path(__file__).parent / "work"

# --- distance helpers -------------------------------------------------------


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def euler(rx=0.0, ry=0.0, rz=0.0):
    """Rotation matrix, degrees, applied x then y then z."""
    rx, ry, rz = np.radians([rx, ry, rz])
    cx, sx, cy, sy, cz, sz = np.cos(rx), np.sin(rx), np.cos(ry), np.sin(ry), np.cos(rz), np.sin(rz)
    mx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    my = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    mz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return (mz @ my @ mx).astype(np.float32)


def ellipsoid(p, c, r, rot=None):
    q = p - np.asarray(c, np.float32)
    if rot is not None:
        q = q @ rot  # the same as applying the inverse rotation
    r = np.asarray(r, np.float32)
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.linalg.norm(q / (r * r), axis=1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


def cone(p, a, b, r1, r2):
    """Capsule whose radius runs from r1 at a to r2 at b."""
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    ab, ap = b - a, p - a
    t = np.clip(ap @ ab / (ab @ ab), 0.0, 1.0)
    return np.linalg.norm(ap - t[:, None] * ab, axis=1) - (r1 + (r2 - r1) * t)


def mirror(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    return q


# --- landmarks (left side) --------------------------------------------------

EYE = np.array([0.400, 0.955, 0.405], np.float32)
EYE_R = 0.150
GAZE = np.array([0.40, 0.03, 0.92], np.float32)
GAZE /= np.linalg.norm(GAZE)

SHOULDER = np.array([0.52, 0.44, 0.24], np.float32)
ELBOW = np.array([0.700, 0.235, 0.33], np.float32)
WRIST = np.array([0.520, 0.092, 0.560], np.float32)

HIP = np.array([0.46, 0.30, -0.42], np.float32)
KNEE = np.array([0.82, 0.29, 0.02], np.float32)
ANKLE = np.array([0.72, 0.095, -0.24], np.float32)

# toes: (tip x, tip z) with the tips resting on the ground
FINGERS = [(0.335, 0.640), (0.385, 0.742), (0.500, 0.782), (0.618, 0.735)]
TOES = [(0.770, 0.200), (0.872, 0.268), (0.990, 0.262), (1.068, 0.150), (1.040, 0.020)]
PALM = np.array([0.495, 0.060, 0.605], np.float32)
SOLE = np.array([0.860, 0.060, 0.020], np.float32)

MOUTH_CORNER_X = 0.610


def mouth_height(x, z):
    """Height of the closed lip line above any point of the plan."""
    u = np.abs(x) / MOUTH_CORNER_X
    smile = 0.085 * u**3.2 - 0.012 * np.sin(np.pi * np.clip(u, 0, 1))
    lip = -0.016 * np.exp(-((x / 0.085) ** 2))  # the small point under the snout
    return 0.640 + smile + lip + 0.05 * (0.6 - np.clip(z, 0.2, 0.8))


# --- parts ------------------------------------------------------------------


def part_body(p):
    d = ellipsoid(p, (0, 0.420, -0.07), (0.710, 0.440, 0.630))
    d = smin(d, ellipsoid(p, (0, 0.540, -0.28), (0.560, 0.410, 0.470), euler(-12)), 0.18)
    d = smin(d, ellipsoid(p, (0, 0.375, 0.240), (0.590, 0.350, 0.400)), 0.16)
    # sit-bones: a flat belly on the ground
    return smax(d, 0.012 - p[:, 1], 0.05)


def part_head(p):
    q = mirror(p)
    d = ellipsoid(p, (0, 0.765, 0.215), (0.640, 0.250, 0.460), euler(6))
    d = smin(d, ellipsoid(p, (0, 0.715, 0.470), (0.505, 0.185, 0.290), euler(4)), 0.14)
    # jowls carry the corners of the mouth
    d = smin(d, ellipsoid(q, (0.490, 0.655, 0.290), (0.185, 0.160, 0.240)), 0.12)
    # chin: a soft shelf under the lip
    d = smin(d, ellipsoid(p, (0, 0.560, 0.420), (0.480, 0.135, 0.315)), 0.12)
    return d


def part_eyes(p):
    """Sockets that rise out of the skull, with a brow that shades the eye."""
    q = mirror(p)
    d = ellipsoid(q, EYE + np.array([-0.018, -0.010, -0.030]), (0.205, 0.196, 0.212))
    brow = ellipsoid(q, EYE + np.array([-0.045, 0.110, 0.010]), (0.165, 0.070, 0.165), euler(8, 24, 6))
    return smin(d, brow, 0.09)


def part_glands(p):
    """Parotoids: the long kidney-shaped glands that say toad, not frog."""
    q = mirror(p)
    return ellipsoid(q, (0.492, 0.862, -0.080), (0.140, 0.110, 0.250), euler(-19, 15, -34))


def part_arm(p):
    q = mirror(p)
    d = cone(q, SHOULDER, ELBOW, 0.190, 0.142)
    d = smin(d, cone(q, ELBOW, WRIST, 0.142, 0.100), 0.08)
    return d


def part_hand(p):
    q = mirror(p)
    d = ellipsoid(q, PALM, (0.122, 0.060, 0.100))
    for x, z in FINGERS:
        tip = np.array([x, 0.036, z], np.float32)
        root = PALM + (tip - PALM) * 0.35
        root[1] = 0.062
        d = smin(d, cone(q, root, tip, 0.050, 0.035), 0.030)
    return smax(d, 0.004 - q[:, 1], 0.012)


def part_leg(p):
    q = mirror(p)
    d = cone(q, HIP, KNEE, 0.250, 0.165)
    d = smin(d, ellipsoid(q, (0.650, 0.305, -0.200), (0.215, 0.225, 0.345), euler(0, 34, 0)), 0.17)
    d = smin(d, cone(q, KNEE - np.array([0, 0.09, 0.02]), ANKLE, 0.120, 0.090), 0.06)
    return smax(d, 0.012 - q[:, 1], 0.03)


def part_foot(p):
    q = mirror(p)
    d = cone(q, ANKLE, SOLE, 0.085, 0.062)
    d = smin(d, ellipsoid(q, SOLE + np.array([0.05, -0.005, 0.045]), (0.128, 0.052, 0.128)), 0.05)
    base = SOLE + np.array([0.02, 0.0, 0.02])
    for i, (x, z) in enumerate(TOES):
        tip = np.array([x, 0.034, z], np.float32)
        root = base + (tip - base) * 0.35
        root[1] = 0.056
        d = smin(d, cone(q, root, tip, 0.050, 0.034), 0.042)
    return smax(d, 0.004 - q[:, 1], 0.012)


PARTS = {
    "body": part_body,
    "head": part_head,
    "eyes": part_eyes,
    "glands": part_glands,
    "arm": part_arm,
    "hand": part_hand,
    "leg": part_leg,
    "foot": part_foot,
}


# --- the whole skin ---------------------------------------------------------


def eye_frame():
    """Axes of the left eye: side, up, gaze."""
    side = np.cross(np.array([0, 1, 0], np.float32), GAZE)
    side /= np.linalg.norm(side)
    return np.stack([side, np.cross(GAZE, side), GAZE]).astype(np.float32)


def carve_sockets(d, p):
    q = mirror(p) - EYE
    r = np.linalg.norm(q, axis=1)
    hollow = r - (EYE_R + 0.021)
    local = q @ eye_frame().T
    # almond opening: wider than tall, in front of the eye only
    cu = local[:, 0] / 0.156
    cv = (local[:, 1] + 0.004) / 0.132
    opening = (np.sqrt(cu * cu + cv * cv) - 1.0) * 0.132
    opening = np.maximum(opening, -local[:, 2])
    d = smax(d, -np.maximum(opening, r - 0.42), 0.022)
    return smax(d, -hollow, 0.010)


def base(p):
    """Smooth forms only, before the mouth crease, wrinkles and warts."""
    d = smin(part_body(p), part_head(p), 0.13)
    d = smin(d, part_eyes(p), 0.085)
    d = smin(d, part_glands(p), 0.036)
    d = smin(d, smin(part_arm(p), part_hand(p), 0.045), 0.070)
    d = smin(d, smin(part_leg(p), part_foot(p), 0.045), 0.055)
    return d


def crease(p):
    """Displacement (outwards) that shapes lips, nostrils, eardrum and folds."""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    ax = np.abs(x)
    f = y - mouth_height(x, z)
    along = smoothstep(MOUTH_CORNER_X + 0.045, MOUTH_CORNER_X - 0.055, ax) * smoothstep(0.10, 0.26, z)
    h = -0.016 * np.exp(-((f / 0.0085) ** 2)) * along
    h += 0.013 * np.exp(-(((f - 0.034) / 0.022) ** 2)) * along
    h += 0.016 * np.exp(-(((f + 0.036) / 0.026) ** 2)) * along
    # a dimple where the smile ends
    corner = np.stack([ax - 0.625, y - 0.735, z - 0.225], 1)
    h -= 0.018 * np.exp(-(np.linalg.norm(corner, axis=1) / 0.042) ** 2)
    # nostrils: a rim with a pit
    q = mirror(p)
    n = np.linalg.norm((q - np.array([0.078, 0.822, 0.735], np.float32)) * np.array([1.0, 1.15, 1.0]), axis=1)
    h += 0.010 * np.exp(-((n - 0.031) / 0.017) ** 2)
    h -= 0.030 * np.exp(-((n / 0.0170) ** 2))
    # eardrum behind and below the eye
    t = np.linalg.norm((q - np.array([0.640, 0.806, 0.192], np.float32)) * np.array([0.6, 1.0, 1.15]), axis=1)
    h += 0.008 * np.exp(-((t - 0.056) / 0.011) ** 2)
    h -= 0.009 * smoothstep(0.052, 0.036, t)
    # chin fold between throat and chest
    fold = y - (0.440 + 0.13 * (ax / 0.5) ** 2)
    h -= 0.011 * np.exp(-((fold / 0.024) ** 2)) * smoothstep(0.28, 0.42, z) * smoothstep(0.50, 0.28, ax)
    return h


def smooth_sdf(p):
    p = np.asarray(p, np.float32)
    return carve_sockets(base(p) - crease(p), p)


# --- moons and warts --------------------------------------------------------

# Seven phases down the spine, waxing from the brow to full at the top of the
# back and waning to the rump. Radius peaks at the full moon.
MOON_Z = np.array([0.420, 0.268, 0.098, -0.100, -0.302, -0.476, -0.612], np.float32)
MOON_R = np.array([0.037, 0.047, 0.059, 0.074, 0.061, 0.050, 0.040], np.float32)


def moons():
    """Centres and outward normals of the moons, found on the midline."""
    c = np.stack([np.zeros(7), np.full(7, 1.25), MOON_Z], 1).astype(np.float32)
    for _ in range(40):  # drop straight down to the skin
        c[:, 1] -= smooth_sdf(c) * 0.8
    return c, gradient(smooth_sdf, c, 0.02)


class Warts:
    """Raised domes scattered over the skin; `radius` and `height` per wart."""

    def __init__(self, centre, radius, height):
        self.centre, self.radius, self.height = centre, radius, height
        self.tree = cKDTree(centre)

    def nearest(self, p, k=3):
        dist, idx = self.tree.query(p, k=k, workers=-1)
        return dist.astype(np.float32) / self.radius[idx], idx

    def displacement(self, p):
        q, idx = self.nearest(p)
        a = self.height[idx]
        dome = np.maximum(1.0 - q * q, 0.0) ** 1.35
        moat = np.exp(-(((q - 1.12) / 0.17) ** 2)) * (q < 1.7)
        return (a * dome).max(1) - 0.16 * (a * moat).max(1) * (q.min(1) > 0.9)


_warts = None


def warts():
    global _warts
    if _warts is None:
        z = np.load(WORK / "warts.npz")
        _warts = Warts(z["centre"], z["radius"], z["height"])
    return _warts


def moon_setting(p):
    """A shallow seat with a raised rim, so each moon sits like a set stone."""
    centre, _ = moons_cached()
    h = np.zeros(len(p), np.float32)
    for c, r in zip(centre, MOON_R):
        q = np.linalg.norm(p - c, axis=1) / r
        h += 0.20 * r * np.exp(-(((q - 1.22) / 0.20) ** 2)) - 0.22 * r * smoothstep(1.05, 0.80, q)
    return h


_moons = None


def moons_cached():
    global _moons
    if _moons is None:
        _moons = moons()
    return _moons


def sdf(p):
    """The finished skin, warts and all."""
    p = np.asarray(p, np.float32)
    h = crease(p) + warts().displacement(p) + moon_setting(p)
    return carve_sockets(base(p) - h, p)


def in_chunks(fn, p, size=400_000):
    return np.concatenate([fn(p[i : i + size]) for i in range(0, len(p), size)])


def gradient(fn, p, eps=0.002):
    g = np.empty_like(p)
    for axis in range(3):
        step = np.zeros(3, np.float32)
        step[axis] = eps
        g[:, axis] = in_chunks(fn, p + step) - in_chunks(fn, p - step)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
