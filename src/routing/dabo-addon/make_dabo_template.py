"""
Build Dabo's device_template.json from the park GeoJSON, so every simulated
device IS a GeoJSON feature (device_type = feature id).

    python make_dabo_template.py "Olympic Park access, flooding and event days.geojson" device_template.json

Dabo then publishes to   <MQTT_TOPIC>/<root_topic>/<feature id>_01
e.g.  student/CASA0019/fairfares/conditions/lifts/LIFT-WALLIS_01
"""
import json
import sys

src, out = sys.argv[1], sys.argv[2]
features = json.load(open(src))["features"]

COMMON = {
    "feature_id": {"type": "ff_feature_id"},
    "synthetic": {"type": "ff_constant", "value": True},
    "time": {"type": "normal_time"},
}

template = []
for f in features:
    p = f["properties"]
    kind, fid = p["kind"], p["id"]

    if kind == "lift":
        sensors = {"status": {"type": "ff_lift_status",
                              "fail_per_day": 0.4,          # [calibrate] FOI: Wallis lift breaks down
                              "repair_minutes": [45, 240],
                              "unknown_prob": 0.02}}
        root = "lifts"
    elif kind == "event_closure_zone":
        sensors = {"status": {"type": "ff_event_zone_status",
                              "p_match_day": 0.15, "p_concert_day": 0.10},
                   "event": {"type": "ff_event_name"}}
        root = "events"
    elif kind == "event_road_closure":
        sensors = {"status": {"type": "ff_road_closure_status",
                              "p_match_day": 0.15, "p_concert_day": 0.10}}
        root = "roads"
    elif kind == "flood_zone":
        # Zones the park itself says flood get a lower threshold than the
        # "possible" canal zones (one news report).
        stated = p.get("confidence") == "stated_by_park"
        sensors = {"status": {"type": "ff_flood_status",
                              "flood_above_cm": 95 if stated else 115},
                   "river_level_cm": {"type": "ff_river_level"}}
        root = "flood"
    else:
        continue  # steps, Blue Badge etc. are static: the router reads them from the GeoJSON

    sensors.update(COMMON)
    template.append({"device_type": fid, "count": 1,
                     "root_topic": root, "sensors": sensors})

json.dump(template, open(out, "w"), indent=2)
print(f"wrote {len(template)} devices to {out}")
