"""needle + arm swept over the whole scale (0..30+ min) against the dial stack"""
import json, cadquery as cq
from cadquery import Vector as V
import build as B
from params import *
P = {k: cq.Shape.importBrep(f'out/brep/{k}.brep') for k in ('needle', 'dial', 'dial_spacer', 'window', 'bezel', 'head')}
arm = cq.Shape.importBrep('out/brep/ENV_servo_spline_and_arm.brep')
o = B.head_pt(0, HEAD_TC, 0); n = V(*HEAD_N)
bad = []
for mins in range(0, 360, 15):
    d = mins
    for name, sh in (('needle', P['needle']), ('arm', arm)):
        r = sh.rotate(V(*o), V(*o) + n, -d)
        for k in ('dial', 'dial_spacer', 'window', 'bezel', 'head'):
            v = r.intersect(P[k]).Volume()
            if v > 0.05: bad.append((mins, name, k, round(v, 2)))
print('sweep clashes:', bad)
