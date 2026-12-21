"""Turn the distance field into a dense triangle mesh.

python mesh_base.py smooth   -> work/smooth.npz, the forms without warts
python mesh_base.py full     -> work/dense.npz, the finished skin
"""
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import map_coordinates
from skimage import measure

import sculpt

WORK = Path(__file__).parent / "work"
LO = np.array([-1.16, -0.03, -0.92], np.float32)
HI = np.array([1.16, 1.30, 0.94], np.float32)


def field(fn, voxel, coarse=5):
    """Sample fn on a grid, exactly near the surface and roughly elsewhere."""
    step = voxel * coarse
    n = np.ceil((HI - LO) / step).astype(int) + 1
    axes = [LO[i] + step * np.arange(n[i], dtype=np.float32) for i in range(3)]
    nodes = np.stack(np.meshgrid(*axes, indexing="ij"), -1).reshape(-1, 3)
    rough = sculpt.in_chunks(sculpt.smooth_sdf, nodes).reshape(n)
    shape = (n - 1) * coarse + 1
    grid = np.empty(shape, np.float32)
    rest = np.indices(shape[1:]).reshape(2, -1)
    for i in range(0, shape[0], 8):
        ix = np.arange(i, min(i + 8, shape[0]))
        ijk = np.empty((3, len(ix) * rest.shape[1]), np.float32)
        ijk[0] = np.repeat(ix, rest.shape[1])
        ijk[1:] = np.tile(rest, len(ix))
        d = map_coordinates(rough, ijk / coarse, order=1)
        band = np.abs(d) < 0.045 + step
        d[band] = fn(LO + voxel * ijk[:, band].T)
        grid[ix] = d.reshape(len(ix), *shape[1:])
    return grid


def main(which="full", voxel=0.0125):
    WORK.mkdir(exist_ok=True)
    fn, out = (sculpt.smooth_sdf, "smooth") if which == "smooth" else (sculpt.sdf, "dense")
    voxel = float(voxel)
    v, f, _, _ = measure.marching_cubes(field(fn, voxel), 0.0, spacing=(voxel,) * 3)
    v, f = (v + LO).astype(np.float32), f.astype(np.int32)
    np.savez(WORK / f"{out}.npz", v=v, f=f)
    print(f"{out}: {len(v)} vertices, {len(f)} triangles")


if __name__ == "__main__":
    main(*sys.argv[1:])
