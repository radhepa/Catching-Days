"""Quad-dominant game mesh from the dense sculpt (work/quads.npz)."""
import sys

import bpy
import numpy as np

import sculpt
from sculpt import WORK

SCALE = 100.0  # Blender treats edges shorter than 1e-4 as broken, so work large


def main(faces="15000"):
    d = np.load(WORK / "dense.npz")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh = bpy.data.meshes.new("dense")
    mesh.from_pydata((d["v"] * SCALE).tolist(), [], d["f"].tolist())
    obj = bpy.data.objects.new("dense", mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mesh.remesh_voxel_size = 0.0085 * SCALE  # a watertight copy, which QuadriFlow insists on
    mesh.remesh_voxel_adaptivity = 0.0
    bpy.ops.object.voxel_remesh()
    result = bpy.ops.object.quadriflow_remesh(
        use_mesh_symmetry=False, use_preserve_sharp=False, use_preserve_boundary=False,
        smooth_normals=False, mode="FACES", target_faces=int(faces), seed=3)
    mesh = obj.data
    v = np.empty(len(mesh.vertices) * 3, np.float32)
    mesh.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3) / SCALE
    polys = [tuple(p.vertices) for p in mesh.polygons]
    for _ in range(4):  # settle every vertex onto the sculpt
        v -= sculpt.sdf(v)[:, None] * sculpt.gradient(sculpt.sdf, v, 0.004) * 0.7
    quads = np.array([p if len(p) == 4 else p + (-1,) for p in polys], np.int32)
    np.savez(WORK / "quads.npz", v=v, q=quads)
    print(result, len(v), "vertices", (quads[:, 3] >= 0).sum(), "quads", (quads[:, 3] < 0).sum(), "triangles")
    print("largest distance from the sculpt", float(np.abs(sculpt.sdf(v)).max()))


if __name__ == "__main__":
    main(*sys.argv[1:])
