"""Scatter warts over the smooth skin (work/warts.npz).

Placement follows a real toad: two loose rows of large warts beside the spine,
smaller ones down the flanks and limbs, a few on the cheeks, none on the belly,
lips, eyes or the moon row. The left and right sides are different on purpose.
"""
import numpy as np
from scipy.spatial import cKDTree

import sculpt
from sculpt import WORK, smoothstep


def surface_samples(v, f, n, rng):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    cross = np.cross(b - a, c - a)
    area = np.linalg.norm(cross, axis=1)
    tri = rng.choice(len(f), n, p=area / area.sum())
    r1, r2 = np.sqrt(rng.random(n))[:, None], rng.random(n)[:, None]
    p = (1 - r1) * a[tri] + r1 * (1 - r2) * b[tri] + r1 * r2 * c[tri]
    return p.astype(np.float32), (cross[tri] / area[tri][:, None]).astype(np.float32)


def allowed(p, n):
    """1 where warts may grow, 0 where the skin stays clean."""
    ax, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    m = smoothstep(-0.25, 0.15, n[:, 1] + 0.9 * (y - 0.42))  # not underneath
    q = sculpt.mirror(p)
    m *= smoothstep(0.205, 0.245, np.linalg.norm(q - sculpt.EYE, axis=1))
    lip = y - sculpt.mouth_height(p[:, 0], z)
    m *= np.where((z > 0.15) & (y > 0.52), smoothstep(0.045, 0.080, lip), 1.0)
    chest = smoothstep(0.62, 0.50, ax) * smoothstep(0.05, 0.15, z) * (y < 0.56)
    m *= 1.0 - chest
    m *= smoothstep(0.060, 0.085, np.linalg.norm(q - [0.078, 0.822, 0.735], axis=1))
    m *= smoothstep(0.075, 0.095, np.linalg.norm(q - [0.640, 0.806, 0.192], axis=1))
    m *= smoothstep(0.075, 0.105, np.where(z < 0.52, ax, 1.0) * np.where(y > 0.5, 0.92, 9.0))
    m *= smoothstep(0.05, 0.12, y)
    return m


def main(seed=28):
    rng = np.random.default_rng(seed)
    d = np.load(WORK / "smooth.npz")
    p, n = surface_samples(d["v"], d["f"], 90_000, rng)
    keep = rng.random(len(p)) < allowed(p, n)
    p, n = p[keep], n[keep]
    ax, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]

    back = smoothstep(0.20, 0.0, z) * smoothstep(0.55, 0.75, y)
    row = np.exp(-(((ax - 0.235) / 0.060) ** 2)) * back
    gland = sculpt.part_glands(p) < 0.02
    flank = smoothstep(0.30, 0.0, z) * (1 - back)
    size = 0.0125 + 0.010 * flank + 0.013 * back + 0.024 * row
    size *= np.exp(rng.normal(0, 0.26, len(p)))
    size = np.where(gland, 0.012 * np.exp(rng.normal(0, 0.15, len(p))), size)
    size = np.clip(size, 0.0085, 0.056).astype(np.float32)
    face = smoothstep(0.25, 0.45, z) * (y > 0.6)
    limb = smoothstep(0.50, 0.40, y) * smoothstep(0.15, 0.30, z)
    size *= 1 - 0.18 * face - 0.30 * limb
    # loose clusters with calm skin between them
    calm = 0.5 + 0.5 * np.sin(p[:, 0] * 9 + 1.3) * np.sin(p[:, 1] * 11 + 0.4) * np.sin(p[:, 2] * 8 + 2.1)
    gap = np.where(gland, 1.30, 1.75 + 1.5 * rng.random(len(p)) + 1.5 * calm + 0.8 * face + 1.2 * limb)

    order = np.argsort(-size * (0.8 + 0.4 * rng.random(len(p))))
    near = cKDTree(p).query_ball_point(p, 0.62 * (size + 0.056) * gap, workers=-1)
    taken = np.zeros(len(p), bool)
    for i in order:
        js = [j for j in near[i] if taken[j]]
        if js:
            dist = np.linalg.norm(p[js] - p[i], axis=1)
            if (dist < 0.62 * (size[js] + size[i]) * gap[i]).any():
                continue
        taken[i] = True
    c, r = p[taken], size[taken]
    height = r * np.where(gland[taken], 0.30, 0.50) * (0.85 + 0.3 * rng.random(len(c)))
    np.savez(WORK / "warts.npz", centre=c, radius=r, height=height.astype(np.float32))
    print(f"{len(c)} warts, radius {r.min():.3f} to {r.max():.3f}")


if __name__ == "__main__":
    main()
