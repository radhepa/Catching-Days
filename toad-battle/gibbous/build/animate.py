"""Gibbous's performances, sampled at 30 frames a second.

Each clip is a function of time that fills in a Pose. Hands and feet are placed
in the world and the limbs are solved to reach them, so they stay planted while
the body breathes, leans and squashes."""
import numpy as np

import sculpt
from rig import BONES, HINGE, INDEX, MIRROR, REST, TONGUE

FPS = 30


def ease(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return float(t * t * (3 - 2 * t))


def pulse(t, start, rise, hold, fall):
    return ease(start, start + rise, t) * (1 - ease(start + rise + hold, start + rise + hold + fall, t))


def quat(axis, degrees):
    a = np.radians(degrees) / 2
    v = np.asarray(axis, float)
    return np.append(v / np.linalg.norm(v) * np.sin(a), np.cos(a))


def mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])


def turn(yaw=0, pitch=0, roll=0):
    """Yaw to his left, pitch up, roll to his left ear, in degrees."""
    return mul(mul(quat((0, 1, 0), yaw), quat((1, 0, 0), -pitch)), quat((0, 0, 1), -roll))


def matrix(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def from_matrix(m):
    q = np.empty(4)
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2
        q[:] = (m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4
    else:
        i = int(np.argmax(np.diag(m)))
        j, k = (i + 1) % 3, (i + 2) % 3
        s = np.sqrt(1 + m[i, i] - m[j, j] - m[k, k]) * 2
        q[i], q[j], q[k], q[3] = s / 4, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s, (m[k, j] - m[j, k]) / s
    return q / np.linalg.norm(q)


class Pose:
    def __init__(self):
        self.body_at, self.body_turn, self.body_scale = np.zeros(3), turn(), np.ones(3)
        self.head_turn, self.jaw = turn(), 0.0
        self.look = {"L": [-7.0, 0.0], "R": [7.0, 0.0]}  # yaw, pitch: a touch cross-eyed reads as a gaze
        self.sink = 0.0  # toads push their eyes down to swallow
        self.lid_up, self.lid_low = {"L": 0.0, "R": 0.0}, {"L": 0.0, "R": 0.0}
        self.limb = {k: [np.zeros(3), turn()] for k in ("hand.L", "hand.R", "foot.L", "foot.R")}
        self.reach, self.stick = None, 0.0  # tongue tip in the world
        self.day_at, self.day_scale, self.day_spin = np.array([0, 1.0, 1.0]), 0.0001, 0.0
        self.moon = np.full(7, 0.0001)
        self.morph = {"Breathe": 0.0, "Croak": 0.0, "Smile": 0.0, "Gulp": 0.0}

    def gaze(self, yaw, pitch=0.0):
        self.look = {"L": [yaw - 7.0, pitch], "R": [yaw + 7.0, pitch]}

    def blink(self, amount):
        for s in "LR":
            self.lid_up[s] += -45 * amount
            self.lid_low[s] += 9 * amount


BASIS = {n: np.eye(3) for n in ("arm", "thigh")}


def frame_of(direction, pole):
    d = direction / np.linalg.norm(direction)
    p = pole - d * (pole @ d)
    p /= np.linalg.norm(p)
    return np.stack([d, p, np.cross(d, p)], 1)


def solve(pose):
    """Pose -> local translation, rotation and scale of every bone, plus extras."""
    n = len(BONES)
    T = np.array([REST[i] - (0 if b[1] is None else REST[INDEX[b[1]]]) for i, b in enumerate(BONES)], float)
    R = np.tile([0.0, 0, 0, 1], (n, 1))
    S = np.ones((n, 3))
    b, h, j = INDEX["body"], INDEX["head"], INDEX["jaw"]
    T[b] += pose.body_at
    R[b], S[b] = pose.body_turn, pose.body_scale
    R[h] = pose.head_turn
    R[j] = quat((1, 0, 0), pose.jaw)

    body = lambda p: T[b] + matrix(R[b]) @ (S[b] * (p - REST[b]))
    head_m = matrix(R[b]) @ np.diag(S[b]) @ matrix(R[h])
    head = lambda p: body(REST[h] + matrix(R[h]) @ (p - REST[h]))

    for s, sign in (("L", 1), ("R", -1)):
        e = INDEX[f"eye.{s}"]
        yaw, pitch = pose.look[s]
        R[e] = turn(yaw, pitch)
        T[e] = T[e] - np.array([0, 0.040, 0.012]) * pose.sink
        side = sculpt.eye_frame()[0] * [1, sign, sign]
        # each lid turns about the axis it was modelled on; positive opens upwards
        R[INDEX[f"lidUp.{s}"]] = quat(side, -pose.lid_up[s])
        R[INDEX[f"lidLow.{s}"]] = quat(side, -pose.lid_low[s])

        for upper, lower, end in (("arm", "forearm", "hand"), ("thigh", "shin", "foot")):
            u, l, x = (INDEX[f"{k}.{s}"] for k in (upper, lower, end))
            shift, spin = pose.limb[f"{end}.{s}"]
            hip, goal = body(REST[u]), REST[x] + shift
            l1, l2 = np.linalg.norm(REST[l] - REST[u]), np.linalg.norm(REST[x] - REST[l])
            d = goal - hip
            dist = np.clip(np.linalg.norm(d), abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3)
            rest_d = REST[x] - REST[u]
            rest_pole = REST[l] - REST[u]
            pole = matrix(R[b]) @ rest_pole
            f = frame_of(d, pole)
            a = (l1**2 - l2**2 + dist**2) / (2 * dist)
            bend = np.sqrt(max(l1**2 - a**2, 0))
            knee = hip + f[:, 0] * a + f[:, 1] * bend
            tip = hip + f[:, 0] * dist
            rest_n = frame_of(rest_d, rest_pole)[:, 2]
            ru = frame_of(knee - hip, f[:, 2]) @ frame_of(REST[l] - REST[u], rest_n).T
            rl = frame_of(tip - knee, f[:, 2]) @ frame_of(REST[x] - REST[l], rest_n).T
            T[u], R[u] = hip, from_matrix(ru)
            R[l] = from_matrix(ru.T @ rl)
            R[x] = from_matrix(rl.T @ matrix(spin))

    if pose.reach is not None and pose.stick > 0:
        # aim and stretch the tongue in jaw space
        jaw_m = head_m @ matrix(R[j])
        root = head(HINGE + matrix(R[j]) @ (TONGUE[0] - HINGE))
        local = np.linalg.solve(jaw_m, pose.reach - root)
        k = pose.stick
        t0, t1, t2 = (INDEX[f"tongue{i}"] for i in range(3))
        rest = TONGUE[2] - TONGUE[0]
        tip = rest * (1 - k) + (local - np.array([0, 0, 0.03])) * k
        d = tip / np.linalg.norm(tip)
        q = from_matrix(frame_of(d, np.array([0, 1.0, 0])) @ frame_of(np.array([0, 0, 1.0]), np.array([0, 1.0, 0])).T)
        reach = np.linalg.norm(tip)
        R[t0] = q
        T[t1] = np.array([0, 0.03 * k, reach * 0.55 * k + (TONGUE[1] - TONGUE[0])[2] * (1 - k)])
        T[t2] = np.array([0, -0.03 * k, reach]) - T[t1] * [0, 0, 1]
        thin = 1 - 0.55 * k * min(reach, 1)
        S[t1] = [thin, 1 + 0.25 * k, 1]
        S[t2] = [1 / thin, 1 / (1 + 0.25 * k), 1]
    return T, R, S


# --- clips ------------------------------------------------------------------


def breathe(p, t, period=4.0, depth=1.0):
    k = 0.5 - 0.5 * np.cos(2 * np.pi * t / period)
    p.morph["Breathe"] += 0.9 * k * depth
    p.body_at = p.body_at + [0, 0.008 * k * depth, 0]
    p.body_scale = p.body_scale * [1, 1 + 0.010 * k * depth, 1]


def flutter(p, t, amount=1.0):
    """The quick pumping of a toad's throat."""
    p.morph["Croak"] += amount * 0.045 * (0.5 + 0.5 * np.sin(2 * np.pi * 2.25 * t))


def blink_at(t, start, speed=1.0):
    return pulse(t, start, 0.09 / speed, 0.05 / speed, 0.17 / speed)


def idle(t):
    p = Pose()
    breathe(p, t)
    flutter(p, t, 1 - pulse(t, 5.2, 0.3, 0.7, 0.3))
    p.blink(max(blink_at(t, 1.5), blink_at(t, 1.86), blink_at(t, 6.55, 0.6)))
    left, right = pulse(t, 2.5, 0.14, 1.25, 0.16), pulse(t, 4.35, 0.14, 1.5, 0.20)
    p.gaze(17 * left - 15 * right, 3 * left - 2 * right)
    hl, hr = pulse(t, 2.65, 0.5, 0.85, 0.7), pulse(t, 4.5, 0.55, 1.1, 0.8)
    p.head_turn = turn(7 * hl - 6 * hr, 1.5 * hl + 1.0 * np.sin(2 * np.pi * t / 4), -2.5 * hl + 4.0 * hr)
    p.body_turn = turn(1.6 * hl - 1.4 * hr)
    p.morph["Smile"] = 0.15 + 0.55 * pulse(t, 5.0, 0.5, 1.2, 0.9)
    return p


def croak(t):
    p = Pose()
    rise = pulse(t, 0.15, 0.55, 2.35, 0.55)
    calls = [pulse(t, s, 0.13, 0.20, 0.17) for s in (0.85, 1.42, 1.99)] + [pulse(t, 2.56, 0.13, 0.42, 0.30)]
    sac = max(calls)
    buzz = sac * np.sin(2 * np.pi * 11 * t)
    p.morph["Croak"] = 0.30 * rise + 0.72 * sac + 0.035 * buzz
    p.morph["Breathe"] = 1.0 * rise - 0.75 * sac
    p.morph["Smile"] = 0.15 + 0.35 * rise
    p.body_at = np.array([0, 0.045 * rise - 0.018 * sac, -0.015 * rise])
    p.body_turn = turn(0, 5 * rise)
    p.body_scale = np.array([1 - 0.010 * sac, 1 + 0.025 * rise, 1 - 0.010 * sac])
    p.head_turn = turn(0, 6 * rise + 2.0 * sac + 0.3 * buzz)
    p.blink(0.42 * rise + 0.50 * sac * rise + blink_at(t, 3.45))
    return p


def hop(t):
    p = Pose()
    crouch = pulse(t, 0.25, 0.32, 0.06, 0.10)
    air = np.clip((t - 0.70) / 0.62, 0, 1)
    height = 4 * air * (1 - air)
    land = pulse(t, 1.29, 0.07, 0.03, 0.34) - 0.30 * pulse(t, 1.60, 0.14, 0.02, 0.24)
    up = 0.40 * height
    p.body_at = np.array([0, up - 0.075 * crouch - 0.080 * land, -0.02 * crouch])
    stretch = height * (1 - 0.5 * air)
    p.body_scale = np.array([1 + 0.045 * crouch + 0.060 * land - 0.030 * stretch,
                             1 - 0.085 * crouch - 0.110 * land + 0.060 * stretch,
                             1 + 0.040 * crouch + 0.050 * land - 0.025 * stretch])
    p.body_turn = turn(0, -5 * crouch + 9 * pulse(t, 0.66, 0.16, 0.10, 0.40) - 4 * land)
    p.head_turn = turn(0, 4 * crouch + 3 * height - 6 * land)
    lift = max(up - 0.11 * ease(0.0, 0.35, air) * (1 - ease(0.45, 0.95, air)), 0)
    for s, sign in (("L", 1), ("R", -1)):
        tuck = height * ease(0.25, 0.7, air)
        p.limb[f"hand.{s}"] = [np.array([-sign * 0.02 * height, max(up + 0.03 * height, 0), 0.05 * height]), turn(0, -22 * height)]
        p.limb[f"foot.{s}"] = [np.array([0, max(lift, 0), -0.09 * height + 0.04 * tuck]), turn(0, -30 * height * (1 - air))]
    p.blink(0.35 * crouch + 0.9 * land)
    p.morph["Smile"] = 0.15 + 0.6 * ease(1.45, 1.8, t) * (1 - ease(2.1, 2.55, t))
    p.morph["Breathe"] = 0.5 * land + 0.4 * crouch
    flutter(p, t, ease(1.9, 2.2, t))
    return p


STRIKE = 2.62  # the moment the tongue leaves


def day_path(t):
    """The day drifts down out of the sky and hovers just out of reach."""
    k = ease(0.1, 2.2, t)
    start, hover = np.array([1.05, 1.75, 0.75]), np.array([0.26, 0.98, 1.42])
    sway = np.array([0.05 * np.sin(2.6 * t), 0.030 * np.sin(4.1 * t + 1), 0.02 * np.cos(3.0 * t)])
    arc = np.array([0, -0.16, 0.20]) * np.sin(np.pi * k)
    return start + (hover - start) * k + arc + sway


def catch(t):
    p = Pose()
    seen = ease(0.35, 0.75, t) * (1 - ease(STRIKE + 0.35, STRIKE + 0.65, t))
    ready = pulse(t, STRIKE - 0.85, 0.55, 0.12, 0.10)
    out = pulse(t, STRIKE, 0.085, 0.055, 0.20)
    gape = pulse(t, STRIKE - 0.10, 0.10, 0.17, 0.16)
    back = ease(STRIKE + 0.14, STRIKE + 0.34, t)
    swallow = pulse(t, STRIKE + 0.75, 0.16, 0.12, 0.30)
    second = pulse(t, STRIKE + 1.30, 0.14, 0.08, 0.28)
    joy = ease(STRIKE + 1.5, STRIKE + 2.0, t) * (1 - ease(6.9, 7.4, t))

    prey = day_path(min(t, STRIKE + 0.05))
    eye = np.array([0, 0.95, 0.4])
    to = prey - eye
    yaw, pitch = np.degrees(np.arctan2(to[0], to[2])), np.degrees(np.arctan2(to[1], np.hypot(to[0], to[2])))
    p.gaze(np.clip(0.55 * yaw, -20, 20) * seen, np.clip(0.55 * pitch, -12, 16) * seen)
    look = ease(0.55, 1.5, t) * (1 - ease(STRIKE + 0.4, STRIKE + 0.95, t))
    p.head_turn = turn(0.36 * yaw * look, (0.30 * pitch) * look + 11 * gape - 4 * ready, -5 * look * (1 - ready))
    p.body_turn = turn(0.16 * yaw * look, 4 * gape - 3 * ready)
    lunge = pulse(t, STRIKE - 0.04, 0.09, 0.08, 0.35)
    p.body_at = np.array([0, -0.045 * ready + 0.020 * lunge + 0.018 * joy, -0.045 * ready + 0.075 * lunge])
    p.body_scale = np.array([1 + 0.025 * ready, 1 - 0.045 * ready + 0.02 * lunge, 1 + 0.02 * ready])
    p.jaw = 25.0 * gape

    p.day_spin = 70 * t
    p.day_at, p.day_scale = prey, max(ease(0.05, 0.5, t), 1e-4)
    if out > 0 or gape > 0:
        # tip target, blending from the prey back into the mouth
        mouth = np.array([0, 0.66, 0.50]) + p.body_at
        p.reach = prey + (mouth - prey) * back
        p.stick = max(out, 0.0) if t < STRIKE + 0.10 else 1 - ease(STRIKE + 0.24, STRIKE + 0.36, t)
        if t >= STRIKE + 0.085:
            p.day_at = p.reach
            p.day_scale = max(1 - 0.75 * back, 1e-4)
    if t > STRIKE + 0.34:
        p.day_scale = 1e-4

    p.sink = max(swallow, 0.8 * second)
    p.blink(max(blink_at(t, 1.25), 0.95 * swallow, 0.90 * second, 0.60 * joy, blink_at(t, 6.6)) - 0.22 * ready)
    p.morph["Gulp"] = max(swallow, 0.8 * second)
    p.morph["Croak"] = 0.10 * pulse(t, STRIKE + 0.45, 0.2, 0.2, 0.3)
    p.morph["Smile"] = 0.15 + 0.85 * joy
    breathe(p, t, 4.0, 0.6)
    flutter(p, t, (1 - ready) * (1 - seen * 0.7))
    for i in range(7):  # the day travels down his back, one moon at a time
        on = ease(STRIKE + 1.05 + 0.16 * i, STRIKE + 1.35 + 0.16 * i, t) * (1 - ease(6.7 + 0.07 * i, 7.3 + 0.07 * i, t))
        p.moon[i] = max(on, 1e-4)
    return p


CLIPS = {"Idle": (idle, 8.0), "Croak": (croak, 3.8), "Hop": (hop, 2.7), "Catch": (catch, 8.0)}


def sample(name):
    fn, length = CLIPS[name]
    times = np.arange(int(round(length * FPS)) + 1) / FPS
    poses = [fn(t) for t in times]
    return times.astype(np.float32), poses, [solve(p) for p in poses]
