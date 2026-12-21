"""UV-unwrap the skin (work/uv.npz) and bake ambient occlusion (work/ao.npy).

The charts are cut on a smoothed copy, so the warts do not shatter them, and
each region is unwrapped at its own scale: the face gets the most texels."""
import sys

import numpy as np
import xatlas

import sculpt
from assemble import LID, MOUTH, SKIN
from sculpt import WORK

DENSITY = {"face": 1.55, "limb": 1.05, "back": 1.0, "under": 0.62, "lid": 1.15, "lining": 0.42, "socket": 0.25}


def regions(v, f, part):
    c = v[f].mean(1)
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    p = part[f].max(1)
    where = np.full(len(f), "back", object)
    where[(c[:, 1] < 0.36) & (np.abs(c[:, 0]) > 0.42)] = "limb"
    where[(c[:, 2] > 0.20) & (c[:, 1] > 0.50)] = "face"
    where[(c[:, 1] < 0.16) & (n[:, 1] < -0.35)] = "under"
    eye = np.linalg.norm(sculpt.mirror(c) - sculpt.EYE, axis=1)
    where[eye < sculpt.EYE_R + 0.026] = "socket"
    where[p == LID] = "lid"
    where[p == MOUTH] = "lining"
    return where


def relax(v, f, part, rounds=25):
    """Laplacian smoothing, used only to decide where charts go."""
    from scipy.sparse import coo_matrix, diags

    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    a = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v),) * 2).tocsr()
    a.data[:] = 1
    a = diags(1 / np.maximum(np.asarray(a.sum(1)).ravel(), 1)) @ a
    out = v.copy()
    move = part == SKIN
    for _ in range(rounds):
        out[move] = 0.4 * out[move] + 0.6 * (a @ out)[move]
    return out.astype(np.float32)


def unwrap(size):
    d = np.load(WORK / "skin.npz")
    v, f, part = d["v"], d["f"], d["part"]
    soft = relax(v, f, part)
    where = regions(v, f, part)
    atlas = xatlas.Atlas()
    names = [n for n in DENSITY if (where == n).any()]
    used = []
    for name in names:
        ids, local = np.unique(f[where == name], return_inverse=True)
        used.append(ids)
        atlas.add_mesh(soft[ids] * DENSITY[name], local.reshape(-1, 3).astype(np.uint32))
    chart, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    chart.max_iterations = 4
    chart.max_cost = 6.0
    chart.normal_deviation_weight = 1.0
    pack.resolution, pack.padding, pack.bilinear = size, max(4, size // 512), True
    pack.bruteForce = False
    atlas.generate(chart, pack)
    source, faces, uv, base = [], [], [], 0
    for i, ids in enumerate(used):
        vmap, tri, st = atlas[i]
        source.append(ids[vmap])
        faces.append(tri.astype(np.int64) + base)
        uv.append(st)
        base += len(vmap)
    uv = np.concatenate(uv).astype(np.float32)
    np.savez(WORK / "uv.npz", source=np.concatenate(source), f=np.concatenate(faces).astype(np.int32), uv=uv)
    print(f"{atlas.chart_count} charts on {atlas.atlas_count} sheet, {atlas.width}x{atlas.height}, {atlas.utilization:.0%} used, {base} vertices")


def bake_ao(size=1024, samples=48):
    import bpy

    d, m = np.load(WORK / "skin.npz"), np.load(WORK / "uv.npz")
    v, f, uv = d["v"][m["source"]], m["f"], m["uv"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    mesh = bpy.data.meshes.new("skin")
    mesh.from_pydata(v.tolist(), [], f.tolist())
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.uv_layers.new(name="uv").data.foreach_set("uv", uv[f.ravel()].ravel())
    obj = bpy.data.objects.new("skin", mesh)
    scene.collection.objects.link(obj)
    for side in (1, -1):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=sculpt.EYE_R, location=sculpt.EYE * [side, 1, 1])
    image = bpy.data.images.new("ao", size, size, float_buffer=True)
    mat = bpy.data.materials.new("skin")
    mat.use_nodes = True
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    mat.node_tree.nodes.active = node
    mesh.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    scene.world = bpy.data.worlds.new("w")
    scene.world.light_settings.distance = 0.55
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.render.bake.margin = 8
    bpy.ops.object.bake(type="AO")
    px = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(px)
    np.save(WORK / "ao.npy", px.reshape(size, size, 4)[..., 0])  # row 0 is v = 0
    print("ambient occlusion baked, mean", px[::4].mean().round(3))


if __name__ == "__main__":
    unwrap(int(sys.argv[1]) if len(sys.argv) > 1 else 3072)
    bake_ao()
