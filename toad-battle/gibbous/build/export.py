"""Pack the toad into one self-contained glTF binary: ../gibbous.glb"""
import json
import struct
from pathlib import Path

import numpy as np

import props
import rig
import sculpt
from animate import CLIPS, Pose, quat, sample, solve, turn
from assemble import SKIN
from bake import load, vertex_frames
from rig import BONES, INDEX, MORPHS, PARENT, REST
from sculpt import WORK

OUT = Path(__file__).parent.parent / "gibbous.glb"
KIND = {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4"}
CODE = {"uint8": 5121, "uint16": 5123, "uint32": 5125, "float32": 5126}


class Pack:
    def __init__(self):
        self.bin = bytearray()
        self.views, self.accessors = [], []

    def view(self, raw, target=None):
        self.bin += b"\0" * (-len(self.bin) % 4)
        v = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(raw)}
        if target:
            v["target"] = target
        self.bin += raw
        self.views.append(v)
        return len(self.views) - 1

    def add(self, a, target=34962, bounds=False, normalized=False):
        a = np.ascontiguousarray(a)
        width = 1 if a.ndim == 1 else a.shape[1]
        acc = {"bufferView": self.view(a.tobytes(), target), "componentType": CODE[a.dtype.name],
               "count": len(a), "type": KIND[width]}
        if normalized:
            acc["normalized"] = True
        if bounds:
            lo, hi = np.atleast_1d(a.min(0)), np.atleast_1d(a.max(0))
            acc["min"], acc["max"] = [float(x) for x in lo], [float(x) for x in hi]
        self.accessors.append(acc)
        return len(self.accessors) - 1

    def sparse(self, a, floor=1e-5):
        """A mostly-zero attribute, stored as the rows that are not."""
        rows = np.where(np.abs(a).max(1) > floor)[0]
        acc = {"componentType": 5126, "count": len(a), "type": "VEC3",
               "min": [float(min(x, 0)) for x in a[rows].min(0)], "max": [float(max(x, 0)) for x in a[rows].max(0)],
               "sparse": {"count": len(rows),
                          "indices": {"bufferView": self.view(rows.astype(np.uint16).tobytes()), "componentType": 5123},
                          "values": {"bufferView": self.view(a[rows].astype(np.float32).tobytes())}}}
        self.accessors.append(acc)
        return len(self.accessors) - 1


def mesh_normals(v, f, weld):
    n = np.zeros((weld.max() + 1, 3))
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3):
        np.add.at(n, weld[f[:, i]], face)
    n = n[weld]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def influences(joints, w):
    """Weights as bytes that add up to exactly 255, with unused joints zeroed."""
    q = np.floor(w * 255).astype(int)
    q[:, 0] += 255 - q.sum(1)
    return np.where(q > 0, joints, 0).astype(np.uint8), q.astype(np.uint8)


def main():
    pack = Pack()
    images, textures, materials, meshes, nodes = [], [], [], [], []

    def texture(name):
        images.append({"name": name, "mimeType": "image/webp",
                       "bufferView": pack.view((WORK / f"{name}.webp").read_bytes())})
        textures.append({"sampler": 0, "extensions": {"EXT_texture_webp": {"source": len(images) - 1}}})
        return {"index": len(textures) - 1}

    orm = texture("orm")
    materials += [
        {"name": "Dusk skin", "normalTexture": texture("normal"), "occlusionTexture": orm,
         "pbrMetallicRoughness": {"baseColorTexture": texture("colour"), "metallicRoughnessTexture": orm, "metallicFactor": 0.0},
         "extensions": {"KHR_materials_specular": {"specularFactor": 0.75}}},
        {"name": "Gold eyes", "normalTexture": texture("eye_normal"),
         "pbrMetallicRoughness": {"baseColorTexture": texture("eye_colour"), "metallicFactor": 0.0, "roughnessFactor": 0.38},
         "extensions": {"KHR_materials_clearcoat": {"clearcoatFactor": 1.0, "clearcoatRoughnessFactor": 0.03}}},
        {"name": "Tongue", "pbrMetallicRoughness": {"baseColorFactor": [0.72, 0.17, 0.20, 1], "metallicFactor": 0.0, "roughnessFactor": 0.30}},
        {"name": "Moonstone", "pbrMetallicRoughness": {"baseColorTexture": texture("moon_colour"), "baseColorFactor": [0.62, 0.62, 0.66, 1], "metallicFactor": 0.0, "roughnessFactor": 0.42},
         "extensions": {"KHR_materials_clearcoat": {"clearcoatFactor": 0.8, "clearcoatRoughnessFactor": 0.12}}},
        {"name": "Moonlight", "alphaMode": "BLEND", "emissiveFactor": [1.0, 0.52, 0.12],
         "pbrMetallicRoughness": {"baseColorTexture": texture("moon_glow"), "metallicFactor": 0.0, "roughnessFactor": 0.6},
         "extensions": {"KHR_materials_emissive_strength": {"emissiveStrength": 1.7}}},
        {"name": "The day", "emissiveFactor": [1.0, 0.30, 0.01],
         "pbrMetallicRoughness": {"baseColorFactor": [1.0, 0.40, 0.03, 1], "metallicFactor": 0.0, "roughnessFactor": 0.5},
         "extensions": {"KHR_materials_emissive_strength": {"emissiveStrength": 0.75}}},
    ]

    # --- nodes: bones first, so joint numbers and node numbers agree
    T0, R0, S0 = solve(Pose())
    for i, (name, parent, _) in enumerate(BONES):
        nodes.append({"name": name, "translation": T0[i].tolist(), "rotation": R0[i].tolist(), "scale": S0[i].tolist()})
        if parent:
            nodes[INDEX[parent]].setdefault("children", []).append(i)
    inverse = np.tile(np.eye(4, dtype=np.float32), (len(BONES), 1, 1))
    inverse[:, 3, :3] = -REST  # column-major storage
    skin = {"name": "Gibbous", "joints": list(range(len(BONES))), "skeleton": 0,
            "inverseBindMatrices": pack.add(inverse.reshape(-1, 16), None)}

    # --- skin
    v, f, uv, part, src = load()
    n, t, _, _ = vertex_frames(v, f, uv, part, src)
    joints, share = rig.weights()
    d = np.load(WORK / "skin.npz")
    weld = np.arange(len(d["v"]))
    weld[d["lower"]] = d["upper"]
    weld = weld[src]
    on = part == SKIN
    lips = np.isin(src, np.concatenate([d["upper"], d["lower"]]))
    n0, targets = mesh_normals(v, f, weld), []
    for fn in MORPHS.values():
        delta = np.zeros_like(v)
        delta[on] = fn(v[on], n[on])
        lining = part == 2
        if fn is rig.morph_smile:  # the lining follows the lips
            delta[lining] = fn(v[lining], n[lining]) * 0.8
        swing = mesh_normals(v + delta, f, weld) - n0
        swing[~on | lips] = 0
        targets.append({"POSITION": pack.sparse(delta), "NORMAL": pack.sparse(swing.astype(np.float32), 2e-3)})
    skin_joints, skin_share = influences(joints[src], share[src])
    prim = {"attributes": {"POSITION": pack.add(v, bounds=True), "NORMAL": pack.add(n), "TANGENT": pack.add(t),
                           "TEXCOORD_0": pack.add(uv), "JOINTS_0": pack.add(skin_joints),
                           "WEIGHTS_0": pack.add(skin_share, normalized=True)},
            "indices": pack.add(f.astype(np.uint16 if len(v) < 65536 else np.uint32).ravel(), 34963), "material": 0, "targets": targets}
    meshes.append({"name": "Skin", "primitives": [prim], "weights": [0, 0, 0.15, 0], "extras": {"targetNames": list(MORPHS)}})
    count = [len(f)]

    def simple(name, v, n, f, material, uv=None, tangent=None, joints=None, share=None):
        attr = {"POSITION": pack.add(v, bounds=True), "NORMAL": pack.add(n)}
        if uv is not None:
            attr["TEXCOORD_0"] = pack.add(uv)
        if tangent is not None:
            attr["TANGENT"] = pack.add(tangent)
        if joints is not None:
            joints, share = influences(joints, share)
            attr["JOINTS_0"], attr["WEIGHTS_0"] = pack.add(joints), pack.add(share, normalized=True)
        meshes.append({"name": name, "primitives": [{"attributes": attr, "material": material,
                                                     "indices": pack.add(f.astype(np.uint16).ravel(), 34963)}]})
        count.append(len(f))
        return len(meshes) - 1

    def node(name, parent=None, **more):
        nodes.append({"name": name, **more})
        if parent is not None:
            nodes[parent].setdefault("children", []).append(len(nodes) - 1)
        return len(nodes) - 1

    top = [0, node("Skin", mesh=0, skin=0)]  # skinned meshes stay at the root of the scene

    # --- eyes: one ball, turned to look along each eye's gaze
    ev, en, euv, ef = props.eyeball()
    _, et, _, _ = vertex_frames(ev, ef, euv, np.full(len(ev), -1), np.arange(len(ev)))
    ball = simple("Eye", ev, en, ef, 1, euv, et)
    out = float(np.degrees(np.arctan2(sculpt.GAZE[0], sculpt.GAZE[2])))
    lift = float(np.degrees(np.arcsin(sculpt.GAZE[1])))
    for tag, side in (("L", 1), ("R", -1)):
        node(f"eyeball.{tag}", INDEX[f"eye.{tag}"], mesh=ball, rotation=turn(side * out, lift).tolist())

    # --- tongue
    tv, tn, tf, tw = props.tongue(rig.TONGUE)
    tj = np.zeros((len(tv), 4), np.uint8)
    tj[:, :3] = [INDEX["tongue0"], INDEX["tongue1"], INDEX["tongue2"]]
    top.append(node("Tongue", mesh=simple("Tongue", tv, tn, tf, 2, joints=tj, share=np.pad(tw, ((0, 0), (0, 1)))), skin=0))

    # --- moons, each riding one bone, and the light that wakes in them
    centre, normal = sculpt.moons()
    parts, base, lights = [], 0, []
    for i in range(7):
        bone = INDEX["head"] if rig.head_share(centre[i : i + 1])[0] > 0.5 else INDEX["body"]
        a = props.moon_dome(centre[i], normal[i], sculpt.MOON_R[i], i)
        j = np.zeros((len(a[0]), 4), np.uint8)
        j[:, 0] = bone
        parts.append((*a[:3], a[3] + base, j))
        base += len(a[0])
        g = props.moon_dome(np.zeros(3, np.float32), normal[i], sculpt.MOON_R[i], i, lift=0.03)
        m = simple(f"Moonlight {i + 1}", g[0], g[1], g[3], 4, g[2])
        lights.append(node(f"moonlight.{i + 1}", bone, mesh=m, translation=(centre[i] - REST[bone]).tolist(), scale=[1e-4] * 3))
    mv, mn, muv, mf, mj = (np.concatenate(x) for x in zip(*parts))
    mw = np.tile(np.array([1, 0, 0, 0], np.float32), (len(mv), 1))
    top.append(node("Moons", mesh=simple("Moons", mv, mn, mf, 3, muv, joints=mj, share=mw), skin=0))

    sv, sn, sf = props.day()
    sun = node("The day", mesh=simple("The day", sv, sn, sf, 5), translation=[0, 1, 1], scale=[1e-4] * 3)
    top.append(sun)
    skinned = [i for i in top if "skin" in nodes[i]]
    whole = node("Gibbous", children=[i for i in top if i not in skinned])

    # --- clips
    animations = []
    for name in CLIPS:
        times, poses, solved = sample(name)
        clock = pack.add(times, None, bounds=True)
        channels, samplers = [], []

        def track(target, path, values, rest):
            values = np.asarray(values, np.float32)
            if path != "weights" and np.abs(values - np.asarray(rest)).max() < 1e-6:
                return
            still = np.abs(values - values[0]).max() < 1e-6
            if still:
                source, values = pack.add(times[[0, -1]], None, bounds=True), values[[0, -1]]
            else:
                source = clock
            if path == "weights":
                values = values.ravel()
            samplers.append({"input": source, "output": pack.add(values, None), "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": target, "path": path}})

        for i in range(len(BONES)):
            rot = np.array([s[1][i] for s in solved])
            for k in range(1, len(rot)):  # keep neighbouring keys on the short way round
                if rot[k] @ rot[k - 1] < 0:
                    rot[k] *= -1
            track(i, "translation", [s[0][i] for s in solved], T0[i])
            track(i, "rotation", rot, R0[i])
            track(i, "scale", [s[2][i] for s in solved], S0[i])
        track(top[1], "weights", [[p.morph[m] for m in MORPHS] for p in poses], None)
        for i, l in enumerate(lights):
            track(l, "scale", [[p.moon[i]] * 3 for p in poses], [1e-4] * 3)
        track(sun, "translation", [p.day_at for p in poses], [0, 1, 1])
        track(sun, "scale", [[p.day_scale] * 3 for p in poses], [1e-4] * 3)
        track(sun, "rotation", [quat((0, 0, 1), p.day_spin) for p in poses], [0, 0, 0, 1])
        animations.append({"name": name, "channels": channels, "samplers": samplers})

    doc = {
        "asset": {"version": "2.0", "generator": "Gibbous build scripts", "copyright": "Made for Catching Days by Claude Opus 5.6"},
        "extensionsUsed": ["EXT_texture_webp", "KHR_materials_clearcoat", "KHR_materials_emissive_strength", "KHR_materials_specular"],
        "extensionsRequired": ["EXT_texture_webp"],
        "scene": 0, "scenes": [{"name": "Gibbous", "nodes": [whole, *skinned]}],
        "nodes": nodes, "meshes": meshes, "skins": [skin], "materials": materials, "textures": textures,
        "images": images, "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "animations": animations, "accessors": pack.accessors, "bufferViews": pack.views,
        "buffers": [{"byteLength": len(pack.bin)}],
    }
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    body = bytes(pack.bin) + b"\0" * (-len(pack.bin) % 4)
    total = 12 + 8 + len(text) + 8 + len(body)
    OUT.write_bytes(struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<I4s", len(text), b"JSON") + text
                    + struct.pack("<I4s", len(body), b"BIN\0") + body)
    print(f"{OUT.name}: {total / 1e6:.1f} MB, {sum(count)} unique triangles, {len(v)} skin vertices, "
          f"{len(BONES)} bones, {len(MORPHS)} expressions, clips {', '.join(CLIPS)}")


if __name__ == "__main__":
    main()
