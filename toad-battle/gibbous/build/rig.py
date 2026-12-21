"""Skeleton, skin weights and morph shapes."""
import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.spatial import cKDTree

import sculpt
from assemble import LID, MOUTH, SKIN
from sculpt import ANKLE, ELBOW, EYE, HIP, KNEE, SHOULDER, WORK, WRIST, smoothstep

HINGE = np.array([0, 0.765, 0.300], np.float32)
TONGUE = np.array([[0, 0.500, 0.385], [0, 0.562, 0.475], [0, 0.600, 0.570]], np.float32)  # rooted under the mouth floor
MIRROR = np.array([-1, 1, 1], np.float32)

# name, parent, position. Limbs hang from the root because the animation
# places them itself, so squashing the body never shears an arm.
BONES = [("root", None, (0, 0, 0)), ("body", "root", (0, 0.36, -0.10)), ("head", "body", (0, 0.66, 0.06)),
         ("jaw", "head", HINGE), ("tongue0", "jaw", TONGUE[0]), ("tongue1", "tongue0", TONGUE[1]),
         ("tongue2", "tongue1", TONGUE[2])]
for tag, side in (("L", 1), ("R", -1)):
    m = np.array([side, 1, 1], np.float32)
    BONES += [(f"eye.{tag}", "head", EYE * m), (f"lidUp.{tag}", "head", EYE * m), (f"lidLow.{tag}", "head", EYE * m),
              (f"arm.{tag}", "root", SHOULDER * m), (f"forearm.{tag}", f"arm.{tag}", ELBOW * m),
              (f"hand.{tag}", f"forearm.{tag}", WRIST * m),
              (f"thigh.{tag}", "root", HIP * m), (f"shin.{tag}", f"thigh.{tag}", KNEE * m),
              (f"foot.{tag}", f"shin.{tag}", ANKLE * m)]
INDEX = {b[0]: i for i, b in enumerate(BONES)}
REST = np.array([b[2] for b in BONES], np.float32)
PARENT = [None if b[1] is None else INDEX[b[1]] for b in BONES]


def head_share(p):
    return smoothstep(-0.17, 0.17, (p[:, 1] - 0.60) * 0.74 + (p[:, 2] - 0.02) * 0.67)


def chain(q, a, b, c, soft=0.075):
    """Shares of upper bone, lower bone and extremity along a bent limb."""
    ab, bc = b - a, c - b
    t = (q - b) @ (ab / np.linalg.norm(ab) + bc / np.linalg.norm(bc)) / 2
    lower = smoothstep(-soft, soft, t)
    end = smoothstep(-soft * 0.8, soft * 0.5, (q - c) @ (bc / np.linalg.norm(bc)))
    return 1 - lower, lower * (1 - end), lower * end


def weights():
    d = np.load(WORK / "skin.npz")
    v, f, part, group, upper, lower = (d[k] for k in ("v", "f", "part", "group", "upper", "lower"))
    w = np.zeros((len(v), len(BONES)), np.float32)
    skin = np.where(part == SKIN)[0]
    p = v[skin]
    q = sculpt.mirror(p)
    side = np.where(p[:, 0] >= 0, 0, 1)

    core = np.minimum(np.minimum(sculpt.part_body(p), sculpt.part_head(p)), sculpt.part_glands(p))
    arm = np.minimum(sculpt.part_arm(p), sculpt.part_hand(p))
    leg = np.minimum(sculpt.part_leg(p), sculpt.part_foot(p))
    foot = smoothstep(0.03, -0.03, sculpt.part_foot(p) - np.minimum(sculpt.part_leg(p), 0.2))
    pick = smoothstep(-0.03, 0.03, leg - arm)
    w_arm = smoothstep(-0.03, 0.10, core - arm) * pick
    w_leg = smoothstep(-0.03, 0.10, core - leg) * (1 - pick)
    a = chain(q, SHOULDER, ELBOW, WRIST)
    l0, l1, _ = chain(q, HIP, KNEE, ANKLE)
    shares = {"arm": w_arm * a[0], "forearm": w_arm * a[1], "hand": w_arm * a[2],
              "thigh": w_leg * (1 - foot) * l0, "shin": w_leg * (1 - foot) * l1, "foot": w_leg * foot}
    for name, s in shares.items():
        for k, tag in enumerate("LR"):
            w[skin, INDEX[f"{name}.{tag}"]] = s * (side == k)
    trunk = 1 - w_arm - w_leg
    h = head_share(p)
    w[skin, INDEX["head"]] = trunk * h
    w[skin, INDEX["body"]] = trunk * (1 - h)

    # soften, treating the two lips as one surface
    weld = np.arange(len(v))
    weld[lower] = upper
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    e = weld[e[(part[e] == SKIN).all(1)]]
    e = np.concatenate([e, e[:, ::-1]])
    adj = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v),) * 2).tocsr()
    adj.data[:] = 1
    degree = np.asarray(adj.sum(1)).ravel()
    adj = diags(1 / np.maximum(degree, 1)) @ adj
    live = degree > 0
    for _ in range(12):
        w[live] = 0.5 * w[live] + 0.5 * (adj @ w)[live]
    w[lower] = w[upper]

    # the jaw takes over below the lip line, fading down the throat
    lip = p[:, 1] - sculpt.mouth_height(p[:, 0], p[:, 2])
    below = (lip < 0) & (p[:, 2] > 0.16)
    below &= ~np.isin(skin, upper)
    below |= np.isin(skin, lower[1:-1])
    dist, _ = cKDTree(v[upper]).query(p)
    jaw = np.where(below, smoothstep(0.27, 0.05, dist), 0).astype(np.float32)
    w[skin] *= (1 - jaw)[:, None]
    w[skin, INDEX["jaw"]] += jaw

    for k, name in enumerate(("lidUp.L", "lidLow.L", "lidUp.R", "lidLow.R")):
        w[(part == LID) & (group == k), INDEX[name]] = 1
    roof, floor = (part == MOUTH) & (group == 4), (part == MOUTH) & (group == 5)
    w[roof, INDEX["head"]] = 1
    depth = np.repeat(np.arange(1, 9), floor.sum() // 8) / 8
    w[floor, INDEX["head"]] = smoothstep(0.45, 1.0, depth)
    w[floor, INDEX["jaw"]] = 1 - smoothstep(0.45, 1.0, depth)

    top = np.argsort(-w, axis=1)[:, :4]
    vals = np.take_along_axis(w, top, 1)
    vals /= vals.sum(1, keepdims=True)
    return top.astype(np.uint8), vals


# --- morph shapes: displacement of a rest-pose point ------------------------


def bell(d, r):
    return np.maximum(1 - (d / r) ** 2, 0) ** 2


def morph_breathe(p, n):
    ax, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    m = smoothstep(0.25, 0.55, ax) * smoothstep(0.16, 0.35, y) * smoothstep(0.86, 0.66, y)
    m = m * smoothstep(0.22, 0.0, z) * smoothstep(-0.85, -0.45, z)
    chest = bell(np.linalg.norm(p - [0, 0.34, 0.60], axis=1), 0.34)
    return n * (0.030 * m + 0.018 * chest)[:, None]


def morph_croak(p, n):
    lip = p[:, 1] - sculpt.mouth_height(p[:, 0], p[:, 2])
    d = np.linalg.norm((p - [0, 0.455, 0.640]) * [0.86, 1.0, 0.8], axis=1)
    m = bell(d, 0.40) ** 0.62 * smoothstep(-0.018, -0.105, lip) * smoothstep(0.20, 0.38, p[:, 2])
    away = p - np.array([0, 0.475, 0.34], np.float32)
    away /= np.linalg.norm(away, axis=1, keepdims=True)
    return away * (0.235 * m)[:, None]


def morph_smile(p, n):
    q = sculpt.mirror(p)
    m = bell(np.linalg.norm((q - [0.640, 0.750, 0.360]) * [0.8, 1.0, 0.9], axis=1), 0.24)
    cheek = bell(np.linalg.norm(q - [0.580, 0.800, 0.440], axis=1), 0.17)
    sign = np.sign(p[:, 0])
    return np.stack([sign * 0.012 * m, 0.046 * m, -0.006 * m], 1) + n * (0.018 * cheek)[:, None]


def morph_gulp(p, n):
    throat = bell(np.linalg.norm((p - [0, 0.470, 0.655]) * [0.8, 1.3, 1], axis=1), 0.27)
    lip = p[:, 1] - sculpt.mouth_height(p[:, 0], p[:, 2])
    return n * (0.075 * throat * smoothstep(-0.02, -0.09, lip))[:, None]


MORPHS = {"Breathe": morph_breathe, "Croak": morph_croak, "Smile": morph_smile, "Gulp": morph_gulp}
