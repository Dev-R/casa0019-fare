# Enclosure

3D-print files for the FARE / FAIR machine. The case was modelled in code with
[CadQuery](https://cadquery.readthedocs.io) (`source/`) and printed in PLA on a Bambu Lab P2S
(256 × 256 × 256 mm bed). Assembled size: 250 × 229 × 248 mm (W × D × H).

Parts are held with M3 screws that cut their own thread in 2.8 mm pilot holes, plus captive
nuts in the base and back panel, which are opened most. There is no glue, so the case can be
opened and repaired.

![Exploded assembly guide](assembly_guide.jpg)

## Files

| Folder | What it is |
|--------|------------|
| `STL/` | One STL per part, already turned to its print orientation. Drop into Bambu Studio. |
| `STEP/` | Each part in its assembled position, plus `FARE_RISE256_assembly.step` (whole machine) for Fusion or any CAD tool |
| `DXF/` | Dial window (2 mm clear acrylic) and back panel outline |
| `artwork/` | Dial face: `dial_face_A4_print.pdf` prints at 1:1 on A4 (check the 100 mm line) |
| `source/` | CadQuery model: `params.py` holds every bought-part size, `build.py` makes the parts, `check.py` tests fits and screws, `export.py` writes these files |

## Parts (23)

| Colour | Parts |
|--------|-------|
| White | `shell`, `head`, `head_back`, `dial` |
| Blue | `rail_left`, `rail_right`, `rail_arch`, `key_cap`, `needle` |
| Black | `base`, `rear_panel`, `roll_clip`, `key_base`, `key_frame`, `knob`, `dc_strap`, `landing_plate`, `dial_spacer`, `bezel` |
| Any (inside) | `bank_tray`, `esp_tray`, `esp_keeper` |
| Clear | `window` (2 mm acrylic from `DXF/`, or clear PETG) |

**Print settings (Bambu Studio, PLA):** 0.2 mm layers, 4 walls (5 on `shell`, `base` and
`rear_panel`), 20–25 % gyroid infill. Supports only on `shell` (tree, under the front wall),
the three rails, `roll_clip` and `key_cap`. 5 mm brim on `shell` and `base`.

## What fits inside

ESP32-S3 on a 60 × 80 mm perfboard (slides into `esp_tray`), ILI9341 2.8" TFT, EC11 encoder,
3 × 6 mm PRINT switch, CSN-A3 thermal printer, SpringRC SM-S2309S servo, Anker A1695 power bank
and the printer's 9 V barrel socket (back panel, labelled "9V / PRINTER ONLY").
The USB-C port is reachable through a slot in the left wall, so the board can be programmed
without opening the case.

## Rebuilding

```
pip install cadquery    # tested with CadQuery 2.8
cd source
python build.py && python check.py && python export.py
```

The new files go into `source/pkg/` (STL in `pkg/STL_print/`).
