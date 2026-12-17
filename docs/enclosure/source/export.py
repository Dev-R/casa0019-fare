"""Export STEP (assembly position, Z-up), STL (print orientation, Z-up), render STLs (world), DXF and dial artwork."""
import json, sys, os, math
import numpy as np
import cadquery as cq
from cadquery import Vector as V
import build as B
from params import *

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
PKG = sys.argv[2] if len(sys.argv) > 2 else 'pkg'
idx = json.load(open(f'{OUT}/index.json'))
P = {k: cq.Shape.importBrep(f'{OUT}/brep/{k}.brep') for k in idx['parts']}
for d in ('STEP', 'STL_print', 'DXF', 'artwork'): os.makedirs(f'{PKG}/{d}', exist_ok=True)
os.makedirs(f'{OUT}/render_stl', exist_ok=True)

# world (y-up, front +z)  ->  CAD convention (z-up, front -y)
def to_zup(s): return s.rotate(V(0, 0, 0), V(1, 0, 0), 90)
UP = {
 'shell': (0, 0, 1), 'base': (0, -1, 0), 'rear_panel': (0, 0, 1), 'roll_clip': (0, 1, 0), 'bank_tray': (0, 1, 0), 'esp_tray': (0, 1, 0),
 'rail_left': (1, 0, 0), 'rail_right': (-1, 0, 0), 'rail_arch': HEAD_N, 'landing_plate': B.FAC_N,
 'key_base': (0, 1, 0), 'key_frame': (0, 1, 0), 'key_cap': (0, 1, 0), 'knob': (0, 1, 0),
 'head': tuple(-np.array(HEAD_N)), 'dial': HEAD_N, 'dial_spacer': HEAD_N, 'window': HEAD_N, 'bezel': HEAD_N,
 'head_back': tuple(-np.array(HEAD_N)), 'needle': tuple(-np.array(HEAD_N)),
}
UP['dc_strap'] = (0, -1, 0); UP['esp_keeper'] = (0, -1, 0)
NOTES = {
 'shell': 'on its back (open back down); tree supports under the front wall only',
 'base': 'upside down (floor on the bed); no supports', 'rear_panel': 'outside face down (cradle up); no supports', 'roll_clip': 'open side up',
 'bank_tray': 'flat', 'esp_tray': 'flat (lips are a 1.4 mm overhang, no supports)', 'rail_left': 'on its side; small supports under the tube',
 'rail_right': 'on its side; small supports under the tube', 'rail_arch': 'flat contact strip down; small supports',
 'landing_plate': 'flat, countersinks up (black)', 'key_base': 'flat', 'key_frame': 'flat', 'key_cap': 'top up; tree supports inside (from the plate)',
 'knob': 'bore down', 'head': 'face down; no supports', 'dial': 'flat (white)', 'dial_spacer': 'flat', 'window': 'laser-cut 2 mm clear acrylic (DXF) — or print in clear PETG',
 'bezel': 'flat', 'head_back': 'flat', 'needle': 'flat, arm groove up',
}
NOTES['dc_strap'] = 'flat face down, pad up'; NOTES['esp_keeper'] = 'flat top down, fence up'
COLOUR = {'shell': 'chalk white', 'head': 'chalk white', 'base': 'graphite', 'rear_panel': 'graphite', 'roll_clip': 'graphite', 'bank_tray': 'any', 'esp_tray': 'any',
          'rail_left': 'blue', 'rail_right': 'blue', 'rail_arch': 'blue', 'landing_plate': 'black', 'key_base': 'graphite', 'key_frame': 'graphite', 'key_cap': 'blue',
          'knob': 'graphite', 'dc_strap': 'graphite', 'esp_keeper': 'any', 'dial': 'white', 'dial_spacer': 'black', 'window': 'clear', 'bezel': 'black', 'head_back': 'chalk white', 'needle': 'blue'}

def orient(s, up):
    u = np.array(up, float); u /= np.linalg.norm(u); z = np.array([0, 0, 1.0])
    ax = np.cross(u, z); sn = np.linalg.norm(ax); c = float(u @ z)
    if sn < 1e-9:
        if c < 0: s = s.rotate(V(0, 0, 0), V(1, 0, 0), 180)
    else: s = s.rotate(V(0, 0, 0), V(*(ax / sn)), math.degrees(math.atan2(sn, c)))
    b = s.BoundingBox()
    return s.translate(V(-(b.xmin + b.xmax) / 2, -(b.ymin + b.ymax) / 2, -b.zmin))

rows = []
assy = cq.Assembly(name='FARE_RISE256')
cols = {'chalk white': (0.93, 0.92, 0.88), 'graphite': (0.2, 0.21, 0.23), 'blue': (0.88, 0.38, 0.12), 'black': (0.08, 0.08, 0.09), 'white': (0.97, 0.97, 0.95), 'clear': (0.8, 0.9, 1.0), 'any': (0.6, 0.6, 0.62)}
for k, s in P.items():
    z = to_zup(s)
    cq.exporters.export(cq.Workplane().add(z), f'{PKG}/STEP/{k}.step')
    o = orient(s, UP[k])
    cq.exporters.export(cq.Workplane().add(o), f'{PKG}/STL_print/{k}.stl', tolerance=0.03, angularTolerance=0.12)
    cq.exporters.export(cq.Workplane().add(s), f'{OUT}/render_stl/{k}.stl', tolerance=0.05, angularTolerance=0.15)
    b = o.BoundingBox()
    rows.append(dict(part=k, x=round(b.xlen, 1), y=round(b.ylen, 1), z=round(b.zlen, 1), colour=COLOUR.get(k, 'any'), orientation=NOTES[k], volume_cm3=round(s.Volume() / 1000, 1)))
    c = cols[COLOUR.get(k, 'any')]
    assy.add(cq.Workplane().add(z), name=k, color=cq.Color(*c, 0.4 if k == 'window' else 1.0))
assy.save(f'{PKG}/STEP/FARE_RISE256_assembly.step')
# bought-part envelopes for renders
import glob
for f in glob.glob(f'{OUT}/render_stl/ENV_*.stl'): os.remove(f)
for k in idx['env']:
    fn = k.replace(" ", "_").replace("+", "and")
    s = cq.Shape.importBrep(f'{OUT}/brep/ENV_{fn}.brep')
    cq.exporters.export(cq.Workplane().add(s), f'{OUT}/render_stl/ENV_{fn}.stl', tolerance=0.05, angularTolerance=0.15)
for f in glob.glob(f'{PKG}/STEP/tft_clamp_*.step') + glob.glob(f'{PKG}/STL_print/tft_clamp_*.stl') + glob.glob(f'{OUT}/render_stl/tft_clamp_*.stl'): os.remove(f)
json.dump(rows, open(f'{OUT}/parts_table.json', 'w'), indent=1)

# DXF: window (laser-cut acrylic) and rear panel
_, _, win = B.build_head_parts()
cq.exporters.export(cq.Workplane('XY').add(win).section(8.0), f'{PKG}/DXF/window_2mm_clear_acrylic.dxf')
rp = P['rear_panel'].translate(V(0, 0, -(BACK - 1.5)))
cq.exporters.export(cq.Workplane('XY').add(rp).section(0), f'{PKG}/DXF/rear_panel_3mm.dxf')

# dial artwork, 1:1 (print at 100 %, cut along the outline)
R, E, sweep, mx = DIAL_R, DIAL_E, 150, 30
cx, cy = R + 5, R + 5
ang = lambda v: math.radians(-90 - sweep / 2 + sweep * min(v, mx) / mx)
svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{2*R+10}mm" height="{R+E+10}mm" viewBox="0 0 {2*R+10} {R+E+10}" font-family="Inter, Helvetica, Arial, sans-serif">']
svg.append(f'<path d="M {cx-R} {cy+E} L {cx+R} {cy+E} L {cx+R} {cy} A {R} {R} 0 0 0 {cx-R} {cy} Z" fill="#F3F0E8" stroke="#999" stroke-width="0.2"/>')
svg.append(f'<circle cx="{cx}" cy="{cy}" r="6.6" fill="none" stroke="#999" stroke-width="0.2"/>')
rin, rout = R * 0.70, R * 0.80
for i in range(int(mx * 4)):
    v = i / 4; d = 0 if v < 5 else 1 if v < 10 else 2 if v < 20 else 4
    if d and i % (4 // d) == 0:
        a = ang(v); svg.append(f'<line x1="{cx+math.cos(a)*rin:.2f}" y1="{cy+math.sin(a)*rin:.2f}" x2="{cx+math.cos(a+0.05)*rout:.2f}" y2="{cy+math.sin(a+0.05)*rout:.2f}" stroke="#1A1B1E" stroke-width="0.35"/>')
a0, a1 = ang(0), ang(mx)
svg.append(f'<path d="M {cx+math.cos(a0)*rout:.2f} {cy+math.sin(a0)*rout:.2f} A {rout} {rout} 0 0 1 {cx+math.cos(a1)*rout:.2f} {cy+math.sin(a1)*rout:.2f}" fill="none" stroke="#1A1B1E" stroke-width="0.5"/>')
for v in range(0, mx + 1):
    a = ang(v); maj = v % 5 == 0; r1, r2 = R * 0.82, R * (0.93 if maj else 0.88)
    svg.append(f'<line x1="{cx+math.cos(a)*r1:.2f}" y1="{cy+math.sin(a)*r1:.2f}" x2="{cx+math.cos(a)*r2:.2f}" y2="{cy+math.sin(a)*r2:.2f}" stroke="#1A1B1E" stroke-width="{1.0 if maj else 0.45}"/>')
for v in (0, 10, 20, 30):
    a = ang(v); r = R * 0.55
    svg.append(f'<text x="{cx+math.cos(a)*r:.2f}" y="{cy+math.sin(a)*r:.2f}" font-size="{10 if v < 30 else 8.5}" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#1A1B1E">{"0" if v == 0 else ("+30+" if v == 30 else f"+{v}")}</text>')
svg.append(f'<text x="{cx}" y="{cy-R*0.30:.2f}" font-size="6.5" font-weight="700" text-anchor="middle" fill="#1A1B1E">MINUTES</text>')
svg.append(f'<text x="{cx}" y="{cy+E-3:.2f}" font-size="3.2" font-weight="600" text-anchor="middle" fill="#1A1B1E">EXTRA TRAVEL TIME · FARE</text>')
svg.append('</svg>')
open(f'{PKG}/artwork/dial_face_1to1.svg', 'w').write('\n'.join(svg))
print('exported', len(rows))
