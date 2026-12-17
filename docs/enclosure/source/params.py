"""FARE · RISE 256 — every dimension that depends on a bought part lives here.
Units: mm.  World axes: x = right, y = up, z = towards the user.  y = 0 is the underside of the base.
Values marked MEASURE come from datasheets or listings: check yours with callipers and re-run build.py.
"""
import math

# ---------- printing / fastening ----------
# Printer: Bambu Lab P2S, 256 x 256 x 256 mm.  Material: PLA.  No heat-set inserts:
#   every threaded hole is a PILOT hole that an M3 machine screw cuts its own thread into (fine for PLA, ~10 re-fits),
#   and the joints you open often (base, rear panel) also have a side slot for a captive M3 hex nut.
BED = 256.0
WALL = 3.0                 # shell wall
INSERT_D = 2.8             # M3 pilot hole in PLA (was 4.0 for heat-set inserts). Too tight? 2.9. Too loose? 2.7.
INSERT_DEPTH = 8.0         # pilot depth
M3_CLEAR = 3.4             # M3 clearance hole
M3_CSK_D = 6.6             # countersink head diameter (ISO 10642 M3)
M3_NUT_AF = 5.6            # M3 nut across flats + clearance
M3_NUT_T = 2.6
M2_PILOT = 1.7             # self-tapping M2 (servo screws)
FIT = 0.4                  # general sliding clearance

# ---------- overall form ----------
HX = 125.0                 # half width  -> 250 mm
BOT = 12.0                 # top of base floor (shell sits here)
APRON = 70.0               # top of the flat control apron
FRONT = 125.0              # front face (z)
ZA = 50.0                  # where the apron turns up into the screen facet
FAC_DEG = 32.0             # screen facet angle
FACET_TOP_Y = 120.0        # facet meets the head here
HEAD_DEG = 82.0            # head face angle from horizontal (leans back 8 deg)
HEAD_T = 36.0              # head depth
HEAD_HR = 102.0            # head arch radius
HEAD_TC = 28.0             # dial centre height above head foot
FILLET_APRON = 15.0        # concave fillet between apron and facet
SIDE_EDGE_R = 2.5          # rounding of the side edges

# ---------- bought parts (MEASURE) ----------
BANK = (157.0, 49.0, 54.1)          # Anker A1695 25K 165 W, L x H x W (listing) — MEASURE yours
BANK_END_CLEAR = 30.0               # room for its built-in / retractable cables at each end
# CSN-A3 (user manual v1.0, sections 1.1 and 2.2)
PRN_CUTOUT = (71.0, 43.0)           # installation port 71 x 43
PRN_FLANGE = (79.0, 36.3, 1.5)      # front flange: 79 long, ears 4 mm beyond the cut-out at each end
PRN_FLANGE_DY = 1.6                 # flange centre above the cut-out centre (ears run 5.4..41.7 mm from the door edge)
PRN_DOOR_PROUD = 7.0                # paper door bulges this far in front of the flange (47 overall - 40 embedded)
PRN_BODY_DEPTH = 40.0               # embedded depth behind the panel incl. controller board + connector
PRN_CABLE_ZONE = 20.0               # extra space behind for the J2 power/serial lead
PRN_EAR_HOLES = [(sx * 37.2, dy) for sx in (-1, 1) for dy in (-11.0, 7.0)]  # 4 x ~3 mm flange holes (11 / 29 mm from the door edge)
PRN_PANEL_T = 2.0                   # panel thickness the printer's spring clips grip
# 2.8" ILI9341 SPI module with touch (Hailege = LCDwiki MSP2807 drawing)
TFT_PCB = (86.0, 50.0, 1.6)
TFT_GLASS_T = 4.0                   # tape 0.5 + LCD 2.3 + touch panel 1.2 above the PCB
TFT_GLASS = (69.2, 50.0)            # touch-panel outline
TFT_GLASS_SHIFT = 2.0               # glass centre offset from PCB centre towards the 4-pin (SD) end
TFT_AA = (57.6, 43.2)               # active area
TFT_AA_SHIFT = 4.9                  # active-area centre offset from PCB centre towards the 4-pin (SD) end
TFT_HOLES = [(40.0, 22.0), (40.0, -22.0), (-36.08, 22.0), (-36.08, -22.0)]   # 4 x 3.2 mm, 44.00 x 76.08 pitch
TFT_HEADER_HALF = 17.8              # 14-pin header (13 x 2.54) along the short edge at the -x end
TFT_GAP = 0.2                       # air gap so the glass is not pressed by the screws
# EC11 rotary encoder, 20 mm knurled ("full") shaft, M7 bushing (sourcing map 5-pack)
EC11_BUSH_D = 7.0                   # M7 x 0.75 bushing
EC11_SHAFT_D = 6.0                  # knurled; the knob bore is a press fit
EC11_KNOB_BORE = 5.85               # MEASURE-by-test: print knob, if loose use 5.75, if it splits use 5.95
EC11_SHAFT_L = 20.0                 # from the mounting face (top of the metal body)
EC11_PANEL_T = 2.0                  # apron thinned to 2 mm round the encoder so the nut has thread
EC11_BODY = (12.5, 13.5, 14.0)      # x, z, depth below panel incl. pins
# PRINT switch: 3 x 6 mm two-leg tactile switch (your photo); legs come out of the two short ends
SW_BODY = (6.2, 3.6)                # length x width of the metal-framed body
SW_HEIGHT = 5.0                     # MEASURE: bottom of the body to the top of the white plunger (4.3 / 5.0 / 6.0 / 7.0 versions exist)
SW_LEAD_SLOT = (12.0, 1.4)          # one slot either side takes the bent legs, whatever their pitch
SW12_HEIGHT = SW_HEIGHT             # (old name, used by the checker)
# SpringRC SM-S2309S, measured from SpringRC's CAD model (servo_SM-S2309S.STL).  Model frame: x along the body,
# y up towards the output shaft, z across; spline centre at x 21.0, z 6.25, tip at y 29.3.
SERVO_BODY = (23.8, 12.5, 21.5)     # main body L x W x height (y 0..21.5)
SERVO_BODY_X = (4.0, 27.8)
SERVO_TAB_SPAN = 31.8               # tabs x 0..31.8, y 15..17
SERVO_TAB_Y = (15.0, 17.0)
SERVO_HOLE_SPACING = 28.8           # centre holes x 1.5 and 30.3 (each tab has 3 holes 3.5 apart, dia 2.1)
SERVO_SPLINE_XZ = (21.0, 6.25)
SERVO_SPLINE_D = 4.8                # 24 teeth
SERVO_TIP_Y = 29.3
SERVO_TOWER = [(10.8, 27.0, 21.5, 25.0, 0.25, 12.25), (11.8, 26.0, 25.0, 26.0, 1.25, 11.25)]   # gear-housing steps x0,x1,y0,y1,z0,z1
SERVO_CABLE = (27.8, 30.8, 2.0, 4.5, 4.7, 7.8)
SERVO_SPLINE_OFFSET = SERVO_BODY_X[1] - SERVO_SPLINE_XZ[0]      # 6.8 from the body end
SERVO_TAB_TO_SPLINE_TIP = SERVO_TIP_Y - SERVO_TAB_Y[1]           # 12.3
SERVO_TIP_H = 1.0                   # spline tip height above the dial face (sets how deep the servo sits)
# servo arm (horn) — ESTIMATES until measured: long two-sided arm
HORN_HUB_H = 4.5                    # from the bottom of the hub (sits on the gear cap) to the top of the arm
HORN_ARM_T = 1.6
HORN_L = 28.0                       # single-sided arm: 14 mm from the screw centre to the tip (measured)
HORN_W_HUB, HORN_W_TIP = 7.0, 3.0      # measured
SERVO_BOSS_D = 11.8
# 60 x 80 mm perfboard with the ESP32-S3 DevKit (USB-C ports at one short end)
PERF = (80.0, 60.0, 1.6)            # length (x) x width (z) x thickness
PERF_LEDGE = 3.0                    # board sits this high above the tray (room for solder joints)
ESP_STACK_H = 30.0                  # tallest thing on the board incl. Dupont leads
PERF_C = (-68.0, 40.0)              # board centre (x, z); USB end faces the left side wall
USB_SLOT = (36.0, 14.0)             # programming slot in the left side wall (z length x height)
# DC barrel adapter: 5.5 x 2.1 female to 2-way screw terminal ("black and green thing")
DCA_BODY = (13.5, 12.0, 36.0)       # measured: width x thickness x overall length
DCA_NOSE_D = 10.4                   # black round nose (chrome tip measured 7.0); panel hole = 11.0 so the nose passes, the 13.5 x 12 body stops on the panel
DCA_POS = (98.0, 84.0)              # (x, y) on the rear panel, above the power bank
ROLL_D, ROLL_W = 22.0, 58.0

# ---------- derived ----------
def rad(d): return d * math.pi / 180
FAC = rad(FAC_DEG)
L_FACET = (FACET_TOP_Y - APRON) / math.sin(FAC)
P3 = (ZA - L_FACET * math.cos(FAC), FACET_TOP_Y)            # (z, y) foot of the head
HEAD_UP = (0.0, math.sin(rad(HEAD_DEG)), -math.cos(rad(HEAD_DEG)))
HEAD_N = (0.0, math.cos(rad(HEAD_DEG)), math.sin(rad(HEAD_DEG)))
HB = (P3[0] - HEAD_T * HEAD_N[2], P3[1] - HEAD_T * HEAD_N[1])  # back of head foot (z, y)
BACK = round(HB[0] - 0.4, 1)
DIAL_R = 76.0
DIAL_E = 0.22 * DIAL_R              # dial extends below its centre
BEZEL_W = 9.0
RAIL_R = 5.0
RAIL_OFF = 4.0                       # rail centre above the surface (1 mm sunk = flat contact)
RAIL_X = HX - 12.0
RAIL_ARCH_R = DIAL_R + BEZEL_W + 4.0 + RAIL_R
KNOB_D, KNOB_H = 60.0, 22.0
KNOB_POS = (-62.0, 88.0)             # (x, z) on the apron
KEY_POS = (62.0, 88.0)
PRN_POS = (62.0, 39.0)               # printer centre (x, y)
MOUTH = (92.0, 50.0, 8.0)            # receipt mouth W x H x depth
