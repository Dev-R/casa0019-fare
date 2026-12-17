"""FARE · RISE 256 — parametric CAD for every printed part.  Run:  python3 build.py
Produces STEP + STL per part, an assembly STEP, fit-check report and DXFs for the laser-cut window."""
import math, json, os, sys
import numpy as np
import cadquery as cq
from cadquery import Vector as V
from OCP.gp import gp_Trsf
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from params import *

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- helpers
def tf(shape, o, U, Vv, W):
    t = gp_Trsf()
    t.SetValues(U[0], Vv[0], W[0], o[0], U[1], Vv[1], W[1], o[1], U[2], Vv[2], W[2], o[2])
    return cq.Shape.cast(BRepBuilderAPI_Transform(shape.wrapped, t, True).Shape())

def box(x0, x1, y0, y1, z0, z1):
    return cq.Solid.makeBox(x1 - x0, y1 - y0, z1 - z0, V(x0, y0, z0))
def cbox(c, s):  # centred box
    return box(c[0] - s[0] / 2, c[0] + s[0] / 2, c[1] - s[1] / 2, c[1] + s[1] / 2, c[2] - s[2] / 2, c[2] + s[2] / 2)
def cyl(r, h, base, d):
    d = np.array(d, float); d /= np.linalg.norm(d)
    return cq.Solid.makeCylinder(r, h, V(*base), V(*d))
def rrect(cx, cy, w, h, r, depth, plane='XY', z0=0):  # rounded rectangle prism in a named plane
    return cq.Workplane(plane, origin=(0, 0, 0)).workplane(offset=z0).center(cx, cy).rect(w, h).extrude(depth).edges('|Z' if plane == 'XY' else ('|Y' if plane == 'XZ' else '|X')).fillet(r).val()
def nut_slot(o, axis, open_dir, L=14.0):
    """captive M3 hex-nut pocket centred at o, nut axis along `axis`, slid in from `open_dir`"""
    a = np.array(axis, float); a /= np.linalg.norm(a); u = np.array(open_dir, float); u /= np.linalg.norm(u); v = np.cross(a, u)
    T = M3_NUT_T + 0.4
    hx = cq.Workplane('XY').polygon(6, M3_NUT_AF / math.cos(math.pi / 6)).extrude(T).val().translate(V(0, 0, -T / 2))
    sl = box(0, L, -M3_NUT_AF / 2, M3_NUT_AF / 2, -T / 2, T / 2)
    return tf(hx.fuse(sl), o, tuple(u), tuple(v), tuple(a))
BOSS_X = HX - WALL - 5.0          # base / rear-panel screw bosses (r 5.5 so a nut slot fits)
BOSS_R = 5.5
def U(*shapes):
    s = shapes[0]
    for x in shapes[1:]: s = s.fuse(x)
    return s.clean()
def vol(s): return s.Volume()

# frames: local (s, t, h) -> world
HEAD_O = (0.0, P3[1], P3[0])
def to_head(shape): return tf(shape, HEAD_O, (1, 0, 0), HEAD_UP, HEAD_N)
def head_pt(s, t, h): return np.array(HEAD_O) + s * np.array([1, 0, 0]) + t * np.array(HEAD_UP) + h * np.array(HEAD_N)
FAC_O = (0.0, APRON, ZA)
FAC_D = (0.0, math.sin(FAC), -math.cos(FAC))
FAC_N = (0.0, math.cos(FAC), math.sin(FAC))
FAC_TM = (FILLET_APRON * math.tan(FAC / 2) + L_FACET) / 2      # middle of the flat part of the facet
def to_fac(shape): return tf(shape, FAC_O, (1, 0, 0), FAC_D, FAC_N)
def fac_pt(s, t, h): return np.array(FAC_O) + s * np.array([1, 0, 0]) + t * np.array(FAC_D) + h * np.array(FAC_N)

def fillet_profile(pts, radii, plane):
    n = len(pts); P = [np.array(p, float) for p in pts]; T = []
    for i in range(n):
        p, a, b = P[i], P[i - 1], P[(i + 1) % n]
        ua, ub = (a - p) / np.linalg.norm(a - p), (b - p) / np.linalg.norm(b - p)
        th = math.acos(max(-1, min(1, float(ua @ ub)))); r = radii[i]
        if r <= 0: T.append((p, p, None)); continue
        d = r / math.tan(th / 2); t1, t2 = p + ua * d, p + ub * d
        bis = (ua + ub) / np.linalg.norm(ua + ub); c = p + bis * (r / math.sin(th / 2))
        m = c + (p - c) / np.linalg.norm(p - c) * r
        T.append((t1, t2, m))
    wp = cq.Workplane(plane).moveTo(*T[0][1])
    for i in range(1, n + 1):
        t1, t2, m = T[i % n]
        wp = wp.lineTo(*t1)
        if m is not None: wp = wp.threePointArc(tuple(m), tuple(t2))
    return wp.close()

def side_plane(x0): return cq.Plane(origin=(x0, 0, 0), xDir=(0, 0, -1), normal=(1, 0, 0))  # local (u=-z, v=y)
def zy(p): return (-p[0], p[1])

# ---------------------------------------------------------------- shell
def line_int(p1, d1, p2, d2):
    A = np.array([[d1[0], -d2[0]], [d1[1], -d2[1]]]); s = np.linalg.solve(A, np.array(p2) - np.array(p1))
    return np.array(p1) + s[0] * np.array(d1)

_HBY = HB[1] + (BACK - HB[0]) * HEAD_N[1] / HEAD_N[2]
prof_out = [(FRONT, BOT), (FRONT, APRON), (ZA, APRON), P3, (BACK, _HBY), (BACK, BOT)]
rad_out = [3, 6, FILLET_APRON, 1.0, 5, 3]
def outer_body():
    w = fillet_profile([zy(p) for p in prof_out], rad_out, side_plane(-HX))
    s = w.extrude(2 * HX)
    try: s = s.faces('<X or >X').edges().fillet(SIDE_EDGE_R)
    except Exception as e: print('side fillet skipped', e)
    return s.val()

nf = np.array([math.sin(FAC), math.cos(FAC)]); df = np.array([-math.cos(FAC), math.sin(FAC)])
upz = np.array([HEAD_UP[2], HEAD_UP[1]]); nz = np.array([HEAD_N[2], HEAD_N[1]])
A_in = line_int((0, APRON - WALL), (1, 0), np.array([ZA, APRON]) - WALL * nf, df)
P3_in = line_int(A_in, df, np.array(P3) - WALL * upz, -nz)
BK_in = P3_in + (-nz) * ((P3_in[0] - (BACK - 6)) / nz[0])
prof_in = [(FRONT - WALL, BOT - 6), (FRONT - WALL, APRON - WALL), tuple(A_in), tuple(P3_in), tuple(BK_in), (BACK - 6, BOT - 6)]
rad_in = [0, 3, FILLET_APRON + WALL, 0.5, 0, 0]

BASE_Z = (108, 30, -48)
REAR_Y = (24, 100)
def build_shell():
    outer = outer_body()
    cav = fillet_profile([zy(p) for p in prof_in], rad_in, side_plane(-HX + WALL)).extrude(2 * (HX - WALL)).val()
    sh = outer.cut(cav)
    adds, cuts = [], []
    # receipt mouth: a cup behind the front wall, recessed panel with the printer cut-out
    px, py = PRN_POS; mw, mh, md = MOUTH
    adds.append(box(px - mw / 2 - 3, px + mw / 2 + 3, BOT, APRON - WALL + 0.01, FRONT - md - PRN_PANEL_T, FRONT - 1))
    cuts.append(cq.Workplane('XY').box(mw, mh, md + 1).edges('|Z').fillet(9).val().translate(V(px, py, FRONT - md + (md + 1) / 2)))
    cuts.append(cbox((px, py, FRONT - md - PRN_PANEL_T / 2), (PRN_CUTOUT[0] + FIT, PRN_CUTOUT[1] + FIT, PRN_PANEL_T + 0.4)))
    # encoder hole and PRINT-key wire hole + key fixing screws through the apron
    kx, kz = KNOB_POS; cuts.append(cyl(EC11_BUSH_D / 2 + 0.25, 10, (kx, APRON - 5, kz), (0, 1, 0)))
    cuts.append(cyl(9.5, WALL - EC11_PANEL_T + 0.01, (kx, APRON - WALL - 0.01, kz), (0, 1, 0)))
    # printer flange holes (optional M2.5 self-tapping screws; the printer's own spring clips are the main fixing)
    for (dx, dy) in PRN_EAR_HOLES: cuts.append(cyl(1.15, PRN_PANEL_T + 2, (px + dx, py + dy, FRONT - md - PRN_PANEL_T - 1), (0, 0, 1)))
    # programming slot for the ESP32 USB-C in the left side wall
    uy = BOT + 20.0; uz = PERF_C[1]; ul, uh = USB_SLOT
    cuts.append(U(box(-HX - 1, -HX + WALL + 0.6, uy - uh / 2, uy + uh / 2, uz - ul / 2 + uh / 2, uz + ul / 2 - uh / 2),
                  cyl(uh / 2, WALL + 1.6, (-HX - 1, uy, uz - ul / 2 + uh / 2), (1, 0, 0)), cyl(uh / 2, WALL + 1.6, (-HX - 1, uy, uz + ul / 2 - uh / 2), (1, 0, 0))))
    bx, bz = KEY_POS; cuts.append(cyl(6, 10, (bx, APRON - 5, bz), (0, 1, 0)))
    for dx in (-41, 41): cuts.append(cyl(M3_CLEAR / 2, 10, (bx + dx, APRON - 5, bz), (0, 1, 0)))
    # screen window + landing-plate / TFT clamp bosses under the facet
    win = to_fac(cbox((TFT_AA_SHIFT, FAC_TM, 0), (62, 47, 20)))
    cuts.append(win)
    for s in (-49, 49):                      # landing-plate screws: M3x8 countersunk into pilot bosses
        for dt in (-22.5, 22.5):
            boss_len = TFT_GLASS_T + TFT_PCB[2] - 0.3
            adds.append(to_fac(cyl(3.5, boss_len + 0.5, (s, FAC_TM + dt, -WALL + 0.5), (0, 0, -1))))
            cuts.append(to_fac(cyl(INSERT_D / 2, 8.0, (s, FAC_TM + dt, 0.01), (0, 0, -1))))
    sd = TFT_GLASS_T + TFT_GAP              # TFT hangs on its own 4 holes: M3x6 up into standoffs
    for (hx, hz) in TFT_HOLES:
        adds.append(to_fac(cyl(2.9, sd + 0.5, (hx, FAC_TM + hz, -WALL + 0.5), (0, 0, -1))))
        cuts.append(to_fac(cyl(INSERT_D / 2, 6.0, (hx, FAC_TM + hz, -WALL - sd - 0.01), (0, 0, 1))))
    # rail screw holes (side rails) — positions shared with the rails
    for p, n in rail_side_screws():
        for sx in (-RAIL_X, RAIL_X):
            q = np.array([sx, p[1], p[0]]); nn = np.array([0, n[1], n[0]])
            cuts.append(cyl(M3_CLEAR / 2, 12, tuple(q - nn * 8), tuple(nn)))
    # head fixing bosses under the shelf + servo cable hole
    for s in (-60, 60):
        adds.append(to_head(cyl(4, 8.5, (s, -WALL + 0.5, -18), (0, -1, 0))))
        cuts.append(to_head(cyl(M3_CLEAR / 2, 6, (s, 1, -18), (0, -1, 0))))
        cuts.append(to_head(cyl(INSERT_D / 2, INSERT_DEPTH, (s, -WALL - 8, -18), (0, 1, 0))))
    cuts.append(to_head(cyl(7, 12, (30, 3, -20), (0, -1, 0))))
    # base fixing bosses (inserts from below) on the side walls
    for sx in (-1, 1):
        for z in BASE_Z:
            x = sx * BOSS_X
            adds.append(cyl(BOSS_R, 14, (x, BOT, z), (0, 1, 0)))
            cuts.append(cyl(INSERT_D / 2, 13.5, (x, BOT - 0.01, z), (0, 1, 0)))
            cuts.append(nut_slot((x, BOT + 4.5, z), (0, 1, 0), (-sx, 0, 0)))
    # rear-panel bosses (M3 screws from the back, nut slot or straight into the pilot)
    for sx in (-1, 1):
        for y in REAR_Y:
            x = sx * BOSS_X
            adds.append(cyl(BOSS_R, 13, (x, y, BACK), (0, 0, 1)))
            cuts.append(cyl(INSERT_D / 2, 12.5, (x, y, BACK - 0.01), (0, 0, 1)))
            cuts.append(nut_slot((x, y, BACK + 5.5), (0, 0, 1), (-sx, 0, 0)))
    sh = U(sh, *adds)
    for c in cuts: sh = sh.cut(c)
    return sh.clean(), outer

# ---------------------------------------------------------------- rails
def rail_side_path():
    """points (z, y) of the rail centre on each side, front to the head"""
    r_in = FILLET_APRON - RAIL_OFF
    tl = FILLET_APRON * math.tan(FAC / 2)
    C = np.array([ZA + tl, APRON + FILLET_APRON])
    pts = [np.array([z, APRON + RAIL_OFF]) for z in np.linspace(FRONT - 7, ZA + tl, 8)]
    for a in np.linspace(0, FAC, 7)[1:]: pts.append(C + r_in * np.array([-math.sin(a), -math.cos(a)]))
    t2 = np.array([ZA, APRON]) + tl * df
    for k in np.linspace(6, L_FACET - tl - 3, 8): pts.append(t2 + k * df + RAIL_OFF * nf)
    return pts
def rail_side_screws():
    """(point on outer surface (z,y), outward normal (z,y))"""
    tl = FILLET_APRON * math.tan(FAC / 2); a0 = np.array([ZA, APRON])
    return [(np.array([105.0, APRON]), np.array([0.0, 1.0])), (np.array([72.0, APRON]), np.array([0.0, 1.0])),
            (a0 + 35 * df, nf), (a0 + 75 * df, nf)]
def arch_pts():
    P = [(-RAIL_X, 3), (-RAIL_X + 10, 6), (-RAIL_ARCH_R - 3, 11), (-RAIL_ARCH_R, 19), (-RAIL_ARCH_R, HEAD_TC)]
    P += [(RAIL_ARCH_R * math.cos(math.radians(a)), HEAD_TC + RAIL_ARCH_R * math.sin(math.radians(a))) for a in range(174, 5, -6)]
    P += [(-x, t) for (x, t) in reversed(P[:5])]
    return P
ARCH_SCREWS = [(RAIL_ARCH_R * math.cos(math.radians(a)), HEAD_TC + RAIL_ARCH_R * math.sin(math.radians(a))) for a in (20, 90, 160)] + [(-RAIL_ARCH_R, 20), (RAIL_ARCH_R, 20)]

def sweep(points3):
    vs = [V(*p) for p in points3]
    path = cq.Wire.assembleEdges([cq.Edge.makeSpline(vs)])
    t0 = (vs[1] - vs[0]).normalized()
    prof = cq.Wire.makeCircle(RAIL_R, vs[0], t0)
    return cq.Solid.sweep(prof, [], path, True)

def build_rails(shell_outer, head_outer):
    rails = {}
    head_join = [head_pt(sx, 3, RAIL_OFF) for sx in (-RAIL_X, RAIL_X)]
    for side, sx in (('L', -RAIL_X), ('R', RAIL_X)):
        pts = [(sx, p[1], p[0]) for p in rail_side_path()]
        hj = head_join[0] if sx < 0 else head_join[1]
        pts.append((sx, hj[1], hj[2]))
        r = sweep(pts).fuse(cq.Solid.makeSphere(RAIL_R, V(*pts[0]))).clean()
        r = r.cut(shell_outer).cut(head_outer)
        for p, n in rail_side_screws():
            q = np.array([sx, p[1], p[0]]); nn = np.array([0, n[1], n[0]])
            r = r.cut(cyl(INSERT_D / 2, INSERT_DEPTH, tuple(q - nn * 0.5), tuple(nn)))
        rails[side] = r.clean()
    pts = [head_pt(s, t, RAIL_OFF) for (s, t) in arch_pts()]
    a = sweep([tuple(p) for p in pts]).cut(head_outer).cut(shell_outer).cut(rails['L']).cut(rails['R'])
    for (s, t) in ARCH_SCREWS:
        a = a.cut(to_head(cyl(INSERT_D / 2, INSERT_DEPTH, (s, t, -0.5), (0, 0, 1))))
    rails['arch'] = a.clean()
    return rails

# ---------------------------------------------------------------- head (built in head-local s,t,h)
def arch_face(hr, tc, z0, z1, plane_off=0):
    w = (cq.Workplane('XY').workplane(offset=z0).moveTo(-hr, plane_off).lineTo(hr, plane_off).lineTo(hr, tc)
         .threePointArc((0, tc + hr), (-hr, tc)).close())
    return w.extrude(z1 - z0).val()
def dial_shape(r, z0, z1, below=DIAL_E):
    tc = HEAD_TC
    w = (cq.Workplane('XY').workplane(offset=z0).moveTo(-r, tc - below).lineTo(r, tc - below).lineTo(r, tc)
         .threePointArc((0, tc + r), (-r, tc)).close())
    return w.extrude(z1 - z0).val()
def local_cyl(r, h, s, t, h0, d=(0, 0, 1)): return cyl(r, h, (s, t, h0), d)

FACE_T = 4.0
BEZEL_HOLES = [(80.5 * math.cos(math.radians(a)), HEAD_TC + 80.5 * math.sin(math.radians(a))) for a in (20, 70, 110, 160)] + [(-62, 7.0), (62, 7.0)]
BACK_HOLES = [(-95.5, 9), (95.5, 9), (-67.5, HEAD_TC + 67.5), (67.5, HEAD_TC + 67.5)]
def sv_pt(x, y, z):
    """servo-model point -> head-local (s, t, h); body lies towards +s"""
    return (-(x - SERVO_SPLINE_XZ[0]), HEAD_TC + (z - SERVO_SPLINE_XZ[1]), y - SERVO_TIP_Y + SERVO_TIP_H)
def sv_box(x0, x1, y0, y1, z0, z1, grow=0.0):
    a, b = sv_pt(x0, y0, z0), sv_pt(x1, y1, z1)
    return box(min(a[0], b[0]) - grow, max(a[0], b[0]) + grow, min(a[1], b[1]) - grow, max(a[1], b[1]) + grow, min(a[2], b[2]) - grow, max(a[2], b[2]) + grow)
_hx = (SERVO_TAB_SPAN - SERVO_HOLE_SPACING) / 2
SERVO_HOLES = [sv_pt(_hx, 0, SERVO_SPLINE_XZ[1])[:2], sv_pt(SERVO_TAB_SPAN - _hx, 0, SERVO_SPLINE_XZ[1])[:2]]
SERVO_TAB_H = sv_pt(0, SERVO_TAB_Y[1], 0)[2]          # tab top face
SERVO_CAP_H = sv_pt(0, SERVO_TOWER[-1][3], 0)[2]      # top of the gear cap = where the arm hub sits
HORN_TOP_H = SERVO_CAP_H + HORN_HUB_H

def build_head_local():
    outer = arch_face(HEAD_HR, HEAD_TC, -HEAD_T, 0)
    try: outer = cq.Workplane().add(outer).faces('>Z').edges().fillet(2.5).val()
    except Exception as e: print('head fillet skipped', e)
    cav = arch_face(HEAD_HR - 2.5, HEAD_TC, -HEAD_T - 1, -FACE_T, plane_off=2.5)
    h = outer.cut(cav)
    adds, cuts = [], []
    cuts.append(dial_shape(DIAL_R + 0.3, -2, 1))
    cuts.append(local_cyl(6.5, 10, 0, HEAD_TC, -8))                       # arm hub through the face
    for tw in SERVO_TOWER:                                                 # pockets for the gear housing
        x0, x1, y0, y1, z0, z1 = tw
        cuts.append(sv_box(x0, x1, y0 - 8, y1 + 0.3, z0, z1, grow=0.4))
    for (s, t) in SERVO_HOLES:
        adds.append(local_cyl(2.2, -SERVO_TAB_H - FACE_T + 0.01, s, t, SERVO_TAB_H, (0, 0, 1)))
        cuts.append(local_cyl(M2_PILOT / 2, 8, s, t, SERVO_TAB_H - 0.01))
    for (s, t) in BEZEL_HOLES:
        adds.append(local_cyl(4, 6.5, s, t, -FACE_T - 6, (0, 0, 1)))
        cuts.append(local_cyl(INSERT_D / 2, INSERT_DEPTH + 1, s, t, -INSERT_DEPTH - 1 + 0.01))
    for (s, t) in ARCH_SCREWS: cuts.append(local_cyl(M3_CLEAR / 2, 10, s, t, -8))
    for (s, t) in BACK_HOLES:
        adds.append(local_cyl(4, 10, s, t, -HEAD_T))
        cuts.append(local_cyl(INSERT_D / 2, INSERT_DEPTH, s, t, -HEAD_T - 0.01))
    for s in (-60, 60): cuts.append(local_cyl(M3_CLEAR / 2, 10, s, -1, -18, (0, 1, 0)))
    cuts.append(local_cyl(7, 10, 30, -1, -20, (0, 1, 0)))
    h = U(h, *adds)
    for c in cuts: h = h.cut(c)
    return h.clean(), outer

def build_head_parts():
    head_l, head_outer_l = build_head_local()
    dial = dial_shape(DIAL_R, -2, 0).cut(local_cyl(6.6, 5, 0, HEAD_TC, -3))
    spacer = dial_shape(DIAL_R + BEZEL_W, 0, 7, below=DIAL_E + BEZEL_W).cut(dial_shape(DIAL_R + 0.5, -1, 8, below=DIAL_E + 0.5))
    window2d = dial_shape(DIAL_R + BEZEL_W, 7, 9, below=DIAL_E + BEZEL_W)
    bezel = dial_shape(DIAL_R + BEZEL_W, 9, 12, below=DIAL_E + BEZEL_W).cut(dial_shape(DIAL_R - 2.5, 8, 13, below=DIAL_E - 2.5))
    for (s, t) in BEZEL_HOLES:
        for part in ('spacer', 'window', 'bezel'):
            c = local_cyl(M3_CLEAR / 2, 20, s, t, -1)
            if part == 'spacer': spacer = spacer.cut(c)
            elif part == 'window': window2d = window2d.cut(c)
            else: bezel = bezel.cut(c)
    backc = arch_face(HEAD_HR - 0.2, HEAD_TC, -HEAD_T - 2.5, -HEAD_T, plane_off=0.2)
    for (s, t) in BACK_HOLES: backc = backc.cut(local_cyl(M3_CLEAR / 2, 6, s, t, -HEAD_T - 4))
    backc = backc.cut(cbox((0, 60, -HEAD_T - 1.25), (50, 4, 4)))   # finger slot
    # needle: hub on the servo horn, counterweight tail; slot underneath keys onto a single-arm horn
    L = DIAL_R * 0.82
    n0 = HORN_TOP_H - 0.8                     # needle underside: 0.8 mm groove over the (single) arm
    al = HORN_L / 2 + 0.6                      # arm reach from the shaft centre (one side snipped off)
    TAIL = 11.0                                # counterweight; tail + disc stays inside r 16.5 so it clears the dial ring
    nd = cq.Workplane('XY').workplane(offset=n0).polyline([(-3.4, -TAIL), (3.4, -TAIL), (3.4, 0), (1.0, L), (-1.0, L), (-3.4, 0)]).close().extrude(2.2).val()
    nd = U(nd, local_cyl(7, 2.2, 0, 0, n0), local_cyl(5, 2.2, 0, -TAIL, n0))
    gh, gt = HORN_W_HUB / 2 + 0.5, HORN_W_TIP / 2 + 0.45          # loose enough for a ruler-measured arm
    groove = cq.Workplane('XY').workplane(offset=n0 - 0.01).polyline([(-gh, 0), (gh, 0), (gt, al + 0.4), (-gt, al + 0.4)]).close().extrude(0.81).val()
    nd = nd.cut(groove).cut(local_cyl(gh, 0.81, 0, 0, n0 - 0.01)).cut(local_cyl(1.25, 10, 0, 0, n0 - 3))
    # rotate needle to +6 min reading (scale 0..30 over 150 deg, 0 at -75 deg)
    ang = -75 + 150 * 6 / 30
    nd = nd.rotate(V(0, 0, 0), V(0, 0, 1), -ang).translate(V(0, HEAD_TC, 0))
    parts = {k: to_head(v) for k, v in dict(head=head_l, dial=dial, dial_spacer=spacer, window=window2d, bezel=bezel, head_back=backc, needle=nd).items()}
    return parts, to_head(head_outer_l), window2d

# ---------------------------------------------------------------- base
def build_base():
    fl = cq.Workplane('XZ').center(0, 0)
    floor = box(-HX, HX, BOT - 4, BOT, BACK, FRONT)
    floor = cq.Workplane().add(floor).edges('|Y').fillet(SIDE_EDGE_R).val()
    ins = 10
    sk = box(-HX + ins, HX - ins, 0, BOT - 4 + 0.01, BACK + ins, FRONT - ins)
    sk = cq.Workplane().add(sk).edges('|Y').fillet(6).val()
    skin = box(-HX + ins + 3, HX - ins - 3, -1, BOT - 4 - 0.01, BACK + ins + 3, FRONT - ins - 3)
    base = floor.fuse(sk.cut(skin))
    adds, cuts = [], []
    for x in np.linspace(-HX + ins + 3, HX - ins - 3, 5)[1:-1]: adds.append(box(x - 1.5, x + 1.5, 0, BOT - 4 + 0.01, BACK + ins, FRONT - ins))
    for z in np.linspace(BACK + ins + 3, FRONT - ins - 3, 4)[1:-1]: adds.append(box(-HX + ins, HX - ins, 0, BOT - 4 + 0.01, z - 1.5, z + 1.5))
    # shell screws (countersunk from below)
    for sx in (-1, 1):
        for z in BASE_Z:
            x = sx * BOSS_X
            cuts.append(cyl(M3_CLEAR / 2, 10, (x, BOT - 6, z), (0, 1, 0)))
            cuts.append(cq.Solid.makeCone(M3_CSK_D / 2, M3_CLEAR / 2, 1.7, V(x, BOT - 4 - 0.01, z), V(0, 1, 0)))
    # power-bank tray rails + stop
    tz0, tz1 = BACK + 0.5, BACK + 0.5 + BANK[2] + 2 * 2 + 2 * FIT
    tx = BANK[0] / 2 + 2 + FIT
    for sx in (-1, 1): adds.append(box(sx * (tx + FIT) - (0 if sx > 0 else 3), sx * (tx + FIT) + (3 if sx > 0 else 0), BOT, BOT + 4, BACK, tz1))
    adds.append(box(-60, 60, BOT, BOT + 4, tz1 + 0.5, tz1 + 2.5))
    # electronics-tray bosses
    for (x, z) in ESP_HOLES:
        adds.append(cyl(4, 4, (x, BOT, z), (0, 1, 0)))
        cuts.append(cyl(INSERT_D / 2, INSERT_DEPTH, (x, BOT + 4 - INSERT_DEPTH + 0.01, z), (0, 1, 0)))
    # zip-tie anchor slots through the floor (tie goes down one slot and up the other)
    for (x, z) in TIE_PTS:
        for dx in (-3.5, 3.5): cuts.append(box(x + dx - 1.2, x + dx + 1.2, BOT - 6, BOT + 1, z - 2.6, z + 2.6))
    # printer support ribs + vents
    px, py = PRN_POS; pb = py - PRN_CUTOUT[1] / 2 + 0.5
    for dx in (-27, 27): adds.append(box(px + dx - 1.5, px + dx + 1.5, BOT, pb - 0.2, FRONT - 47, FRONT - 14))
    for z in (86, 93, 100): cuts.append(box(px - 20, px + 20, BOT - 6, BOT + 1, z - 1.5, z + 1.5))
    # feet recesses
    for sx in (-1, 1):
        for z in (BACK + ins + 12, FRONT - ins - 12):
            cuts.append(cyl(6.2, 1.2, (sx * (HX - ins - 12), -0.01, z), (0, 1, 0)))
    base = U(base, *adds)
    for c in cuts: base = base.cut(c)
    return base.clean()

ESP_C = PERF_C
_PW = PERF[1] / 2 + 0.4 + 2.4                         # pocket wall outer half-width (z)
ESP_HOLES = [(ESP_C[0] + dx, ESP_C[1] + dz) for dx in (-30, 30) for dz in (-(_PW + 3.9), _PW + 3.9)]
KEEPER_POSTS = [(ESP_C[0] + PERF[0] / 2 + 0.4 + 4.6, ESP_C[1] + dz) for dz in (-22, 22)]
TIE_PTS = [(-100, -30), (100, -30), (12, 5), (-10, 62), (35, 40), (100, 40), (-100, 92)]

def build_trays():
    # power-bank tray: slides out of the back
    w, d, h = BANK[0] + 2 * FIT + 4, BANK[2] + 2 * FIT + 4, 24
    z0 = BACK + 0.5
    t = box(-w / 2, w / 2, BOT, BOT + h, z0, z0 + d).cut(box(-w / 2 + 2, w / 2 - 2, BOT + 2, BOT + h + 1, z0 + 2, z0 + d - 2))
    t = t.cut(cyl(11, 10, (0, BOT + h, z0 - 1), (0, 0, 1)).fuse(box(-11, 11, BOT + h - 11, BOT + h + 1, z0 - 1, z0 + 3)))  # finger notch
    for x in (-50, 0, 50): t = t.cut(box(x - 15, x + 15, BOT - 1, BOT + 3, z0 + 10, z0 + d - 10))      # vents / light weight
    zc = BACK + 2.5 + FIT + BANK[2] / 2
    t = t.cut(box(-w / 2 - 1, w / 2 + 1, BOT + 5, BOT + h + 1, zc - 22, zc + 22).cut(box(-w / 2 + 3, w / 2 - 3, BOT - 1, BOT + h + 2, zc - 30, zc + 30)))   # cable slots in both end walls
    return t.clean(), build_esp_tray()

def build_esp_tray():
    """60 x 80 perfboard drawer: board slides in from the +x end under two side lips, USB end open towards the side slot"""
    cx, cz = ESP_C; L, W, T = PERF
    hl, hw = L / 2 + 0.4, W / 2 + 0.4                    # pocket half sizes
    y0 = BOT + 7.0                                       # plate top
    yb = y0 + PERF_LEDGE                                 # board underside
    ytop = yb + T + 0.3                                  # lip underside
    e = box(cx - hl - 2.5, cx + hl + 9.5, BOT + 4, y0, cz - _PW - 7.5, cz + _PW + 7.5)
    e = cq.Workplane().add(e).edges('|Y').fillet(4).val()
    adds = []
    for sz in (-1, 1):                                   # side walls with a 1.4 mm lip over the board edge
        z_in = cz + sz * hw
        adds.append(box(cx - hl - 2.4, cx + hl, y0 - 0.01, ytop + 1.2, min(z_in, z_in + sz * 2.4), max(z_in, z_in + sz * 2.4)))
        adds.append(box(cx - hl - 2.4, cx + hl, ytop, ytop + 1.2, min(z_in, z_in - sz * 1.4), max(z_in, z_in - sz * 1.4)))
        adds.append(box(cx - hl - 2.4, cx - hl, y0 - 0.01, ytop + 1.2, min(z_in, cz + sz * 18), max(z_in, cz + sz * 18)))   # end stops, centre left open for USB
    for x in (cx - hl + 4, cx, cx + hl - 4):             # ledge pads under the board
        for sz in (-1, 1): adds.append(box(x - 4, x + 4, y0 - 0.01, yb, cz + sz * hw - (8 if sz > 0 else 0), cz + sz * hw + (0 if sz > 0 else 8)))
    for (x, z) in KEEPER_POSTS: adds.append(cyl(3.5, ytop - y0 + 0.01, (x, y0 - 0.01, z), (0, 1, 0)))
    e = U(e, *adds)
    e = e.cut(box(cx - hl + 10, cx + hl - 10, BOT + 3, y0 + 0.5, cz - hw + 12, cz + hw - 12))   # window: wiring access underneath
    for (x, z) in ESP_HOLES: e = e.cut(cyl(M3_CLEAR / 2, 10, (x, BOT, z), (0, 1, 0)))
    for (x, z) in KEEPER_POSTS: e = e.cut(cyl(INSERT_D / 2, 7.5, (x, ytop + 0.01, z), (0, -1, 0)))
    return e.clean()

def build_esp_keeper():
    cx, cz = ESP_C; L, W, T = PERF
    hl = L / 2 + 0.4; yb = BOT + 7.0 + PERF_LEDGE; ytop = yb + T + 0.3
    k = box(cx + hl - 1.5, cx + hl + 8.5, ytop, ytop + 3, cz - 26, cz + 26)
    k = cq.Workplane().add(k).edges('|Y').fillet(1.5).val()
    k = k.fuse(box(cx + hl + 0.2, cx + hl + 1.8, yb + 0.2, ytop + 0.01, cz - 15, cz + 15))      # fence stops the board sliding out
    for (x, z) in KEEPER_POSTS: k = k.cut(cyl(M3_CLEAR / 2, 10, (x, ytop - 1, z), (0, 1, 0)))
    return k.clean()

# ---------------------------------------------------------------- screen landing plate + TFT clamps
def build_screen_parts():
    lp = cq.Workplane('XY').box(108, 76, 2, centered=(True, True, False)).edges('|Z').fillet(5).val().translate(V(0, FAC_TM, 0))
    lp = lp.cut(cbox((TFT_AA_SHIFT, FAC_TM, 1), (TFT_AA[0] + 1, TFT_AA[1] + 1, 4)))
    for s in (-49, 49):
        for dt in (-22.5, 22.5):
            lp = lp.cut(local_cyl(M3_CLEAR / 2, 5, s, FAC_TM + dt, -1)).cut(cq.Solid.makeCone(M3_CLEAR / 2, M3_CSK_D / 2, 1.7, V(s, FAC_TM + dt, 0.31), V(0, 0, 1)))
    return to_fac(lp)

# ---------------------------------------------------------------- PRINT key (base, frame, cap) and knob
def rr(w, d, h, r, x, z, y0):
    return cq.Workplane('XZ').box(w, d, h, centered=True).edges('|Y').fillet(r).val().translate(V(x, y0 + h / 2, z))
def build_key():
    bx, bz = KEY_POS; y0 = APRON
    base = rr(88, 62, 11, 8, bx, bz, y0).cut(rr(76.4, 50.4, 10, 5, bx, bz, y0 + 2))
    # 3 x 6 switch: 1.2 mm locating pocket in the floor, legs through slots either end, bent flat underneath
    base = base.cut(cbox((bx, y0 + 2 - 0.6, bz), (SW_BODY[0] + 0.4, 1.21, SW_BODY[1] + 0.4)))
    base = base.cut(cbox((bx, y0 + 1, bz), (SW_LEAD_SLOT[0], 2.2, SW_LEAD_SLOT[1])))
    base = base.cut(cbox((bx, y0 + 0.4, bz), (SW_LEAD_SLOT[0] + 6, 0.81, 4.0)))          # groove underneath for the bent legs + wires
    corners = [(bx + sx * 41, bz + sz * 28) for sx in (-1, 1) for sz in (-1, 1)]
    for (x, z) in corners: base = base.cut(cyl(INSERT_D / 2, INSERT_DEPTH - 1, (x, y0 + 11 - INSERT_DEPTH + 1, z), (0, 1, 0)))
    for dx in (-41, 41): base = base.cut(cyl(INSERT_D / 2, INSERT_DEPTH - 1, (bx + dx, y0 - 0.01, bz), (0, 1, 0)))
    frame = rr(88, 62, 2, 8, bx, bz, y0 + 11).cut(rr(71, 45, 4, 3, bx, bz, y0 + 10))
    for (x, z) in corners: frame = frame.cut(cyl(M3_CLEAR / 2, 5, (x, y0 + 10, z), (0, 1, 0)))
    stem_top = y0 + 2 - 1.2 + SW_HEIGHT        # switch sits 1.2 mm down in its pocket
    fl_bot = stem_top - 0.1
    cap = rr(75, 49, 1.5, 4, bx, bz, fl_bot).fuse(rr(70, 44, (y0 + 19) - (fl_bot + 1.5), 6, bx, bz, fl_bot + 1.5))
    cap = cap.cut(rr(66, 40, (y0 + 17) - fl_bot, 4, bx, bz, fl_bot - 0.01)).fuse(cyl(2.2, (y0 + 17) - stem_top + 0.01, (bx, stem_top, bz), (0, 1, 0)))
    for i in range(7):
        for j in range(2): cap = cap.fuse(cq.Solid.makeSphere(2.2, V(bx - 27 + i * 9, y0 + 19 - 1.2, bz + 10 + j * 8)))
    try:
        txt = cq.Workplane(cq.Plane(origin=(bx + 9, y0 + 18.9, bz - 9), xDir=(1, 0, 0), normal=(0, 1, 0))).text('PRINT', 10, 0.9, kind='bold', halign='center', valign='center').val()
        cap = cap.fuse(txt)
    except Exception as ex: print('text skipped', ex)
    icon = U(box(bx - 31, bx - 17, y0 + 19, y0 + 19.8, bz - 13, bz - 5), box(bx - 28, bx - 20, y0 + 19, y0 + 19.8, bz - 17, bz - 13))
    cap = cap.fuse(icon).cut(box(bx - 29, bx - 19, y0 + 19.4, y0 + 20, bz - 11.5, bz - 6.5))
    return base.clean(), frame.clean(), cap.clean()

def build_knob():
    kx, kz = KNOB_POS; y0 = APRON + 3
    k = cyl(KNOB_D / 2, KNOB_H, (kx, y0, kz), (0, 1, 0))
    for i in range(48):
        a = i / 48 * 2 * math.pi
        k = k.cut(cyl(1.1, KNOB_H + 2, (kx + math.cos(a) * (KNOB_D / 2 + 0.4), y0 - 1, kz + math.sin(a) * (KNOB_D / 2 + 0.4)), (0, 1, 0)))
    try: k = cq.Workplane().add(k).faces('>Y').edges().chamfer(1.0).val()
    except Exception as ex: print('knob chamfer skipped', ex)
    k = k.cut(cq.Solid.makeSphere(80, V(kx, y0 + KNOB_H + 80 - 1.5, kz)))
    k = k.fuse(box(kx - 1.6, kx + 1.6, y0 + KNOB_H - 2.5, y0 + KNOB_H - 0.3, kz - KNOB_D * 0.42, kz - KNOB_D * 0.42 + 13))
    shaft_top = APRON - EC11_PANEL_T + EC11_SHAFT_L
    dbore = cyl(EC11_KNOB_BORE / 2, shaft_top - y0 + 0.6, (kx, y0 - 0.01, kz), (0, 1, 0))
    dbore = dbore.fuse(cq.Solid.makeCone(EC11_KNOB_BORE / 2 + 0.6, EC11_KNOB_BORE / 2, 0.6, V(kx, y0 - 0.01, kz), V(0, 1, 0)))   # lead-in chamfer
    k = k.cut(dbore).cut(cyl(7, 3, (kx, y0 - 0.01, kz), (0, 1, 0)))     # clearance for the nut
    k = k.cut(box(kx - 0.4, kx + 0.4, y0 - 0.01, y0 + 10, kz, kz + 9))   # relief slit so the press fit flexes instead of cracking
    return k.clean()

# ---------------------------------------------------------------- rear panel + roll clip
DCA_IN = 30.0          # cradle length inside the panel
DCA_STRAP_Z = 12.0     # strap centre from the panel's inner face
DCA_LUG_DX = 13.9      # strap screws either side of the channel
def build_dc_strap():
    dx_, dy_ = DCA_POS; bw, bt, blen = DCA_BODY
    cw, ch = bw + 0.8, bt + 0.6; ytop = dy_ + ch / 2 - 0.3
    s = box(dx_ - cw / 2 - 10, dx_ + cw / 2 + 10, ytop, ytop + 3, BACK + DCA_STRAP_Z - 6, BACK + DCA_STRAP_Z + 6)
    s = s.fuse(box(dx_ - cw / 2 + 0.4, dx_ + cw / 2 - 0.4, dy_ + bt / 2 - 0.3, ytop + 0.01, BACK + DCA_STRAP_Z - 5, BACK + DCA_STRAP_Z + 5))   # pressure pad
    s = cq.Workplane().add(s).edges('|Y').fillet(2).val()
    for sx in (-1, 1): s = s.cut(cyl(M3_CLEAR / 2, 6, (dx_ + sx * DCA_LUG_DX, ytop - 1, BACK + DCA_STRAP_Z), (0, 1, 0)))
    return s.clean()

def build_rear():
    p = box(-HX, HX, BOT, HB[1] - 3.5, BACK - 3, BACK)
    p = cq.Workplane().add(p).edges('|Z').fillet(3).val()
    for sx in (-1, 1):
        for y in REAR_Y: p = p.cut(cyl(M3_CLEAR / 2, 6, (sx * BOSS_X, y, BACK - 4), (0, 0, 1)))
    # DC barrel adapter cradle (inside) + port hole; strap is a separate part
    dx_, dy_ = DCA_POS; bw, bt, blen = DCA_BODY
    cw, ch = bw + 0.8, bt + 0.6
    cr = box(dx_ - cw / 2 - 3, dx_ + cw / 2 + 3, dy_ - ch / 2 - 3, dy_ + ch / 2 - 0.3, BACK - 0.01, BACK + DCA_IN)
    cr = cr.fuse(box(dx_ - cw / 2 - 10, dx_ + cw / 2 + 10, dy_ - ch / 2 - 3, dy_ + ch / 2 - 0.3, BACK + DCA_STRAP_Z - 6, BACK + DCA_STRAP_Z + 6))
    cr = cr.cut(box(dx_ - cw / 2, dx_ + cw / 2, dy_ - ch / 2, dy_ + ch, BACK - 1, BACK + DCA_IN + 1))
    for sx in (-1, 1): cr = cr.cut(cyl(INSERT_D / 2, 9, (dx_ + sx * DCA_LUG_DX, dy_ + ch / 2 - 0.3 + 0.01, BACK + DCA_STRAP_Z), (0, -1, 0)))
    p = p.fuse(cr).cut(cyl(DCA_NOSE_D / 2 + 0.3, 8, (dx_, dy_, BACK - 5), (0, 0, 1)))
    for (txt, sz, ty) in (('9V', 8.0, dy_ - 15), ('PRINTER ONLY', 4.2, dy_ - 23)):
        try:
            t = cq.Workplane(cq.Plane(origin=(dx_, ty, BACK - 3), xDir=(-1, 0, 0), normal=(0, 0, -1))).text(txt, sz, -0.6, kind='bold', halign='center', valign='center', combine=False).val()
            p = p.cut(t)
        except Exception as ex: print('rear text skipped', ex)
    for y in (74, 82, 90): p = p.cut(cbox((10, y, BACK - 1.5), (60, 4, 6)))
    for dx in (-22, 22): p = p.cut(cyl(M3_CLEAR / 2, 6, (-70 + dx, 58, BACK - 4), (0, 0, 1)))
    # spare-roll clip, screwed on from inside
    cw, cd, ch = ROLL_W + 6, ROLL_D + 10, 2 * ROLL_D + 6
    c = box(-70 - cw / 2, -70 + cw / 2, 30, 30 + ch, BACK - 3 - cd - 3, BACK - 3)
    c = c.cut(box(-70 - cw / 2 + 3, -70 + cw / 2 - 3, 33, 30 + ch + 1, BACK - 3 - cd - 0.5, BACK - 3 - 6))
    c = c.cut(box(-70 - 18, -70 + 18, 40, 30 + ch + 1, BACK - 3 - cd - 4, BACK - 3 - cd + 0.01))
    for dx in (-22, 22): c = c.cut(cyl(INSERT_D / 2, INSERT_DEPTH - 1, (-70 + dx, 58, BACK - 3 - 0.01), (0, 0, -1)))
    return p.clean(), c.clean()

# ---------------------------------------------------------------- bought-part envelopes (for the fit check)
def envelopes():
    E = {}
    E['power bank'] = box(-BANK[0] / 2, BANK[0] / 2, BOT + 2, BOT + 2 + BANK[1], BACK + 2.5 + FIT, BACK + 2.5 + FIT + BANK[2])
    for sx in (-1, 1):
        x0 = sx * BANK[0] / 2; zc = BACK + 2.5 + FIT + BANK[2] / 2; E[f'bank cable zone {"L" if sx < 0 else "R"}'] = box(min(x0, x0 + sx * BANK_END_CLEAR), max(x0, x0 + sx * BANK_END_CLEAR), BOT + 6, BOT + 2 + BANK[1] - 4, zc - 18, zc + 18)
    px, py = PRN_POS; pz = FRONT - MOUTH[2] - PRN_PANEL_T
    E['printer body'] = box(px - PRN_CUTOUT[0] / 2 + 0.2, px + PRN_CUTOUT[0] / 2 - 0.2, py - PRN_CUTOUT[1] / 2 + 0.5, py + PRN_CUTOUT[1] / 2 - 0.2, pz - PRN_BODY_DEPTH, pz + PRN_PANEL_T - 0.05)
    fy = py + PRN_FLANGE_DY
    E['printer flange'] = box(px - PRN_FLANGE[0] / 2, px + PRN_FLANGE[0] / 2, fy - PRN_FLANGE[1] / 2, fy + PRN_FLANGE[1] / 2, pz + PRN_PANEL_T, pz + PRN_PANEL_T + PRN_FLANGE[2])
    E['printer door'] = box(px - 30, px + 30, py - 18, py + 18, pz + PRN_PANEL_T + PRN_FLANGE[2], pz + PRN_PANEL_T + PRN_DOOR_PROUD)
    E['printer cable zone'] = box(px - 25, px + 25, py - 16.5, py + 16.5, pz - PRN_BODY_DEPTH - PRN_CABLE_ZONE, pz - PRN_BODY_DEPTH)
    kx, kz = KNOB_POS
    em = APRON - EC11_PANEL_T
    E['encoder'] = box(kx - EC11_BODY[0] / 2, kx + EC11_BODY[0] / 2, em - EC11_BODY[2], em, kz - EC11_BODY[1] / 2, kz + EC11_BODY[1] / 2)
    E['encoder shaft'] = cyl(1.4, EC11_SHAFT_L - 0.2, (kx, em + 0.1, kz), (0, 1, 0))
    yb = BOT + 7.0 + PERF_LEDGE
    E['perfboard'] = box(ESP_C[0] - PERF[0] / 2, ESP_C[0] + PERF[0] / 2, yb + 0.05, yb + PERF[2], ESP_C[1] - PERF[1] / 2, ESP_C[1] + PERF[1] / 2)
    E['ESP32 + parts + leads on board'] = box(ESP_C[0] - PERF[0] / 2 + 1, ESP_C[0] + PERF[0] / 2 - 2.5, yb + PERF[2] + 1.6, yb + PERF[2] + ESP_STACK_H, ESP_C[1] - PERF[1] / 2 + 1, ESP_C[1] + PERF[1] / 2 - 1)
    E['USB-C plug zone'] = box(-HX + WALL + 0.1, ESP_C[0] - PERF[0] / 2 - 0.5, BOT + 16, BOT + 24, ESP_C[1] - 7, ESP_C[1] + 7)
    dx_, dy_ = DCA_POS; bw, bt, blen = DCA_BODY
    E['DC adapter body'] = box(dx_ - bw / 2, dx_ + bw / 2, dy_ - bt / 2, dy_ + bt / 2 - 0.35, BACK + 0.05, BACK + blen - 10)
    E['DC adapter socket'] = cyl(DCA_NOSE_D / 2, 9.85, (dx_, dy_, BACK - 9.9), (0, 0, 1))
    E['DC lead zone'] = box(dx_ - 6.5, dx_ + 6.5, dy_ - 5.5, dy_ + 5.5, BACK + blen - 10, BACK + blen + 14)
    tz = -WALL
    E['TFT glass'] = to_fac(cbox((TFT_GLASS_SHIFT, FAC_TM, tz - TFT_GLASS_T / 2 - 0.05), (TFT_GLASS[0], TFT_GLASS[1] - 0.2, TFT_GLASS_T - 0.1)))
    E['TFT PCB'] = to_fac(cbox((0, FAC_TM, tz - TFT_GLASS_T - TFT_GAP - TFT_PCB[2] / 2 - 0.05), (TFT_PCB[0], TFT_PCB[1], TFT_PCB[2] - 0.1)).cut(
        U(*[(cyl(1.6, 10, (hx, FAC_TM + hz, -12), (0, 0, 1))) for (hx, hz) in TFT_HOLES])))
    E['TFT header pins'] = to_fac(cbox((-TFT_PCB[0] / 2 + 3, FAC_TM, tz - TFT_GLASS_T - TFT_GAP - TFT_PCB[2] - 6.05), (5, 2 * TFT_HEADER_HALF, 12)))
    bx, bz = KEY_POS
    E['PRINT switch'] = box(bx - SW_BODY[0] / 2, bx + SW_BODY[0] / 2, APRON + 0.85, APRON + 0.8 + SW_HEIGHT - 0.15, bz - SW_BODY[1] / 2, bz + SW_BODY[1] / 2)
    bx0, bx1 = SERVO_BODY_X
    sv = U(sv_box(bx0, bx1, 0, SERVO_BODY[2], 0, SERVO_BODY[1]),
           sv_box(0, SERVO_TAB_SPAN, SERVO_TAB_Y[0], SERVO_TAB_Y[1] - 0.05, 0, SERVO_BODY[1]),
           *[sv_box(*tw) for tw in SERVO_TOWER], sv_box(*SERVO_CABLE))
    for (hs, ht) in SERVO_HOLES: sv = sv.cut(cyl(1.05, 40, (hs, ht, SERVO_TAB_H - 20), (0, 0, 1)))
    E['servo'] = to_head(sv)
    E['servo spline + arm'] = to_head(U(cyl(SERVO_SPLINE_D / 2, SERVO_TIP_H - SERVO_CAP_H - 0.05, (0, HEAD_TC, SERVO_CAP_H + 0.05), (0, 0, 1)),
        cyl(HORN_W_HUB / 2, HORN_HUB_H - 0.1, (0, HEAD_TC, SERVO_CAP_H + 0.05), (0, 0, 1)),
        cbox((0, HEAD_TC + HORN_L / 4, HORN_TOP_H - HORN_ARM_T / 2 - 0.05), (HORN_W_TIP, HORN_L / 2, HORN_ARM_T - 0.1)).rotate(V(0, HEAD_TC, 0), V(0, HEAD_TC, 1), 75 - 150 * 6 / 30)))
    return E


# ================================================================ main
if __name__ == '__main__':
    import time; T0 = time.time()
    head_parts, head_outer, window_local = build_head_parts()
    shell, shell_outer = build_shell(); print('shell', round(time.time() - T0, 1))
    rails = build_rails(shell_outer, head_outer); print('rails', round(time.time() - T0, 1))
    base = build_base(); bank_tray, esp_tray = build_trays()
    landing = build_screen_parts()
    key_base, key_frame, key_cap = build_key(); knob = build_knob()
    rear, clip = build_rear(); dc_strap = build_dc_strap(); esp_keeper = build_esp_keeper()
    P = dict(shell=shell, base=base, rear_panel=rear, roll_clip=clip, bank_tray=bank_tray, esp_tray=esp_tray,
             rail_left=rails['L'], rail_right=rails['R'], rail_arch=rails['arch'], landing_plate=landing,
             key_base=key_base, key_frame=key_frame, key_cap=key_cap, knob=knob, dc_strap=dc_strap, esp_keeper=esp_keeper, **head_parts)
    print('built', len(P), 'parts', round(time.time() - T0, 1))
    import pickle
    for k, v in P.items():
        assert v.isValid(), k
    # save BREP for the checker / exporter
    os.makedirs(f'{OUT}/brep', exist_ok=True)
    for k, v in P.items(): v.exportBrep(f'{OUT}/brep/{k}.brep')
    E = envelopes()
    for k, v in E.items(): v.exportBrep(f'{OUT}/brep/ENV_{k.replace(" ", "_").replace("+", "and")}.brep')
    cq.Workplane().add(window_local).faces('<Z').val()  # sanity
    json.dump({'parts': list(P), 'env': list(E)}, open(f'{OUT}/index.json', 'w'))
    print('done', round(time.time() - T0, 1))
