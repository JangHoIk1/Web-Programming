"""Data-derived map plates.

Every map image Skywatch draws is built from where players actually stood in
the GRID feeds (full-state player positions, ability cast positions, kill
positions and bomb plants).  No Riot artwork or minimap texture is used.
Positions are projected into the official minimap space using the same linear
transform valorant-api.com publishes for each map
(``u = y * xMultiplier + xScalarToAdd``, ``v = x * yMultiplier + yScalarToAdd``).
"""
from __future__ import annotations

import base64
import io
import json
import math
import pathlib

import numpy as np
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
CALL = json.loads((HERE / "callouts.json").read_text(encoding="utf-8"))


def map_transform(map_id: str):
    c = CALL[map_id]
    return c["xMultiplier"], c["xScalarToAdd"], c["yMultiplier"], c["yScalarToAdd"]


def world_to_uv(map_id: str, x: float, y: float) -> tuple[float, float]:
    """GRID world (x, y) centimetres -> valorant-api minimap (u, v) in 0..1."""
    xm, xa, ym, ya = map_transform(map_id)
    return y * xm + xa, x * ym + ya


def _box_blur(a: np.ndarray, r: int) -> np.ndarray:
    if r <= 0:
        return a
    k = 2 * r + 1
    out = a.astype(np.float64)
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (r, r)
        p = np.pad(out, pad, mode="constant")
        c = np.cumsum(p, axis=axis, dtype=np.float64)
        zero_shape = list(c.shape)
        zero_shape[axis] = 1
        cs = np.concatenate([np.zeros(zero_shape), c], axis=axis)
        hi = [slice(None)] * 2
        lo = [slice(None)] * 2
        hi[axis] = slice(k, None)
        lo[axis] = slice(None, -k)
        out = (cs[tuple(hi)] - cs[tuple(lo)]) / k
        out[out < 0] = 0
    return out


def render_plate(hist: np.ndarray, blur_r: int = 3, thr: float = 0.06) -> tuple[str, list[int]]:
    """hist: 2D occupancy count grid in valorant-api (u=col, v=row) space."""
    size = hist.shape[0]
    blur = _box_blur(_box_blur(hist.astype(np.float64), blur_r), blur_r)
    solid = blur >= thr
    # close small holes left by sparse sampling
    closed = _box_blur(solid.astype(np.float64), 4) >= 0.38
    solid = solid | closed
    # drop isolated specks
    keep = _box_blur(solid.astype(np.float64), 5) >= 0.25
    solid = solid & keep

    ys, xs = np.nonzero(solid)
    u0, u1 = xs.min() / size, (xs.max() + 1) / size
    v0, v1 = ys.min() / size, (ys.max() + 1) / size
    pad = 0.022
    u0, v0 = max(0.0, u0 - pad), max(0.0, v0 - pad)
    u1, v1 = min(1.0, u1 + pad), min(1.0, v1 + pad)

    hi = float(np.percentile(blur[solid], 90)) if solid.any() else 1.0
    dens = np.clip(np.log1p(blur) / math.log1p(max(hi, 1.0)), 0, 1)
    fill_a = np.where(solid, 0.22 + 0.38 * dens, 0.0)
    rim = np.clip(_box_blur(solid.astype(np.float64), 2) - solid.astype(np.float64), 0, 1)
    rim_a = 0.50 * rim

    alpha = np.clip(fill_a + rim_a * (1 - solid * 0.4), 0, 1)
    rgba = np.zeros((size, size, 4), dtype=np.uint8)
    # rim is a little brighter than the fill
    mix = np.clip(rim_a / (alpha + 1e-6), 0, 1)
    base = np.array([122, 148, 186], dtype=np.float64)
    edge = np.array([196, 222, 252], dtype=np.float64)
    for i in range(3):
        rgba[..., i] = np.clip(base[i] * (1 - mix) + edge[i] * mix, 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(alpha * 255, 0, 255).astype(np.uint8)
    img = Image.fromarray(rgba, "RGBA").resize((256, 256), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    uri = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
    view = [int(round(u0 * 1000)), int(round(v0 * 1000)), int(round(u1 * 1000)), int(round(v1 * 1000))]
    return uri, view


def points_to_hist(points_uv: list[tuple[float, float]], size: int = 512) -> np.ndarray:
    a = np.asarray(points_uv, dtype=np.float64)
    cols = np.minimum((np.clip(a[:, 0], 0, 1) * (size - 1)).astype(int), size - 1)
    rows = np.minimum((np.clip(a[:, 1], 0, 1) * (size - 1)).astype(int), size - 1)
    h = np.zeros((size, size), dtype=np.float64)
    np.add.at(h, (rows, cols), 1.0)
    return h


def build_plate(points_uv: list[tuple[float, float]]) -> tuple[str, list[int]]:
    return render_plate(points_to_hist(points_uv))
