"""Paint the unwrapped skin: colour, normal and roughness/occlusion maps."""
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates

import sculpt
from assemble import LID, MOUTH, SKIN
from paint import Skin
from sculpt import WORK


def load():
    d, m = np.load(WORK / "skin.npz"), np.load(WORK / "uv.npz")
    src = m["source"]
    return d["v"][src], m["f"], m["uv"], d["part"][src], src


def vertex_frames(v, f, uv, part, src):
    """Normals from the sculpt itself, and tangents that follow the unwrap."""
    e1, e2 = v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]
    face = np.cross(e1, e2)
    n = np.zeros((src.max() + 1, 3))
    for i in range(3):
        np.add.at(n, src[f[:, i]], face)
    n = n[src].astype(np.float32)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    on = part == SKIN
    if on.any():
        n[on] = sculpt.gradient(sculpt.sdf, v[on], 0.004)
    a, b = uv[f[:, 1]] - uv[f[:, 0]], uv[f[:, 2]] - uv[f[:, 0]]
    det = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]
    safe = np.where(np.abs(det) < 1e-14, 1e-14, det)[:, None]
    du = (e1 * b[:, 1:2] - e2 * a[:, 1:2]) / safe
    dv = (e2 * a[:, 0:1] - e1 * b[:, 0:1]) / safe
    t, s = np.zeros_like(v), np.zeros_like(v)
    area = np.linalg.norm(face, axis=1, keepdims=True)
    unit = lambda w: w / np.maximum(np.linalg.norm(w, axis=1, keepdims=True), 1e-12)
    for i in range(3):
        np.add.at(t, f[:, i], unit(du) * area)
        np.add.at(s, f[:, i], unit(dv) * area)
    t = unit(t - n * (t * n).sum(1, keepdims=True))
    lost = np.linalg.norm(t, axis=1) < 0.5  # slivers with no usable unwrap: any tangent will do
    t[lost] = unit(np.cross(n[lost], np.where(np.abs(n[lost, 1:2]) < 0.9, [[0, 1, 0]], [[1, 0, 0]])))
    w = np.where((np.cross(n, t) * s).sum(1) < 0, -1.0, 1.0)
    return n, np.concatenate([t, w[:, None]], 1).astype(np.float32), du, dv


def rasterise(uv, f, size):
    """Triangle index and barycentrics of every covered texel (row 0 is v = 0)."""
    tri = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 2), np.float32)
    px = uv * size - 0.5
    for k, (i, j, l) in enumerate(f):
        p0, p1, p2 = px[i], px[j], px[l]
        x0, y0 = np.floor(np.minimum(np.minimum(p0, p1), p2)).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(p0, p1), p2)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, size - 1), min(y1, size - 1)
        d = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0])
        if abs(d) < 1e-9 or x1 < x0 or y1 < y0:
            continue
        gx, gy = np.arange(x0, x1 + 1) - p0[0], (np.arange(y0, y1 + 1) - p0[1])[:, None]
        b1 = (gx * (p2[1] - p0[1]) - gy * (p2[0] - p0[0])) / d
        b2 = (gy * (p1[0] - p0[0]) - gx * (p1[1] - p0[1])) / d
        hit = (b1 >= -1e-3) & (b2 >= -1e-3) & (b1 + b2 <= 1.001)
        block = tri[y0 : y1 + 1, x0 : x1 + 1]
        block[hit] = k
        bary[y0 : y1 + 1, x0 : x1 + 1][hit] = np.stack([b1, b2], -1)[hit]
    return tri, bary


_skin = None


def shade(job):
    """Everything that depends on the sculpt, for one batch of texels."""
    global _skin
    if _skin is None:
        _skin = Skin()
    p, n, part = job
    on = part == SKIN
    surf = p.copy()
    normal, soft = n.copy(), n.copy()
    if on.any():
        s = surf[on]
        for _ in range(2):
            s -= sculpt.sdf(s)[:, None] * n[on]
        surf[on] = s
        normal[on] = sculpt.gradient(sculpt.sdf, s, 0.0015)
        soft[on] = sculpt.gradient(sculpt.base, s, 0.02)
    colour, rough = _skin(surf, soft, part)
    return normal, colour, rough, _skin.height(surf, part)


def bleed(img, covered):
    """Grow the charts outwards so mipmaps never pick up the background."""
    i = distance_transform_edt(~covered, return_distances=False, return_indices=True)
    return img[i[0], i[1]]


def main(size=3072):
    v, f, uv, part, src = load()
    n, t, du, dv = vertex_frames(v, f, uv, part, src)
    np.savez(WORK / "frames.npz", normal=n, tangent=t)
    tri, bary = rasterise(uv, f, size)
    covered = tri >= 0
    k, b = tri[covered], bary[covered]
    b = np.concatenate([1 - b.sum(1, keepdims=True), b], 1).astype(np.float32)
    lerp = lambda a: np.einsum("ij,ijk->ik", b, a[f[k]]).astype(np.float32)
    p, nn, tt = lerp(v), lerp(n), lerp(t[:, :3])
    bb = lerp(np.cross(n, t[:, :3]) * t[:, 3:])
    unit = lambda w: w / np.maximum(np.linalg.norm(w, axis=1, keepdims=True), 1e-9)
    nn, tt, bb = unit(nn), unit(tt), unit(bb)
    pp = part[f[k]].max(1)
    print(f"{len(p) / 1e6:.1f}M texels", flush=True)

    jobs = [(p[i : i + 120_000], nn[i : i + 120_000], pp[i : i + 120_000]) for i in range(0, len(p), 120_000)]
    with Pool(4) as pool:
        normal, colour, rough, height = map(np.concatenate, zip(*pool.imap(shade, jobs)))

    # fine relief: slope of the height map, carried back into 3D
    h = np.zeros((size, size), np.float32)
    h[covered] = height
    h = bleed(h, covered)
    hu = ((np.roll(h, -1, 1) - np.roll(h, 1, 1)) * size / 2)[covered][:, None]
    hv = ((np.roll(h, -1, 0) - np.roll(h, 1, 0)) * size / 2)[covered][:, None]
    a, c = du[k], dv[k]
    g = np.cross(a, c)
    g2 = np.maximum((g * g).sum(1, keepdims=True), 1e-12)
    slope = (hu * np.cross(c, g) + hv * np.cross(g, a)) / g2
    normal = unit(normal - np.clip(slope, -0.9, 0.9))

    # solve for tangent-space components in the viewer's (non-orthogonal) frame
    frame = np.stack([tt, bb, nn], 2)
    local = unit(np.linalg.solve(frame + 1e-6 * np.eye(3), normal[..., None])[..., 0])

    ao = np.load(WORK / "ao.npy")
    rows, cols = np.nonzero(covered)
    at = (np.stack([rows, cols]) + 0.5) / size * ao.shape[0] - 0.5
    ao = np.clip(map_coordinates(ao, at, order=1, mode="nearest"), 0, 1)
    ao = np.where(pp == LID, 0.70 + 0.30 * ao, ao)  # the lids are baked half hidden in their sockets
    ao = np.where(pp == MOUTH, 0.25 + 0.65 * smooth(np.clip((p[:, 2] - 0.15) / 0.5, 0, 1)), ao)  # and the mouth shut
    colour = colour * (0.62 + 0.38 * smooth(ao))[:, None]

    def save(name, values, quality):
        img = np.zeros((size, size, 3), np.float32)
        img[covered] = values
        img = bleed(img, covered)
        out = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
        out.save(WORK / f"{name}.webp", quality=quality, method=4)
        print(name, (WORK / f"{name}.webp").stat().st_size // 1024, "KB", flush=True)

    save("colour", colour, 88)
    save("normal", local * 0.5 + 0.5, 90)
    save("orm", np.stack([ao, rough, np.zeros_like(ao)], 1), 80)


def smooth(x):
    return x * x * (3 - 2 * x)


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 3072)
