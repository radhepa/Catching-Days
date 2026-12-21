#!/bin/sh
# Rebuild ../gibbous.glb from nothing. Needs numpy, scipy, scikit-image,
# pillow, xatlas and bpy (Blender as a Python module).
set -e
cd "$(dirname "$0")"
python3 mesh_base.py smooth
python3 scatter_warts.py
python3 mesh_base.py full 0.0075
python3 topology.py 18000
python3 assemble.py
python3 props.py
python3 unwrap.py "${1:-3072}"
python3 bake.py "${1:-3072}"
python3 export.py
