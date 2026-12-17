import json, sys
import cadquery as cq
import build as B
from params import *
OUT = 'out'
idx = json.load(open(f'{OUT}/index.json'))
P = {k: cq.Shape.importBrep(f'{OUT}/brep/{k}.brep') for k in idx['parts']}
E = {k: cq.Shape.importBrep(f'{OUT}/brep/ENV_{k.replace(" ", "_").replace("+", "and")}.brep') for k in idx['env']}
cav = B.outer_body().intersect(B.box(-200, 200, BOT, 300, BACK, 300))
Vc = cav.Volume(); used = {}
for k, s in list(P.items()) + [(k, s) for k, s in E.items() if 'zone' not in k]:
    try: v = s.intersect(cav).Volume()
    except Exception: v = 0
    if v > 1: used[k] = v
free = Vc - sum(used.values())
zones = sum(E[k].intersect(cav).Volume() for k in E if 'zone' in k)
r = dict(enclosure_l=round(Vc / 1e6, 2), used_l=round(sum(used.values()) / 1e6, 2), free_l=round(free / 1e6, 2), reserved_cable_zones_l=round(zones / 1e6, 3),
         top=sorted(((k, round(v / 1e3)) for k, v in used.items()), key=lambda x: -x[1])[:10])
json.dump(r, open(f'{OUT}/free_volume.json', 'w'), indent=1); print(r)
