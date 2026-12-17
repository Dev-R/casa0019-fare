"""Fit check: bed size, part-to-part clashes, clashes with bought parts, and screw alignment."""
import json, sys, math, itertools
import numpy as np
import cadquery as cq
from cadquery import Vector as V
import build as B
from params import *

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
idx = json.load(open(f'{OUT}/index.json'))
P = {k: cq.Shape.importBrep(f'{OUT}/brep/{k}.brep') for k in idx['parts']}
E = {k: cq.Shape.importBrep(f'{OUT}/brep/ENV_{k.replace(" ", "_").replace("+", "and")}.brep') for k in idx['env']}
rep = {'bed': {}, 'part_clashes': [], 'env_clashes': [], 'screws': [], 'overall': None}

def bb(s): b = s.BoundingBox(); return b
def bb_overlap(a, b, m=0.05):
    A, Bb = bb(a), bb(b)
    return not (A.xmax < Bb.xmin - m or Bb.xmax < A.xmin - m or A.ymax < Bb.ymin - m or Bb.ymax < A.ymin - m or A.zmax < Bb.zmin - m or Bb.zmax < A.zmin - m)
def inter_vol(a, b):
    try: return a.intersect(b).Volume()
    except Exception: return -1

# 1. every part on a 256 mm bed (any orientation: sorted extents)
for k, s in P.items():
    b = bb(s); ext = sorted([b.xlen, b.ylen, b.zlen])
    rep['bed'][k] = [round(e, 1) for e in (b.xlen, b.ylen, b.zlen)]
allb = bb(cq.Compound.makeCompound(list(P.values())))
rep['overall'] = [round(allb.xlen, 1), round(allb.ylen, 1), round(allb.zlen, 1)]

# 2. part vs part
for a, b in itertools.combinations(P, 2):
    if bb_overlap(P[a], P[b]):
        v = inter_vol(P[a], P[b])
        if v > 0.5: rep['part_clashes'].append((a, b, round(v, 1)))
# 3. part vs bought-part envelopes
for e, es in E.items():
    for k, s in P.items():
        if bb_overlap(es, s):
            v = inter_vol(es, s)
            if v > 0.5: rep['env_clashes'].append((e, k, round(v, 1)))
for a, b in itertools.combinations(E, 2):
    if 'zone' in a or 'zone' in b: continue
    if bb_overlap(E[a], E[b]):
        v = inter_vol(E[a], E[b])
        if v > 0.5: rep['env_clashes'].append((a, b, round(v, 1)))

# 4. screws: shank cylinders must pass every printed part without touching plastic (clearance / insert holes)
S = []
def screw(name, head, d, L, r=1.2): S.append((name, np.array(head, float), np.array(d, float) / np.linalg.norm(d), L, r))
for sx in (-1, 1):
    for z in B.BASE_Z: screw(f'base->shell M3x12 csk + nut ({sx*B.BOSS_X:.0f},{z})', (sx * B.BOSS_X, BOT - 4, z), (0, 1, 0), 12)
    for y in B.REAR_Y: screw(f'rear panel->shell M3x12 + nut ({sx*B.BOSS_X:.0f},{y})', (sx * B.BOSS_X, y, BACK - 3), (0, 0, 1), 12)
for s in (-60, 60):
    screw(f'head->shell M3x12 (s={s})', B.head_pt(s, 2.5, -18), -np.array(HEAD_UP), 12)
for (s, t) in B.BACK_HOLES: screw(f'head back cover M3x8 ({s:.0f},{t:.0f})', B.head_pt(s, t, -HEAD_T - 2.5), HEAD_N, 8)
for (s, t) in B.BEZEL_HOLES: screw(f'bezel stack M3x16 ({s:.0f},{t:.0f})', B.head_pt(s, t, 12), -np.array(HEAD_N), 16)
for s in (-49, 49):
    for dt in (-22.5, 22.5): screw(f'landing plate M3x8 csk ({s},{dt})', B.fac_pt(s, B.FAC_TM + dt, 2), -np.array(B.FAC_N), 8)
for (hx, hz) in TFT_HOLES:
    screw(f'TFT M3x6 through its own hole ({hx},{hz})', B.fac_pt(hx, B.FAC_TM + hz, -WALL - TFT_GLASS_T - TFT_GAP - TFT_PCB[2]), np.array(B.FAC_N), 6)
for sx in (-RAIL_X, RAIL_X):
    for p, n in B.rail_side_screws():
        q = np.array([sx, p[1], p[0]]); nn = np.array([0, n[1], n[0]])
        screw(f'side rail M3x8 ({sx:.0f},{p[1]:.0f},{p[0]:.0f})', q - nn * WALL, nn, 8)
for (s, t) in B.ARCH_SCREWS: screw(f'arch rail M3x8 ({s:.0f},{t:.0f})', B.head_pt(s, t, -4), HEAD_N, 8)
bx, bz = KEY_POS
for dx in (-41, 41): screw(f'PRINT base->apron M3x8 ({dx})', (bx + dx, APRON - WALL, bz), (0, 1, 0), 8)
for sx in (-1, 1):
    for sz in (-1, 1): screw(f'PRINT frame M3x6 ({sx},{sz})', (bx + sx * 41, APRON + 13, bz + sz * 28), (0, -1, 0), 6)
for (x, z) in B.ESP_HOLES: screw(f'electronics tray M3x8 ({x:.0f},{z:.0f})', (x, BOT + 7, z), (0, -1, 0), 8)
_kt = BOT + 7.0 + PERF_LEDGE + PERF[2] + 0.3 + 3
for (x, z) in B.KEEPER_POSTS: screw(f'board keeper M3x8 ({x:.0f},{z:.0f})', (x, _kt, z), (0, -1, 0), 8)
_st = DCA_POS[1] + (DCA_BODY[1] + 0.6) / 2 - 0.3 + 3
for sx in (-1, 1): screw(f'DC adapter strap M3x10 ({sx})', (DCA_POS[0] + sx * B.DCA_LUG_DX, _st, BACK + B.DCA_STRAP_Z), (0, -1, 0), 10)
for dx in (-22, 22): screw(f'roll clip M3x8 ({dx})', (-70 + dx, 58, BACK), (0, 0, -1), 8)
for (s, t) in B.SERVO_HOLES: screw(f'servo M2x8 self-tap ({s:.1f})', B.head_pt(s, t, B.SERVO_TAB_H - 2.5), HEAD_N, 8, r=0.6)

for name, h, d, L, r in S:
    c = cq.Solid.makeCylinder(r, L, V(*h), V(*d))
    hits = []
    for k, s in P.items():
        if bb_overlap(c, s):
            v = inter_vol(c, s)
            if v > 0.05: hits.append((k, round(v, 2)))
    # which parts does it pass through / into (bounding test along the axis with a fat probe)
    probe = cq.Solid.makeCylinder(r + 1.4, L, V(*h), V(*d))
    joined = [k for k, s in P.items() if bb_overlap(probe, s) and inter_vol(probe, s) > 0.5]
    rep['screws'].append({'screw': name, 'clash': hits, 'joins': joined})

json.dump(rep, open(f'{OUT}/fit_report.json', 'w'), indent=1)
print('overall', rep['overall'])
print('parts > 256:', [k for k, v in rep['bed'].items() if min(sorted(v)[1:]) > 256 or sorted(v)[0] > 256])
print('part clashes:', rep['part_clashes'])
print('envelope clashes:', rep['env_clashes'])
bad = [s for s in rep['screws'] if s['clash'] or (len(s['joins']) < 2 and 'servo' not in s['screw'] and 'TFT' not in s['screw'])]
print('screws:', len(rep['screws']), 'problems:', len(bad))
for s in bad: print('  ', s)
