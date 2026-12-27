"""Mão refinada no Blender: malha do jogo -> densa -> anatomia -> leve, com pesos e normais transferidos.
Uso: blender -b --factory-startup -P scripts/blender/hand.py -- entrada.json saida.json pasta-das-fotos [triangulos]
Unidades: o jogo usa metros; aqui tudo é em centímetros (o remesh perde precisão em escala muito pequena)."""
import bpy, json, math, sys, time
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT, SHOTS = ARGS[:3]
TRIS = int(ARGS[3]) if len(ARGS) > 3 else 20000
CM, MM = 100.0, 0.1
VOXEL = 0.034
T0 = time.time()
log = lambda *a: print(f"[mão {time.time()-T0:5.1f}s]", *a, flush=True)

data = json.load(open(SRC))
spec, src = data["spec"], data["mesh"]
arr = lambda k, n, t=np.float64: np.array(src[k], dtype=t).reshape(-1, n)
P0, N0, F0 = arr("positions", 3) * CM, arr("normals", 3), arr("indices", 3, np.int64)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
gauss = lambda x, s: np.exp(-(x / s) ** 2)
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

def make(name, verts, faces):
    m = bpy.data.meshes.new(name)
    m.from_pydata(verts.tolist(), [], faces.tolist())
    m.update()
    o = bpy.data.objects.new(name, m)
    bpy.context.collection.objects.link(o)
    return o

def read(o):
    m = o.data
    m.calc_loop_triangles()
    v = np.empty(len(m.vertices) * 3); m.vertices.foreach_get("co", v)
    f = np.empty(len(m.loop_triangles) * 3, dtype=np.int32); m.loop_triangles.foreach_get("vertices", f)
    return v.reshape(-1, 3), f.reshape(-1, 3).astype(np.int64)

def normals(v, f):
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        for a in range(3):
            n[:, a] += np.bincount(f[:, k], c[:, a], len(v))
    return unit(n)

def edges(f):
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), axis=1)
    return np.unique(e, axis=0)

def relax(v, e, amount=0.5, times=1):
    v = v.copy()
    deg = np.bincount(e.ravel(), minlength=len(v)).astype(float)
    for _ in range(times):
        s = np.stack([np.bincount(e[:, 0], v[e[:, 1], a], len(v)) + np.bincount(e[:, 1], v[e[:, 0], a], len(v)) for a in range(v.shape[1])], 1)
        v += (s / np.maximum(deg, 1)[:, None] - v) * amount
    return v

def sample(tree, faces, verts, points, *attrs):
    """Atributos interpolados no ponto mais perto da superfície de origem."""
    idx = np.empty(len(points), dtype=np.int64); hit = np.empty_like(points)
    for i, p in enumerate(points):
        c, _, t, _ = tree.find_nearest(Vector(p))
        idx[i] = t; hit[i] = c
    tri = faces[idx]
    a, b, c = verts[tri[:, 0]], verts[tri[:, 1]], verts[tri[:, 2]]
    v0, v1, v2 = b - a, c - a, hit - a
    d00, d01, d11 = (v0 * v0).sum(1), (v0 * v1).sum(1), (v1 * v1).sum(1)
    d20, d21 = (v2 * v0).sum(1), (v2 * v1).sum(1)
    den = np.maximum(d00 * d11 - d01 * d01, 1e-14)
    y, z = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
    w = np.clip(np.stack([1 - y - z, y, z], 1), 0, 1); w /= w.sum(1, keepdims=True)
    return tri, w, [np.einsum("ij,ijk->ik", w, x[tri]) for x in attrs]

# ---------------------------------------------------------------- malha densa
old = make("antes", P0, F0)
work = make("mao", P0, F0)
mod = work.modifiers.new("v", "REMESH"); mod.mode = "VOXEL"; mod.voxel_size = VOXEL; mod.use_smooth_shade = True
bpy.context.view_layer.update()
ev = work.evaluated_get(bpy.context.evaluated_depsgraph_get())
V, F = read(ev)
E = edges(F)
V = relax(V, E, 0.5, 6)
N = normals(V, F)
if (N * (V - V.mean(0))).sum() < 0: N, F = -N, F[:, ::-1]
log("densa", len(V), "vértices")

# ---------------------------------------------------------------- anatomia
digits = []
for d in spec["digits"]:
    pts = [np.array(s["a"]) * CM for s in d["segs"]] + [np.array(d["segs"][-1]["b"]) * CM]
    digits.append(dict(p=pts, r=[s["ra"] * CM for s in d["segs"]] + [d["segs"][-1]["rb"] * CM], up=[unit(np.array(s["dorsal"])) for s in d["segs"]], bones=[s["bone"] for s in d["segs"]], cls=d["cls"]))

def capsule(a, b, ra, rb):
    ab = b - a; t = np.clip(((V - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(V - a - t[:, None] * ab, axis=1) / (ra + (rb - ra) * t), t

near = np.stack([np.min([capsule(d["p"][i], d["p"][i + 1], d["r"][i], d["r"][i + 1])[0] for i in range(len(d["bones"]))], axis=0) for d in digits], 1)
disp = np.zeros(len(V)); red = np.zeros(len(V)); dark = np.zeros(len(V)); blue = np.zeros(len(V)); nail = np.zeros(len(V))
nailuv = np.full((len(V), 2), -9.0)

def frame(o, t, up):
    t = unit(t); up = unit(up - t * (up @ t)); s = np.cross(t, up); q = V - o
    return q @ t, q @ up, q @ s, N @ up, N @ s

for k, d in enumerate(digits):
    others = np.delete(near, k, 1).min(1)
    own = smooth(0.0, 0.22, others - near[:, k]) * smooth(1.75, 1.3, near[:, k])
    n = len(d["bones"]); thumb = d["cls"] == 2
    for i in range(n):
        a, b = d["p"][i], d["p"][i + 1]; L = np.linalg.norm(b - a); r = (d["r"][i] + d["r"][i + 1]) / 2
        t, up, sd, nu, ns = frame((a + b) / 2, b - a, d["up"][i]); in_ = own * smooth(L * 0.62, L * 0.42, np.abs(t))
        volar, dorsal = smooth(-0.1, -0.75, nu), smooth(0.1, 0.8, nu)
        disp += in_ * MM * (0.75 * volar * gauss(t, L * 0.3) - 0.75 * np.abs(ns) ** 2 * gauss(t, L * 0.26) - 0.35 * dorsal * gauss(t, L * 0.25))
        red += in_ * volar * 0.25
    for i in range(0, n):
        # junta i: entre a falange i-1 e a i (a 0 é a cabeça do metacarpo)
        o = d["p"][i]; r = d["r"][i]; nx = unit(d["p"][i + 1] - o)
        pv = unit(o - d["p"][i - 1]) if i else nx
        t, up, sd, nu, ns = frame(o, pv + nx, d["up"][i] + (d["up"][i - 1] if i else 0))
        ball = own * smooth(r * 2.3, r * 1.3, np.sqrt(t * t + up * up + sd * sd))
        dorsal, volar = smooth(0.15, 0.8, nu), smooth(0.0, -0.6, nu)
        if i == 0:
            if thumb: continue
            wide = smooth(1.9, 1.0, near[:, k]) * smooth(-0.15, 0.25, others - near[:, k])
            disp += MM * 1.5 * wide * dorsal * gauss(t, r * 0.75) * gauss(sd, r * 0.7)
            red += wide * dorsal * gauss(t, r) * 0.45
            continue
        big = 1.0 if i == 1 else 0.6
        disp += ball * MM * big * (0.75 * dorsal * gauss(t, r * 0.6) * gauss(sd, r * 0.6) + 0.45 * np.abs(ns) ** 2 * gauss(t, r * 0.55))
        bow = t + 0.35 * sd * sd / r * np.sign(t)
        wr = np.cos(bow * 2 * np.pi / 0.17) * gauss(t, r * 0.5) * gauss(sd, r * 0.75) * dorsal
        cut = np.clip(wr, 0, 1) ** 2
        disp -= ball * MM * big * 0.34 * cut; dark += ball * cut * 0.4 * big
        red += ball * dorsal * gauss(t, r * 0.7) * 0.6
        for off, amp in ((0.0, 0.85), (0.22, 0.35)) if i == 1 else ((0.0, 0.7),):
            c = gauss(t - off, 0.085) * volar
            disp -= ball * MM * amp * c; dark += ball * c * 0.6 * amp
    # ponta: afina, polpa e unha
    a, b = d["p"][-2], d["p"][-1]; L = np.linalg.norm(b - a); rb = d["r"][-1]; ra = d["r"][-2]
    t, up, sd, nu, ns = frame(a, b - a, d["up"][-1]); tip = own * smooth(L * 0.35, L + rb * 0.4, t)
    disp -= tip * MM * (0.75 * np.abs(ns) ** 1.5 + 0.45 * smooth(0.2, 0.9, nu))
    red += tip * 0.55
    s0, s1 = L * 0.42, L + rb * 0.5; half = ra * (0.70 if not thumb else 0.74)
    u, v = (t - s0) / (s1 - s0), sd / half
    top = smooth(0.0, 0.3, nu) * (up > 0) * own
    ok = (up > 0) & (own > 0.4) & (t > L * 0.15) & (t < s1 + 0.3)
    nailuv[ok] = np.stack([u, v], 1)[ok]
    edge = np.maximum(np.maximum((0.10 * v * v - u) * (s1 - s0), (np.abs(v) - 1) * half), (u - 1 + 0.12 * v * v) * (s1 - s0))
    plate = smooth(0.012, -0.012, edge) * top; nail = np.maximum(nail, plate)
    back = smooth(0.95, 0.75, u)
    disp += MM * top * (-0.55 * gauss(edge - 0.012, 0.03) * back + 0.35 * gauss(edge - 0.095, 0.055) * back + 0.12 * plate)
    disp += MM * top * 0.35 * plate * smooth(0.8, 1.0, u)
    dark += top * gauss(edge - 0.012, 0.028) * 0.55

# dorso: tendões, vales entre os nós e veias
bk = unit(np.array(spec["back"])); onback = smooth(0.25, 0.75, N @ bk) * smooth(0.75, 1.25, near.min(1))
def ridge(points, width, amp, wob=0.0):
    pts = [np.array(p) for p in points]; best = np.full(len(V), 1e9)
    for a, b in zip(pts[:-1], pts[1:]):
        ab = b - a; h = np.clip(((V - a) @ ab) / (ab @ ab), 0, 1); q = V - a - h[:, None] * ab; q = q - (q @ bk)[:, None] * bk
        best = np.minimum(best, np.linalg.norm(q, axis=1))
    return amp * MM * gauss(best, width)
limbs = [(np.array(s["a"]) * CM, np.array(s["b"]) * CM) for s in spec["limbs"]]
K = [d["p"][0] for d in digits[:4]]
for (a, _), k in zip(limbs[:4], K): disp += onback * ridge([a + (k - a) * 0.12, k], 0.17, 0.95)
for i in range(3):
    m = (K[i] + K[i + 1]) / 2; q = V - m; q = q - (q @ bk)[:, None] * bk
    disp -= MM * 0.9 * smooth(0.1, 0.7, N @ bk) * gauss(np.linalg.norm(q, axis=1), 0.42)
C = [a for a, _ in limbs[:4]]
mix = lambda i, j, s, t: (C[i] * (1 - s) + C[j] * s) * (1 - t) + (K[i] * (1 - s) + K[j] * s) * t
veins = [[mix(2, 3, .5, .0), mix(2, 3, .2, .25), mix(1, 2, .7, .45), mix(1, 2, .55, .65), mix(1, 2, .5, .9)], [mix(1, 2, .7, .45), mix(2, 3, .45, .62), mix(2, 3, .5, .9)], [mix(0, 1, .2, .1), mix(0, 1, .6, .35), mix(0, 1, .4, .6), mix(0, 1, .5, .88)]]
for path in veins:
    disp += onback * ridge(path, 0.10, 0.5); blue += onback * ridge(path, 0.15, 1 / MM * 1.0)

rng = np.random.default_rng(spec["seed"])
broad = relax(rng.normal(size=(len(V), 1)), E, 0.7, 40)[:, 0]; broad /= broad.std()
disp += MM * 0.05 * broad * (1 - nail)
D = V + N * disp[:, None]
D = relax(D, E, 0.35, 2)
c = spec.get("carve")
if c:
    q = D[:, :2] - np.array([c["x"], c["y"]]) * CM; rad = np.linalg.norm(q, axis=1); lim = c["r"] * CM
    inside = rad < lim; D[inside, :2] += (q / np.maximum(rad, 1e-6)[:, None] * (lim - rad)[:, None])[inside]
ND = normals(D, F)
log("anatomia: deslocamento máx/mín (mm)", round(disp.max() / MM, 2), round(disp.min() / MM, 2))

# ---------------------------------------------------------------- leve
dense = make("densa", D, F); dense.data.shade_smooth()
low = make("leve", D, F)
g = low.vertex_groups.new(name="k"); keep = np.clip(0.25 + dark + nail * 0.6, 0, 1)
for level in np.unique(np.round(keep, 1)):
    g.add(np.nonzero(np.round(keep, 1) == level)[0].tolist(), float(level), "REPLACE")
m = low.modifiers.new("d", "DECIMATE"); m.ratio = TRIS / len(F); m.vertex_group = "k"; m.vertex_group_factor = 0.6; m.use_collapse_triangulate = True
bpy.context.view_layer.update()
L, LF = read(low.evaluated_get(bpy.context.evaluated_depsgraph_get()))
log("leve", len(L), "vértices", len(LF), "triângulos")

base_tree = BVHTree.FromPolygons(P0.tolist(), F0.tolist()); dense_tree = BVHTree.FromPolygons(D.tolist(), F.tolist())
dtri, dw, (LN, Lx) = sample(dense_tree, F, D, L, ND, np.stack([red, dark, blue, nail], 1))
LN = unit(LN)
near_i = dtri[np.arange(len(L)), dw.argmax(1)]
rest = np.einsum("ij,ijk->ik", dw, V[dtri])
nb = 1 + max(max(src["skinIndex"]), 0)
W0 = np.zeros((len(P0), nb)); si, sw = arr("skinIndex", 4, np.int64), arr("skinWeight", 4)
for k in range(4): np.add.at(W0, (np.arange(len(P0)), si[:, k]), sw[:, k])
_, _, (LW, LC, LS) = sample(base_tree, F0, P0, rest, W0, arr("colors", 3), arr("skin", 2))
two = np.argsort(-LW, 1)[:, :2]; w2 = np.take_along_axis(LW, two, 1); w2 /= w2.sum(1, keepdims=True)
r_, k_, b_, n_ = Lx.T
skin = np.array([0.50, 0.245, 0.150]); flush = np.array([0.50, 0.150, 0.110]); vein = np.array([0.30, 0.20, 0.19]); pale = np.array([0.60, 0.36, 0.27])
mot = relax(rng.normal(size=(len(V), 1)), E, 0.7, 12)[:, 0]; mot = (mot / mot.std())[near_i]
col = np.tile(skin, (len(L), 1))
blend = lambda c, to, a: c + (to - c) * np.clip(a, 0, 1)[:, None]
col = blend(col, flush, r_ * 0.6); col = blend(col, vein, b_ * 0.35); col = blend(col, pale, n_ * 0.7)
col *= (1 + 0.05 * mot * (1 - n_))[:, None]; col *= (1 - np.clip(k_, 0, 1) * np.array([[0.35], [0.5], [0.5]])).T
ao = np.clip(LS[:, 1], 0, 1); col *= (0.55 + 0.45 * ao)[:, None]
col = np.clip(col, 0, 1)
cls0 = np.zeros(nb, dtype=int)
for d in digits:
    for b in d["bones"]: cls0[b] = d["cls"]
cls = cls0[two[:, 0]]; order = np.argsort(cls, kind="stable"); inv = np.empty(len(order), dtype=np.int64); inv[order] = np.arange(len(order))
flat = lambda a, n=6: np.round(np.asarray(a, dtype=float), n).ravel().tolist()
idx4 = np.zeros((len(L), 4), dtype=int); idx4[:, :2] = two; wt4 = np.zeros((len(L), 4)); wt4[:, :2] = w2
json.dump(dict(key=data["key"], mesh=dict(positions=flat((L / CM)[order], 7), normals=flat(LN[order]), colors=flat(col[order]), skin=flat(np.stack([n_, ao], 1)[order]), nail=flat(nailuv[near_i][order]), skinIndex=idx4[order].ravel().tolist(), skinWeight=flat(wt4[order]), indices=inv[LF].ravel().tolist(), classes=[[int(c), dict(start=int((cls[order] == c).argmax()), count=int((cls == c).sum()))] for c in np.unique(cls)])), open(OUT, "w"))
log("gravado", OUT)

# ---------------------------------------------------------------- fotos lado a lado
def skin_material(obj, colors, rough):
    a = obj.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", np.c_[colors, np.ones(len(colors))].ravel())
    m = bpy.data.materials.new(obj.name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    n = m.node_tree.nodes.new("ShaderNodeVertexColor"); n.layer_name = "Col"; m.node_tree.links.new(n.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough; b.inputs["Subsurface Weight"].default_value = 0.15; b.inputs["Subsurface Radius"].default_value = (1, .3, .15); b.inputs["Subsurface Scale"].default_value = 0.25
    obj.data.materials.append(m)
final = make("nova", L, LF); final.data.shade_smooth(); final.data.normals_split_custom_set_from_vertices(LN.tolist())
old.data.shade_smooth(); old.data.normals_split_custom_set_from_vertices(N0.tolist())
skin_material(old, arr("colors", 3), 0.5); skin_material(final, col, 0.5)
for o in (work, low, dense): bpy.data.objects.remove(o)
if c:
    bpy.ops.mesh.primitive_cylinder_add(radius=(c["r"] - 0.0007) * CM, depth=16, vertices=96, location=(0, 0, -1)); tube = bpy.context.object; tube.data.shade_smooth()
    m = bpy.data.materials.new("tubo"); m.use_nodes = True; m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.02, .02, .022, 1); tube.data.materials.append(m)
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 48; sc.cycles.use_denoising = True
pref = bpy.context.preferences.addons["cycles"].preferences; pref.compute_device_type = "OPTIX"; pref.get_devices()
for dv in pref.devices: dv.use = dv.type == "OPTIX"
sc.cycles.device = "GPU"; sc.render.resolution_x = 760; sc.render.resolution_y = 700; sc.view_settings.view_transform = "AgX"
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.05, .055, .07, 1)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 70
centre = np.mean([p for d in digits for p in d["p"]], axis=0)
def light(name, power, size, color):
    li = bpy.data.lights.new(name, "AREA"); li.energy = power; li.size = size; li.color = color; o = bpy.data.objects.new(name, li); sc.collection.objects.link(o); return o
key, rim = light("key", 9000, 8, (1, .86, .7)), light("rim", 5000, 10, (.6, .75, 1))
look = lambda o, to: setattr(o, "rotation_euler", (Vector(to) - o.location).to_track_quat("-Z", "Y").to_euler())
f = np.array([0, 0, -1.0]); side = unit(np.cross(bk, f))
views = dict(dorso=bk * 1.0 - f * 0.45, dedos=side * 1.0 + bk * 0.15 + f * 0.35 if (np.mean([d["p"][1] for d in digits[:4]], axis=0) - centre) @ side > 0 else -side * 1.0 + bk * 0.15 + f * 0.35, jogo=bk * 0.55 - f * 1.0)
for name, dr in views.items():
    dr = unit(dr); cam.location = Vector(centre + dr * 34); look(cam, centre)
    sx = unit(np.cross(dr, bk + 0.01)); key.location = Vector(centre + dr * 18 + sx * 18 + bk * 14); look(key, centre); rim.location = Vector(centre - dr * 12 - sx * 20 + bk * 12); look(rim, centre)
    for o, tag in ((old, "antes"), (final, "nova")):
        old.hide_render = o is not old; final.hide_render = o is not final
        sc.render.filepath = f"{SHOTS}/{name}-{tag}.png"; bpy.ops.render.render(write_still=True)
log("fotos prontas")
