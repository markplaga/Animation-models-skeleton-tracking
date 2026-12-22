"""Adds two-way wrist and ankle hinges to the hinged ("wood") robot in data/robots.json.

Every new sheet is made from the outlines already in the file, 3.175 mm (1/8 in) thick, and uses the
robot's own hinge: the upper link's side sheets turn on the cross-piece's X pins, and the lower link's
front and back sheets turn on its Y pins. Run from the repository root; needs numpy and shapely >= 2.1.
  python3 tools/add_wrists_ankles.py          write the parts
  python3 tools/add_wrists_ankles.py check    report how far each new joint turns before sheets touch
"""
import base64, json, sys
import numpy as np
from shapely import constrained_delaunay_triangles, contains_xy, prepare
from shapely.affinity import translate
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

T = 3.175; FILE = 'data/robots.json'
D = json.load(open(FILE)); W = D['wood']; BY = {b['id']: b for b in W['bodies']}

def raw(part):
    v = np.frombuffer(base64.b64decode(part['v']), '<i2').reshape(-1, 3) / 50
    return v, np.frombuffer(base64.b64decode(part['i']), '<u2').reshape(-1, 3)
def outline(part):
    v, i = raw(part); hi = v[:, 2].max(); t = v[i[:part['face']]]
    g = unary_union([p for p in (Polygon(x[:, :2]) for x in t if (abs(x[:, 2] - hi) < .03).all()) if p.area > 1e-6]).buffer(.02).buffer(-.02).simplify(.015)
    assert g.geom_type == 'Polygon', part['n']; return g
def of(i): return outline(W['parts'][BY[i]['part']])
def widen(g, by, past):  # push everything further out than `past` sideways, leaving the middle alone
    f = lambda ring: [(x + (by if x > past else -by if x < -past else 0), y) for x, y in ring.coords]
    return Polygon(f(g.exterior), [f(r) for r in g.interiors])
def sheet(name, color, g):
    """A flat sheet as a part: faces first, then the charred cut edge."""
    tri, verts, index = [], [], {}
    def at(x, y, z):
        k = (round(x * 50), round(y * 50), round(z * 50)); return index.setdefault(k, len(index)) if k in index or not verts.append(k) else 0
    for t in constrained_delaunay_triangles(g).geoms:
        a, b, c = list(t.exterior.coords)[:3]
        if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0: b, c = c, b
        tri += [[at(*p, T) for p in (a, b, c)], [at(*p, 0) for p in (a, c, b)]]
    face = len(tri)
    for ring in [g.exterior, *g.interiors]:
        c = list(ring.coords)
        if ring.is_ccw != (ring is g.exterior): c = c[::-1]
        for p, q in zip(c, c[1:]): a, b, e, f = at(*p, 0), at(*q, 0), at(*q, T), at(*p, T); tri += [[a, b, e], [a, e, f]]
    W['parts'].append(dict(n=name, c=color, face=face, v=base64.b64encode(np.array(verts, '<i2').tobytes()).decode(), i=base64.b64encode(np.array(tri, '<u2').tobytes()).decode()))
    return len(W['parts']) - 1
def ears(base, drop, foot):
    """An upright sheet with the hinge ring on top. base: half width where it stands, drop: pin to that level."""
    ring = EAR.intersection(box(-9, -4, 9, 9))
    g = unary_union([ring, Polygon([(-3.4, -3.9), (3.4, -3.9), (3.4, -4.6), (base, -7.2), (base, -drop), (-base, -drop), (-base, -7.2), (-3.4, -4.6)])])
    return unary_union([g.buffer(.02).buffer(-.02), foot]).buffer(.02).buffer(-.02).simplify(.015)
EAR = of('forearm_r.front')

KNEE, ELBOW = 78.105, 145.415
ANKLE = KNEE - 44.45          # the upper arm's own length from pin to pin
WRIST = ELBOW - 38.1          # shorter forearm, to keep the arm close to its old length
PALM = WRIST - 7.9375 - T     # underside of the palm
FOOT = 22.225                 # top of the foot

def build():
    if 'ankle_r' in W['joints']: sys.exit('This file already has wrists and ankles.')
    teal, plain = W['parts'][BY['shin_r.front']['part']]['c'], '#e6cd9f'
    colr = lambda i: W['parts'][BY[i]['part']]['c']
    # shin: the upper arm, widened to the old shin's width
    P = dict(shin_side=sheet('Shin side', colr('shin_r.outer'), of('upper_arm_r.outer')))
    for s in ('front', 'back'): P['shin_' + s] = sheet('Shin ' + s, colr('shin_r.' + s), widen(of('upper_arm_r.' + s), T, 7))
    cross = of('knee_cross_r'); P['cross'] = sheet('Ankle cross', colr('knee_cross_r'), widen(cross, T, 5)); same = BY['knee_cross_r']['part']
    drop = ANKLE - FOOT
    P['ankle_ear'] = sheet('Ankle ear', plain, ears(9.5, drop, box(-5.1, -drop - T, 5.1, -drop + 1)))
    # foot top: close the shin's old slots, cut two for the ears (this sheet sits 9.525 mm forward)
    top = Polygon(of('shin_r.foot_top').exterior); y0 = -BY['shin_r.foot_top']['m'][1][3]
    for y in (-11.1125, 11.1125 - T): top = top.difference(box(-5.1, y + y0, 5.1, y + y0 + T))
    P['foot_top'] = sheet('Foot top', colr('shin_r.foot_top'), top)
    # forearm: the upper arm with a shorter box and three narrower fingers
    a, k = 12.7, 12.7 / 3
    side = of('upper_arm_r.outer'); lo = translate(side.intersection(box(-20, -60, 20, -31.76)), 0, 6.35)
    P['fore_side'] = sheet('Forearm side', colr('forearm_r.outer'), unary_union([box(-7.9375, -2 * a, 7.9375, -a), box(-11.1125, -a - 2 * k, 11.1125, -a - k), lo.buffer(.02)]).buffer(.02).buffer(-.03).simplify(.015))
    ring = EAR.intersection(box(-20, -12.75, 20, 9)); plate = box(-11.1125, -2 * a, 11.1125, -a)
    for x in (-11.1125, 11.1125 - T): plate = plate.difference(box(x - .5 * (x < 0), -a - 2 * k, x + T + .5 * (x > 0), -a - k))
    fp = unary_union([ring, plate]).buffer(.02).buffer(-.02).simplify(.015)
    for s in ('front', 'back'): P['fore_' + s] = sheet('Forearm ' + s, colr('forearm_r.' + s), fp)
    # hand: ears straddle the old cap's end tabs, just as the old forearm sheets did
    h = WRIST - PALM; P['wrist_ear'] = sheet('Wrist ear', plain, ears(11.1125, h, box(-1, -8, 1, -7.5)).difference(box(-5.1, -h - 1, 5.1, -h + T)))

    claw = of('forearm_r.claw_right'); P['claw'] = sheet('Claw', colr('forearm_r.claw_right'), claw.intersection(box(-99, -99, 99, T)))  # flush with the palm

    out = []
    for b in W['bodies']:
        limb, _, name = b['id'].partition('.')
        if limb[:-2] not in ('shin', 'forearm'): out.append(b); continue
        s, x = limb[-1], (26.9875 if limb.startswith('shin') else 68.58) * (1 if limb.endswith('r') else -1)
        leg = limb.startswith('shin'); j1, j2 = ('ankle_' + s, 'ankle_sway_' + s) if leg else ('wrist_' + s, 'wrist_sway_' + s); key = 'shin_' if leg else 'fore_'
        if name in ('front', 'back'): b = {**b, 'part': P[key + name]}
        elif name in ('inner', 'outer'):
            m = [r[:] for r in b['m']]; b = {**b, 'part': P[key + 'side'], 'm': m}
        else:
            b = {**b, 'id': ('foot_' if leg else 'hand_') + s + '.' + name.replace('foot_', ''), 'j': b['j'] + [j1, j2], 'm': [r[:] for r in b['m']]}
            if name == 'foot_top': b['part'] = P['foot_top']
            if name.startswith('claw'): b['part'] = P['claw']
            if not leg: b['m'][2][3] += PALM - 103.505
        out.append(b)
        if name == 'front':
            z = ANKLE if leg else WRIST; link = 'foot_' if leg else 'hand_'; up = [[1, 0, 0, x], [0, 0, -1, 0], [0, 1, 0, z]]
            for n, y in (('ear_front', -7.9375), ('ear_back', 11.1125)): m = [r[:] for r in up]; m[1][3] = y; out.append(dict(id=link + s + '.' + n, part=P['ankle_ear' if leg else 'wrist_ear'], m=m, j=b['j'] + [j1, j2]))
            out.append(dict(id=('ankle' if leg else 'wrist') + '_cross_' + s, part=P['cross'] if leg else same, m=[[1, 0, 0, x], [0, 1, 0, 0], [0, 0, 1, z - T / 2]], j=b['j'] + [j1]))
            # positive swing: toes up, hand forward. Limits come from `check`, kept to what a person can do.
            W['joints'][j1] = dict(axis=[-1, 0, 0], at=[x, 0, z], limit=[-40, 40] if leg else [-60, 60])
            W['joints'][j2] = dict(axis=[0, -1, 0], at=[x, 0, z], limit=[-20, 20] if leg else [-25, 25])
    W['bodies'] = out
    used = sorted({b['part'] for b in out}); new = {o: n for n, o in enumerate(used)}
    W['parts'] = [W['parts'][o] for o in used]
    for b in out: b['part'] = new[b['part']]
    json.dump(D, open(FILE, 'w'), separators=(',', ':'))

def check():
    """Turn the lower link and look for its material inside the upper link's sheets, and the reverse."""
    rot = lambda ax, a: (lambda c, s: np.array([[1, 0, 0], [0, c, -s], [0, s, c]]) if ax == 0 else np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]))(np.cos(a), np.sin(a))
    def solid(b):
        g = outline(W['parts'][b['part']]).buffer(-.12); prepare(g); M = np.array(b['m']); xs = np.arange(g.bounds[0], g.bounds[2], .6); ys = np.arange(g.bounds[1], g.bounds[3], .6)
        X, Y = [q.ravel() for q in np.meshgrid(xs, ys)]; k = contains_xy(g, X, Y); e = np.array([p for r in [g.exterior, *g.interiors] for p in [r.interpolate(d).coords[0] for d in np.arange(0, r.length, .4)]])
        q = np.concatenate([np.c_[X[k], Y[k]], e]); p = np.concatenate([np.c_[q, np.full(len(q), z)] for z in (.12, T / 2, T - .12)]); return g, M, p @ M[:, :3].T + M[:, 3]
    def hits(A, B, R, c):
        n = []
        for ida, (_, _, p) in A.items():
            w = (p - c) @ R.T + c
            for idb, (g, M, _) in B.items():
                l = (w - M[:, 3]) @ M[:, :3]; k = (l[:, 2] > .12) & (l[:, 2] < T - .12)
                if k.any() and contains_xy(g, l[k, 0], l[k, 1]).any(): n.append(ida + ' x ' + idb)
        return n
    for up, lo, j in (('shin_r', 'foot_r', 'ankle'), ('forearm_r', 'hand_r', 'wrist')):
        A, B, C = [{b['id']: solid(b) for b in W['bodies'] if b['id'].startswith(k)} for k in (lo + '.', up + '.', j + '_cross_r')]; c = np.array(W['joints'][j + '_r']['at'])
        print(j, 'at rest:', hits(A, B, np.eye(3), c) + hits(A, C, np.eye(3), c) + hits(C, B, np.eye(3), c) or 'clear')
        for ax, sway in ((0, 0), (1, 0)):
            for sgn in (1, -1):
                a = 0
                while a < 95:
                    R = rot(ax, -np.radians(sgn * (a + 5))); h = hits(A, B, R, c) + hits(B, A, R.T, c) + (hits(A, C, R, c) if ax else hits(C, B, R, c))
                    if h: break
                    a += 5
                print(' ', ['swing', 'sway'][ax], sgn * a, 'then', h[:3])
        L = W['joints']; bad = []
        for a in L[j + '_r']['limit']:
            for b in L[j + '_sway_r']['limit']: R = rot(0, -np.radians(a)) @ rot(1, -np.radians(b)); bad += [(a, b, h) for h in hits(A, B, R, c) + hits(B, A, R.T, c)]
        print('  both at their limits:', bad or 'clear')
check() if sys.argv[1:] == ['check'] else build()
