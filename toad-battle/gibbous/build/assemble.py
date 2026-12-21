"""Add everything the remesher cannot make (work/skin.npz): a mouth cut along
the lip line with a lining behind it, and two eyelids per eye."""
import numpy as np
from scipy.spatial import cKDTree

import sculpt
from sculpt import EYE, EYE_R, WORK

SKIN, LID, MOUTH = 0, 1, 2
MOUTH_END_Z = 0.285  # the lips part from here forward


def triangulate(v, q):
    """Split quads along their shorter diagonal."""
    a = np.linalg.norm(v[q[:, 0]] - v[q[:, 2]], axis=1) <= np.linalg.norm(v[q[:, 1]] - v[q[:, 3]], axis=1)
    one = np.where(a[:, None], q[:, [0, 1, 2]], q[:, [0, 1, 3]])
    two = np.where(a[:, None], q[:, [0, 2, 3]], q[:, [1, 2, 3]])
    return np.concatenate([one, two]).astype(np.int32)


def refine(v, f, region):
    """Halve every edge inside a region, for curves tighter than the quads."""
    verts, made, out = list(v), {}, []

    def middle(i, j):
        if not (region[i] and region[j]):
            return None
        key = (min(i, j), max(i, j))
        if key not in made:
            made[key] = len(verts)
            verts.append((v[i] + v[j]) / 2)
        return made[key]

    for a, b, c in f:
        m = [middle(a, b), middle(b, c), middle(c, a)]
        n = sum(k is not None for k in m)
        if n == 3:
            out += [(a, m[0], m[2]), (m[0], b, m[1]), (m[2], m[1], c), (m[0], m[1], m[2])]
        elif n == 1:  # two neighbours inside: the third corner is outside
            while m[0] is None:
                a, b, c, m = b, c, a, m[1:] + m[:1]
            out += [(a, m[0], c), (m[0], b, c)]
        else:
            out.append((a, b, c))
    v = np.array(verts, np.float32)
    new = v[len(region):]
    for _ in range(4):
        new -= sculpt.sdf(new)[:, None] * sculpt.gradient(sculpt.sdf, new, 0.003) * 0.8
    v[len(region):] = new
    return v, np.array(out, np.int32)


def lip_offset(v):
    return v[:, 1] - sculpt.mouth_height(v[:, 0], v[:, 2])


def cut_mouth(v, f):
    """Split triangles along the lip line, then unzip the line between the
    corners. Returns the mesh and the upper and lower lip vertices in order."""
    s = lip_offset(v)
    near = v[:, 2] > 0.16
    snap = near & (np.abs(s) < 0.0035)  # avoid slivers: pull close vertices on to the line
    v = v.copy()
    v[snap, 1] -= s[snap]
    s[snap] = 0.0

    verts, made, out = list(v), {}, []

    def crossing(i, j):
        if not (near[i] and near[j]) or s[i] * s[j] >= 0:
            return None
        key = (min(i, j), max(i, j))
        if key not in made:
            t = s[i] / (s[i] - s[j])
            made[key] = len(verts)
            verts.append(v[i] + (v[j] - v[i]) * t)
        return made[key]

    for a, b, c in f:
        cuts = [crossing(a, b), crossing(b, c), crossing(c, a)]
        n = sum(k is not None for k in cuts)
        if n == 0:
            out.append((a, b, c))
            continue
        while cuts[0] is None or (n == 2 and cuts[2] is None):  # rotate into a standard case
            a, b, c = b, c, a
            cuts = cuts[1:] + cuts[:1]
        if n == 1:
            m = cuts[0]
            out += [(a, m, c), (m, b, c)]
        else:  # edges ab and ca are cut
            m, k = cuts[0], cuts[2]
            out += [(a, m, k), (m, b, c), (m, c, k)]
    v = np.array(verts, np.float32)
    f = np.array(out, np.int32)

    online = np.zeros(len(v), bool)
    online[np.where(snap)[0]] = True
    online[list(made.values())] = True
    s = np.where(online, 0.0, lip_offset(v))
    side = np.sign(s[f].sum(1))

    # walk the line from corner to corner
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    e = np.unique(np.sort(e[online[e].all(1)], 1), axis=0)
    e = e[(v[e][:, :, 2] > MOUTH_END_Z).all(1)]
    # an edge belongs to the line only if the skin changes side across it
    owners = {}
    for t, tri in enumerate(f):
        for i in range(3):
            key = tuple(sorted((tri[i], tri[(i + 1) % 3])))
            owners.setdefault(key, []).append(side[t])
    links = {}
    for i, j in e:
        if set(owners[(i, j)]) == {1.0, -1.0}:
            links.setdefault(i, []).append(j)
            links.setdefault(j, []).append(i)
    ends = [i for i, n in links.items() if len(n) == 1]
    start = min(ends, key=lambda i: v[i, 0])
    path, prev = [start], None
    while True:
        step = [j for j in links[path[-1]] if j != prev]
        if not step:
            break
        prev = path[-1]
        path.append(step[0])
    path = np.array(path)

    # lower-lip triangles get their own copies of the inner line vertices
    copy = {i: len(v) + k for k, i in enumerate(path[1:-1])}
    v = np.concatenate([v, v[path[1:-1]]])
    for t in np.where(side < 0)[0]:
        f[t] = [copy.get(i, i) for i in f[t]]
    lower = np.array([copy.get(i, i) for i in path])
    return v, f, path, lower


def mouth_lining(v, upper, lower, rows=9):
    """Two sheets that start at the lips and meet deep in the throat."""
    lip = v[upper]
    u = np.clip(np.abs(lip[:, 0]) / np.abs(lip[[0, -1], 0]).mean(), 0, 1)
    back = np.stack([lip[:, 0] * 0.62, 0.645 + 0.05 * u**2, 0.10 + 0.10 * u**2], 1)
    s = np.linspace(0, 1, rows)[:, None, None]
    sheet = lip[None] + (back - lip)[None] * s
    room = (np.sin(np.pi * s[..., 0] ** 0.75) * (1 - u[None] ** 4)).astype(np.float32)
    verts, faces = [], []
    n = len(lip)
    for edge, amount, flip in ((upper, 0.085, True), (lower, -0.070, False)):
        pts = sheet.copy()
        pts[..., 1] += amount * room
        first = len(v) + sum(len(x) for x in verts)
        verts.append(pts[1:].reshape(-1, 3))
        idx = np.concatenate([edge[None], first + np.arange((rows - 1) * n).reshape(rows - 1, n)])
        a, b, c, d = idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]
        quad = np.stack([a, b, c, d], -1).reshape(-1, 4)
        if flip:
            quad = quad[:, ::-1]
        faces.append(np.concatenate([quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]]))
    return np.concatenate(verts).astype(np.float32), np.concatenate(faces).astype(np.int32)


def eyelid(side, start, end, roll, r_in, r_out, cols=30, rows=12):
    """A visor: a wedge of spherical shell that turns about the eye's side axis.

    start and end are angles from the gaze towards the top of the eye; start is
    the free edge, which gets a rounded rim."""
    frame = sculpt.eye_frame()
    c, s = np.cos(np.radians(roll)), np.sin(np.radians(roll))
    frame = np.stack([c * frame[0] + s * frame[1], -s * frame[0] + c * frame[1], frame[2]])
    lon = np.linspace(-84, 84, cols)
    sweep = np.sign(end - start)
    mid, half = (r_in + r_out) / 2, (r_out - r_in) / 2
    rim = np.degrees(half / mid)
    profile = [(start + sweep * rim * (1 - np.cos(a)), mid + half * np.sin(a) * 1.0)
               for a in np.linspace(-np.pi / 2, np.pi / 2, 7)]
    profile += [(t, r_out) for t in np.linspace(start + sweep * rim, end, rows)[1:]]
    pts = []
    for lat, r in profile:
        la, lo = np.radians(lat), np.radians(lon)
        ring = np.stack([np.sin(lo), np.cos(lo) * np.sin(la), np.cos(lo) * np.cos(la)], 1) * r
        pts.append(ring @ frame)
    pts = np.array(pts, np.float32) + EYE
    n = len(profile)
    idx = np.arange(n * cols).reshape(n, cols)
    a, b, c, d = idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]
    f = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
    if sweep < 0:
        f = f[:, ::-1]
    p = pts.reshape(-1, 3)
    if side < 0:
        p = p * np.array([-1, 1, 1], np.float32)
        f = f[:, ::-1]
    return p.astype(np.float32), f.astype(np.int32)


# free-edge angle, hidden-edge angle, roll of the sleepy, contented default
UPPER_LID = dict(start=21.0, end=150.0, roll=-8.0)
LOWER_LID = dict(start=-36.0, end=-140.0, roll=-3.0)


def main():
    d = np.load(WORK / "quads.npz")
    v, f = d["v"], triangulate(d["v"], d["q"])
    tips = np.array([(x, 0.036, z) for x, z in sculpt.FINGERS + sculpt.TOES], np.float32)
    v, f = refine(v, f, cKDTree(tips).query(sculpt.mirror(v))[0] < 0.085)
    v, f, upper, lower = cut_mouth(v, f)
    part = [np.full(len(v), SKIN)]
    group = [np.full(len(v), -1)]  # 0..3 marks the four lids
    lv, lf = mouth_lining(v, upper, lower)
    sheets = np.repeat([4, 5], len(lv) // 2)
    v, f = np.concatenate([v, lv]), np.concatenate([f, lf])
    part.append(np.full(len(lv), MOUTH))
    group.append(sheets)
    k = 0
    for side in (1, -1):
        for lid, r_out in ((UPPER_LID, 0.0175), (LOWER_LID, 0.0145)):
            p, t = eyelid(side, r_in=EYE_R + 0.004, r_out=EYE_R + r_out, **lid)
            f = np.concatenate([f, t + len(v)])
            v = np.concatenate([v, p])
            part.append(np.full(len(p), LID))
            group.append(np.full(len(p), k))
            k += 1
    np.savez(WORK / "skin.npz", v=v, f=f, part=np.concatenate(part), group=np.concatenate(group),
             upper=upper, lower=lower)
    corner = v[upper[[0, -1]]].round(3).tolist()
    print(f"{len(v)} vertices, {len(f)} triangles, lip line of {len(upper)} vertices, corners {corner}")
    inside = sculpt.sdf(lv).max()
    print(f"mouth lining stays {-inside:.3f} inside the skin at its closest")


if __name__ == "__main__":
    main()
