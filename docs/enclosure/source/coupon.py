"""Fit-test coupon: M3 pilot holes 2.7/2.8/2.9, an M3 nut slot, and knob bores 5.75/5.85/5.95 for the knurled EC11 shaft."""
import math, cadquery as cq
from cadquery import Vector as V
import build as B
from params import *
c = B.box(0, 70, 0, 22, 0, 16)
for i, d in enumerate((2.7, 2.8, 2.9)):          # pilot holes from the top, 8 deep
    c = c.cut(B.cyl(d / 2, 8.01, (8 + i * 10, 11, 16 - 8), (0, 0, 1)))
    c = c.cut(cq.Workplane(cq.Plane(origin=(8 + i * 10, 3.5, 16), xDir=(1, 0, 0), normal=(0, 0, 1))).text(f'{d}', 3.2, -0.5, kind='bold', combine=False).val())
# nut-slot hole: pilot through, nut slot opening to the front face, 4 mm below the top
c = c.cut(B.cyl(INSERT_D / 2, 16.02, (42, 11, -0.01), (0, 0, 1))).cut(B.nut_slot((42, 11, 16 - 6), (0, 0, 1), (0, -1, 0), L=12))
# knob bores (as in the knob: 0.6 lead-in), 15 deep from the top
k = B.box(0, 70, 22, 34, 0, 16)
for i, d in enumerate((5.75, 5.85, 5.95)):
    x = 12 + i * 22
    k = k.cut(B.cyl(d / 2, 15.01, (x, 28, 1), (0, 0, 1))).cut(cq.Solid.makeCone(d / 2 + 0.6, d / 2, 0.6, V(x, 28, 16.01), V(0, 0, -1)))
    k = k.cut(B.box(x - 0.4, x + 0.4, 28, 34.1, 6, 16.1))
    k = k.cut(cq.Workplane(cq.Plane(origin=(x + 9, 28, 16), xDir=(1, 0, 0), normal=(0, 0, 1))).text(f'{d}', 2.8, -0.5, kind='bold', combine=False).val())
c = c.fuse(k).clean()
cq.exporters.export(cq.Workplane().add(c), 'pkg/STL_print/fit_test_coupon.stl', tolerance=0.02, angularTolerance=0.1)
b = c.BoundingBox(); print(round(b.xlen,1), round(b.ylen,1), round(b.zlen,1), round(c.Volume()/1000,1), 'cm3')
