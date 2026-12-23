"""Makes the lively lounge around the dance floor: models it, path-traces it as a 360-degree picture, and throws it out of focus.
Nothing is downloaded. The guests are data/dancer.glb (MakeHuman, CC0) in other clothes.
Usage: python3.11 tools/render_lounge.py render out.exr [width] [samples]   (needs: pip install bpy)
       python3.11 tools/render_lounge.py blur out.exr assets/room/lounge.webp   (needs: pip install bpy pillow)"""
import math
import os
import random
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rnd = random.Random(5)
hexc = lambda h: tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)) + (1,)
mats = {}


def mat(color, rough=.5, metal=0, glow=0, trans=0, coat=0, noise=0, sheen=0):
    key = (color, rough, metal, glow, trans, coat, noise, sheen)
    if key in mats:
        return mats[key]
    m = mats[key] = bpy.data.materials.new(color); m.use_nodes = True; n = m.node_tree.nodes; l = m.node_tree.links; b = n["Principled BSDF"]; I = b.inputs
    I["Base Color"].default_value = hexc(color); I["Roughness"].default_value = rough; I["Metallic"].default_value = metal; I["Transmission Weight"].default_value = trans; I["Coat Weight"].default_value = coat; I["Sheen Weight"].default_value = sheen
    if glow:
        I["Emission Color"].default_value = hexc(color); I["Emission Strength"].default_value = glow
    if noise:  # grain and wear
        t = n.new("ShaderNodeTexNoise"); t.inputs["Scale"].default_value = noise; t.inputs["Detail"].default_value = 6; c = n.new("ShaderNodeTexCoord"); s = n.new("ShaderNodeMapping"); s.inputs["Scale"].default_value = (1, 1, .12); l.new(c.outputs["Object"], s.inputs[0]); l.new(s.outputs[0], t.inputs["Vector"])
        r = n.new("ShaderNodeValToRGB"); a = hexc(color); r.color_ramp.elements[0].position = .3; r.color_ramp.elements[1].position = .7; r.color_ramp.elements[0].color = tuple(v * .45 for v in a[:3]) + (1,); r.color_ramp.elements[1].color = tuple(min(1, v * 1.35) for v in a[:3]) + (1,); l.new(t.outputs[0], r.inputs[0]); l.new(r.outputs[0], I["Base Color"])
    return m


def put(o, m, bevel=0, smooth=False):
    o.data.materials.append(m)
    if bevel:
        k = o.modifiers.new("b", "BEVEL"); k.width = bevel; k.segments = 4
    if smooth or bevel:
        o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
    return o


def box(x, y, z, w, d, h, m, bevel=0, turn=0):
    """Centered on x and y, standing on z."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + h / 2), rotation=(0, 0, turn)); o = bpy.context.object; o.scale = (w, d, h); bpy.ops.object.transform_apply(location=False, rotation=False); return put(o, m, bevel)


def lathe(x, y, z, pts, m, seg=24):
    v, f = [], []
    for r, h in pts:
        v += [(r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), h) for k in range(seg)]
    for i in range(len(pts) - 1):
        f += [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for k in range(seg)]
    d = bpy.data.meshes.new("l"); d.from_pydata(v, [], f); o = bpy.data.objects.new("l", d); o.location = (x, y, z); bpy.context.collection.objects.link(o); return put(o, m, smooth=True)


def ball(x, y, z, r, m):
    return lathe(x, y, z, [(max(1e-4, r * math.sin(a)), -r * math.cos(a)) for a in np.linspace(0, math.pi, 13)], m)


def wire(pts, r, m, closed=False):
    c = bpy.data.curves.new("w", "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; s = c.splines.new("POLY"); s.points.add(len(pts) - 1); s.use_cyclic_u = closed
    for p, q in zip(s.points, pts):
        p.co = (*q, 1)
    o = bpy.data.objects.new("w", c); bpy.context.collection.objects.link(o); c.materials.append(m); return o


def lamp(kind, at, to, power, color, size=.3, **kw):
    d = bpy.data.lights.new("a", kind); d.energy = power; d.color = hexc(color)[:3]
    if kind == "AREA":
        d.size = size
    else:
        d.shadow_soft_size = size
    for k, v in kw.items():
        setattr(d, k, v)
    o = bpy.data.objects.new("a", d); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); bpy.context.collection.objects.link(o)


# ---- colors
BRASS, WALNUT, DARK, STEEL = ("#c99a4a", .25, 1), ("#5a3320", .35, 0, 0, 0, .3, 9), ("#17120f", .5), ("#26262a", .35, .9)


def room():
    f = mat("#4a2a18", .22, 0, 0, 0, .5, 7)
    for i in range(-17, 18):  # floor boards, for their gaps and slightly different tilt
        o = box(i * .42, -.2, -.03, .415, 15.5, .03, f); o.rotation_euler[1] = rnd.uniform(-.004, .004)
    lathe(0, -1.7, .002, [(1e-3, .008), (1.65, .008), (1.72, .006), (1.72, 0)], mat("#33303a", .95, 0, 0, 0, 0, 5, .4), 64)
    for a, b in ((.95, 1.0), (1.42, 1.52)):
        lathe(0, -1.7, .004, [(a, .009), (b, .009)], mat("#a8864e", .95), 64)
    teal, brick = mat("#17434a", .7), mat("#6d2f22", .9, 0, 0, 0, 0, 5)
    box(0, 7.1, 0, 15, .2, 3.6, brick); box(-7.3, -.2, 0, .2, 15, 3.6, teal); box(7.3, -.2, 0, .2, 15, 3.6, teal); box(0, -7.5, 0, 15, .2, 3.6, teal); box(0, -.2, 3.5, 15, 15, .1, mat("#241a17", .9))
    for y in range(-7, 8, 2):
        box(0, y, 3.28, 15, .16, .22, mat(*WALNUT))
    for s in (-1, 1):  # wall panels
        for i in range(9):
            box(s * 7.17, -6.4 + i * 1.5, .25, .06, 1.25, .95, mat("#1d525a", .6), .02)
        box(s * 7.16, -.2, 1.3, .09, 15, .06, mat(*BRASS))


def bar():
    wood, brass = mat(*WALNUT), mat(*BRASS)
    box(0, 4.4, 0, 7.4, .7, 1.06, wood, .02); box(0, 4.36, 1.06, 7.7, .92, .06, mat("#2c1a12", .12, 0, 0, 0, 1), .015); wire([(-3.7, 3.86, .22), (3.7, 3.86, .22)], .025, brass)
    for i in range(38):
        box(-3.6 + i * .195, 4.03, .1, .1, .05, .86, wood, .02)
    box(0, 3.98, .985, 7.4, .02, .025, mat("#ff9238", glow=9))
    box(0, 6.75, 0, 7.4, .5, .95, wood, .02); box(0, 6.98, 1.05, 7, .03, 1.95, mat("#ff8f3a", glow=.45))
    tints = ["#8a3d10", "#2f6b3a", "#d9d5c8", "#b5651d", "#7a1f1f", "#274b6d", "#c9a23a", "#e6dfd0", "#4a2412"]
    for r in range(4):
        z = 1.02 + r * .47; box(0, 6.78, z, 7.1, .34, .025, mat("#caa577", .15, 0, 0, .3)); box(0, 6.62, z - .004, 7.1, .012, .03, mat("#ffa850", glow=5)); x = -3.4
        while x < 3.4:
            h, w, c = rnd.uniform(.24, .34), rnd.uniform(.034, .046), rnd.choice(tints)
            lathe(x, 6.74 + rnd.uniform(-.05, .05), z + .025, [(w * .9, 0), (w, .01), (w, h * .55), (w * .35, h * .74), (w * .32, h), (.001, h)], mat(c, .06, 0, .25, .75), 12); x += rnd.uniform(.09, .15)
    for x in (-3.6, -1.2, 1.2, 3.6):
        box(x, 6.78, .95, .07, .42, 2.1, wood, .01)
    for i in range(6):  # pendant globes
        x = -3 + i * 1.2; wire([(x, 4.35, 3.4), (x, 4.35, 2.3)], .006, brass); ball(x, 4.35, 2.16, .125, mat("#ffbe73", glow=17)); lathe(x, 4.35, 2.26, [(.09, 0), (.04, .07), (.012, .09)], brass)
    for i in range(7):
        stool(-3 + i, 3.45)
    for i in range(11):
        glass(-3.4 + i * .66 + rnd.uniform(-.15, .15), 4.15 + rnd.uniform(-.1, .12), 1.12)


def stool(x, y):
    b = mat(*BRASS); lathe(x, y, 0, [(.2, 0), (.2, .02), (.03, .04), (.025, .7)], b); lathe(x, y, .68, [(.05, 0), (.19, .02), (.2, .07), (.17, .1), (.001, .105)], mat("#6d2320", .45, 0, 0, 0, 0, 0, .3))


def glass(x, y, z):
    c = rnd.choice(["#e8892b", "#d23b2f", "#f0c84a", "#e6ddc8", "#cf4f7a"]); lathe(x, y, z, [(.032, 0), (.036, .1), (.034, .1), (.03, .008)], mat("#ffffff", .03, 0, 0, 1), 16); lathe(x, y, z + .008, [(.03, 0), (.032, .062), (.001, .062)], mat(c, .1, 0, .5, .4), 16)


def table_lamp(x, y, z, c="#ffb968"):
    lathe(x, y, z, [(.07, 0), (.07, .015), (.012, .03), (.012, .25)], mat(*BRASS)); lathe(x, y, z + .23, [(.13, 0), (.08, .16)], mat(c, glow=11))


def booth(x, y, turn, c):
    v = mat(c, .6, 0, 0, 0, 0, 0, 1); M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, "Z"); made = []
    made += [box(0, 0, .12, 2.3, .75, .32, v, .07), box(0, .38, .3, 2.3, .22, .85, v, .08), box(-1.12, 0, .12, .2, .85, .58, v, .07), box(1.12, 0, .12, .2, .85, .58, v, .07)]
    for i in range(8):
        made.append(box(-.92 + i * .263, .27, .47, .24, .12, .64, v, .055))
    made.append(lathe(0, -1, 0, [(.24, 0), (.24, .02), (.035, .05), (.03, .6), (.38, .62), (.38, .65), (.001, .651)], mat(*WALNUT), 40))
    for o in made:
        o.matrix_world = M @ Matrix.Translation(o.location)
    p = M @ Vector((.1, -1.02, .65)); table_lamp(*p)
    for _ in range(3):
        q = M @ Vector((rnd.uniform(-.25, .25), -1 + rnd.uniform(-.25, .25), .651)); glass(*q)


def armchair(x, y, turn, c):
    v = mat(c, .6, 0, 0, 0, 0, 0, 1); M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, "Z")
    for o in [box(0, 0, .16, .74, .72, .28, v, .08), box(0, .34, .3, .8, .2, .58, v, .09), box(-.4, 0, .16, .16, .78, .46, v, .07), box(.4, 0, .16, .16, .78, .46, v, .07)]:
        o.matrix_world = M @ Matrix.Translation(o.location)


def window():  # the city at night
    box(7.2, 1.6, .8, .02, 4.2, 2.2, mat("#050a18", .1)); fr = mat(*STEEL)
    for i in range(6):
        box(7.12, -.5 + i * .84, .8, .06, .05, 2.2, fr)
    for z in (.8, 1.9, 2.98):
        box(7.12, 1.6, z, .06, 4.25, .05, fr)
    for i in range(170):
        z = .9 + 1.7 * rnd.random() ** 1.7; s = rnd.uniform(.012, .035); box(7.17, rnd.uniform(-.4, 3.6), z, .01, s, s, mat(rnd.choice(["#ffd08a", "#ffb45c", "#fff1d6", "#8fc4ff", "#ff6b5c"]), glow=rnd.choice([5, 9, 16])))


def neon(pts, c, r=.013):
    wire(pts, r, mat(c, glow=22))


def lights():
    for s in (-1, 1):  # strings of bulbs over the room
        for y0 in (-5.4, -2.6, .4, 3.2):
            a, b = Vector((-7, y0 + s * 1.2, 3.2)), Vector((7, y0 - s * 1.2, 3.2)); P = [a.lerp(b, t) - Vector((0, 0, .55 * (1 - (2 * t - 1) ** 2))) for t in np.linspace(0, 1, 29)]; wire(P, .006, mat(*DARK))
            for p in P[1:-1:2]:
                ball(p.x, p.y, p.z - .05, .032, mat("#ffb25a", glow=60))
    for y in (-5.4, -3.6, -.6, 4.9):  # wall lamps
        for s in (-1, 1):
            lathe(s * 7.08, y, 1.85, [(.05, 0), (.1, .22)], mat("#ffb765", glow=12)); lathe(s * 7.08, y, 1.8, [(.02, -.1), (.055, .05)], mat(*BRASS))
    w = lambda y, z: (-7.15, y, z)  # a cocktail glass in neon, and an arc
    neon([w(2.1, 2.75), w(3.3, 2.75), w(2.7, 2.1), w(2.1, 2.75)], "#ff3fa0"); neon([w(2.7, 2.1), w(2.7, 1.55)], "#ff3fa0"); neon([w(2.4, 1.55), w(3, 1.55)], "#ff3fa0"); neon([w(2.32, 2.55), w(3.08, 2.55)], "#38d6e0"); neon([w(2.95, 2.62), w(3.35, 3.05)], "#ffc04a")
    neon([(.62 * math.cos(a), -7.37, 1.9 + .62 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 48)], "#ffb03a")  # a sun
    for k in range(18):
        a = k * math.pi / 9; q = 1.15 if k % 2 else .95; neon([(.75 * math.cos(a), -7.37, 1.9 + .75 * math.sin(a)), (q * math.cos(a), -7.37, 1.9 + q * math.sin(a))], "#ff5a8a")
    lamp("AREA", (-5.5, 3, 3.2), (-2, 5, 1), 150, "#ff4fa8", .8); lamp("AREA", (5.6, 3.6, 3.2), (2, 3, 1), 120, "#3fb8d8", .8); lamp("AREA", (0, 2.7, 3.3), (0, 4.4, 1), 170, "#ffb06a", 2.5)
    lamp("AREA", (-4.5, -2, 3.2), (-6, -1, .5), 60, "#ffa65a", 1); lamp("AREA", (4.5, -2, 3.2), (6, -1, .5), 60, "#ffa65a", 1); lamp("AREA", (0, 1.2, 3.3), (0, 1.2, 0), 170, "#ffb47a", 6); lamp("AREA", (0, -4.6, 3.3), (0, -4.6, 0), 90, "#ff9a78", 5); lamp("SPOT", (-1.4, -2.9, 3.25), (0, -1.7, .4), 160, "#ffd9a8", .1, spot_size=.8); lamp("AREA", (0, -5.4, 3.2), (0, -6.6, .5), 150, "#ff6ab0", 1.2)


# ---- guests
class Guests:
    def __init__(self):
        before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, "data/dancer.glb")); new = [o for o in bpy.data.objects if o not in before]
        self.rig = next(o for o in new if o.type == "ARMATURE"); self.parts = {o.name.split(".")[0]: o for o in new if o.type == "MESH" and o.find_armature()}; self.new = new
        for part in ("Body", "Unitard"):
            d = self.parts[part].data; a = d.attributes.new("cloth", "FLOAT", "POINT")
            for i, v in enumerate(d.vertices):  # legs, feet and sleeves; hands and neck stay skin
                g = max(v.groups, key=lambda g: g.weight, default=None); n = self.parts[part].vertex_groups[g.group].name if g else ""
                a.data[i].value = 2 if "foot" in n or "toes" in n else 1 if "leg" in n or n == "root" else 3 if "arm" in n or "shoulder" in n or "clavicle" in n else 0

    def turn(self, bone, axis, deg):
        b = self.rig.pose.bones[bone]; h = b.head.copy(); b.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h) @ b.matrix; bpy.context.view_layer.update()

    def add(self, x, y, face, pose="stand", top="#7a1f2b", legs="#1c1d26", hair="#2a1a12", skin=1., tall=1., lift=0, sleeves=True):
        for b in self.rig.pose.bones:
            b.matrix_basis = Matrix()
        bpy.context.view_layer.update(); r = rnd.uniform
        for s, k in (("L", 1), ("R", -1)):
            self.turn("upperarm01_" + s, "Y", k * r(28, 36))
        if pose == "sit":
            for s, k in (("L", 1), ("R", -1)):
                self.turn("upperleg01_" + s, "X", -86 + r(-4, 4)); self.turn("lowerleg01_" + s, "X", 84 + r(-8, 8)); self.turn("upperarm01_" + s, "X", -r(18, 34)); self.turn("lowerarm01_" + s, "X", -r(35, 60))
        elif pose == "dance":
            for s, k in (("L", 1), ("R", -1)):
                self.turn("upperarm01_" + s, "X", -r(60, 150)); self.turn("lowerarm01_" + s, "X", -r(30, 70)); self.turn("upperleg01_" + s, "X", -r(0, 28)); self.turn("lowerleg01_" + s, "X", r(5, 40))
            self.turn("spine03", "Y", r(-12, 12))
        else:
            self.turn("upperarm01_R", "X", -r(20, 38)); self.turn("lowerarm01_R", "X", -r(70, 100)); self.turn("lowerarm01_L", "X", -r(5, 60)); self.turn("upperleg01_L", "X", -r(0, 10)); self.turn("spine03", "Y", r(-5, 5))
        self.turn("head", "Z", r(-25, 25)); dg = bpy.context.evaluated_depsgraph_get(); M = Matrix.Translation((x, y, lift)) @ Matrix.Rotation(math.radians(face), 4, "Z") @ Matrix.Scale(tall, 4)
        for n, o in self.parts.items():
            if n in ("Lashes", "Tongue", "Teeth"):
                continue
            d = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); q = bpy.data.objects.new(n, d); bpy.context.collection.objects.link(q); q.matrix_world = M @ o.matrix_world
            if n in ("Unitard", "Tie"):
                m = mat(top, .8, 0, 0, 0, 0, 0, .3).copy(); d.materials.clear(); d.materials.append(m); N, L = m.node_tree.nodes, m.node_tree.links; at = N.new("ShaderNodeAttribute"); at.attribute_name = "cloth"; mx = N.new("ShaderNodeMix"); mx.data_type = "RGBA"; cmp = N.new("ShaderNodeMath"); cmp.operation = "COMPARE"; cmp.inputs[1].default_value = 1; cmp.inputs[2].default_value = .5
                L.new(at.outputs["Fac"], cmp.inputs[0]); L.new(cmp.outputs[0], mx.inputs[0]); mx.inputs[6].default_value = hexc(top); mx.inputs[7].default_value = hexc(legs); L.new(mx.outputs[2], N["Principled BSDF"].inputs["Base Color"])
            elif n in ("Hair", "Body", "Head"):
                m = d.materials[0].copy(); d.materials[0] = m; N, L = m.node_tree.nodes, m.node_tree.links; b = next(t for t in N if t.type == "BSDF_PRINCIPLED"); s = b.inputs["Base Color"]; src = s.links[0].from_socket if s.links else None
                mul = N.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"; mul.inputs[0].default_value = 1; c = [min(4, v / w) for v, w in zip(hexc(hair), hexc("#50362a"))] if n == "Hair" else [skin, skin ** 1.25, skin ** 1.5]; mul.inputs[7].default_value = (*c[:3], 1)
                if src:
                    L.new(src, mul.inputs[6])
                out = mul.outputs[2]
                if n == "Body":
                    at = N.new("ShaderNodeAttribute"); at.attribute_name = "cloth"
                    for v, col in ((1, legs), (2, "#17110e")) + (((3, top),) if sleeves else ()):
                        cmp = N.new("ShaderNodeMath"); cmp.operation = "COMPARE"; cmp.inputs[1].default_value = v; cmp.inputs[2].default_value = .5; L.new(at.outputs["Fac"], cmp.inputs[0]); mx = N.new("ShaderNodeMix"); mx.data_type = "RGBA"; L.new(cmp.outputs[0], mx.inputs[0]); L.new(out, mx.inputs[6]); mx.inputs[7].default_value = hexc(col); out = mx.outputs[2]
                L.new(out, s)

    def done(self):
        for o in self.new:
            bpy.data.objects.remove(o)


def guests():
    g = Guests(); T = ["#5e1c28", "#b8b0a2", "#1f3a5a", "#191c22", "#7d6230", "#244f45", "#22242c", "#472a50", "#8a5a66"]; H = ["#1a120d", "#3a2316", "#7a4a26", "#b98a4a", "#8a2f1a"]
    who = [(-2.95, 3.5, 160, "sit"), (-2.0, 3.5, 200, "sit"), (1.05, 3.5, 170, "sit"), (2.0, 3.45, 195, "sit"), (-.7, 5.55, 0, "stand"), (1.9, 5.5, 15, "stand"),  # at and behind the bar
           (-3.9, 2.3, 60, "stand"), (-3.1, 2.75, -40, "stand"), (3.35, 2.5, -70, "stand"), (4.15, 2.2, 100, "stand"), (3.9, 3.1, 10, "stand"), (-.35, 3.05, 150, "stand"), (.35, 3.0, 215, "stand"),
           (-6.1, .3, 85, "sit"), (-6.1, -.5, 100, "sit"), (6.1, -1.7, -85, "sit"), (6.1, -2.5, -100, "sit"), (-1.6, -5.5, 30, "dance"), (-.5, -5.9, -20, "dance"), (.7, -5.5, 170, "dance"), (1.7, -6, 60, "dance"), (-2.7, -5.9, 120, "dance"), (5.3, 1.2, 60, "stand"), (5.6, .5, 130, "stand"),
           (-2.0, 2.15, 30, "stand"), (-1.3, 2.45, -60, "stand"), (1.75, 2.1, -20, "stand"), (2.45, 2.0, 75, "stand"), (-3.4, .2, 95, "stand"), (-3.5, -.6, 60, "stand"), (3.5, -.3, -80, "stand"), (-1.1, 3.45, 185, "sit"), (.2, -4.4, 200, "dance"), (-1.5, -4.7, 140, "dance"), (1.4, -4.6, 210, "dance")]
    for i, (x, y, f, p) in enumerate(who):
        bar_seat = p == "sit" and y > 3; g.add(x, y, f, p, T[(i * 4 + 1) % 9], rnd.choice(["#1c1d26", "#2a2f45", "#3a2a22", "#101014"]), H[(i * 3) % 5], rnd.choice([1, .9, .62, .4, .8]), rnd.uniform(.97, 1.09), (-.07 if bar_seat else -.42) if p == "sit" else 0, rnd.random() < .6)
    g.done()


def render(out, width=2048, samples=256):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.world = bpy.data.worlds.new("w"); s.world.use_nodes = True; s.world.node_tree.nodes["Background"].inputs[0].default_value = (.01, .008, .012, 1)
    room(); bar(); window(); lights(); booth(-6.5, -.1, math.pi / 2, "#1f5a48"); booth(-6.5, -4.4, math.pi / 2, "#1f5a48"); booth(6.5, -2.1, -math.pi / 2, "#7a2436"); booth(-6.4, 4.9, math.pi / 2, "#7a2436")
    armchair(-2.45, 1.0, 1.25, "#b0702a"); armchair(2.6, .9, -1.2, "#b0702a"); armchair(-2.6, -3.1, 2.3, "#1f5a48"); armchair(2.7, -3.1, -2.3, "#1f5a48"); guests()
    c = bpy.data.cameras.new("c"); c.type = "PANO"; c.panorama_type = "EQUIRECTANGULAR"; o = bpy.data.objects.new("c", c); o.location = (0, -1.7, 1.5); o.rotation_euler = (math.pi / 2, 0, 0); s.collection.objects.link(o); s.camera = o
    s.render.engine = "CYCLES"; y = s.cycles; y.samples = samples; y.use_adaptive_sampling = True; y.adaptive_threshold = .03; y.use_denoising = True; y.max_bounces = 8; y.sample_clamp_indirect = 6; y.caustics_reflective = y.caustics_refractive = False
    s.render.resolution_x = width; s.render.resolution_y = width // 2; s.render.image_settings.file_format = "OPEN_EXR"; s.render.filepath = os.path.abspath(out); bpy.ops.render.render(write_still=True)


def blur(src, dst, radius=.0095, exposure=1.3):
    from PIL import Image
    im = bpy.data.images.load(os.path.abspath(src)); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); lin = np.minimum(a.reshape(h, w, 4)[::-1, :, :3], 40) * exposure
    rows, cols, out, N = np.arange(h), np.arange(w), np.zeros_like(lin), 300; wide = 1 / np.maximum(.12, np.cos((rows + .5) / h * np.pi - np.pi / 2))
    for i in range(N if radius else 1):
        t, r = i * 2.399963, np.sqrt((i + .5) / N) * radius
        y = np.clip(np.round(rows + np.sin(t) * r / np.pi * h), 0, h - 1).astype(int); x = np.round(cols[None] + (np.cos(t) * r / (2 * np.pi) * w * wide)[:, None]).astype(int) % w; out += lin[y[:, None], x]
    out /= N if radius else 1; x = out * .75; out = np.clip(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0, 1) ** (1 / 2.2) * 255 + np.random.default_rng(1).uniform(-.5, .5, out.shape)  # film-like highlights
    Image.fromarray(np.clip(np.round(out), 0, 255).astype(np.uint8)).save(dst, quality=90, method=6)


if __name__ == "__main__":
    if sys.argv[1] == "render":
        render(sys.argv[2], *map(int, sys.argv[3:5]))
    else:
        blur(sys.argv[2], sys.argv[3], *map(float, sys.argv[4:6]))
