"""
Build Dabo's device_template.json from the park GeoJSON, so every simulated
device IS a GeoJSON feature (device_type = feature id).

    python make_dabo_template.py "Olympic Park access, flooding and event days.geojson" device_template.json

Dabo then publishes to   <MQTT_TOPIC>/<root_topic>/<feature id>_01
e.g.  student/CASA0019/fairfares/conditions/lifts/LIFT-WALLIS_01
"""
import json
import os
import sys

src, out = sys.argv[1], sys.argv[2]
features = json.load(open(src))["features"]
# Model settings shared with the park simulator (src/sim): routing/data/model.json
MODEL = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "model.json")))
LIFT, EVENTS, FLOOD = MODEL["lift"], MODEL["events"], MODEL["flood"]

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
                              "fail_per_day": LIFT["fail_per_day"],
                              "repair_minutes": LIFT["repair_minutes"],
                              "unknown_prob": LIFT["unknown_prob"]}}
        root = "lifts"
    elif kind == "event_closure_zone":
        sensors = {"status": {"type": "ff_event_zone_status",
                              "p_match_day": EVENTS["p_match_day"],
                              "p_concert_day": EVENTS["p_concert_day"]},
                   "event": {"type": "ff_event_name"}}
        root = "events"
    elif kind == "event_road_closure":
        sensors = {"status": {"type": "ff_road_closure_status",
                              "p_match_day": EVENTS["p_match_day"],
                              "p_concert_day": EVENTS["p_concert_day"]}}
        root = "roads"
    elif kind == "flood_zone":
        # Zones the park itself says flood get a lower threshold than the
        # "possible" canal zones (one news report).
        stated = p.get("confidence") == "stated_by_park"
        sensors = {"status": {"type": "ff_flood_status",
                              "flood_above_cm": FLOOD["flood_above_cm"]["stated_by_park" if stated else "possible"],
                              "clear_below_cm": FLOOD["flood_above_cm"]["stated_by_park" if stated else "possible"] - FLOOD["clear_margin_cm"]},
                   "river_level_cm": {"type": "ff_river_level"}}
        root = "flood"
    else:
        continue  # steps, Blue Badge etc. are static: the router reads them from the GeoJSON

    sensors.update(COMMON)
    template.append({"device_type": fid, "count": 1,
                     "root_topic": root, "sensors": sensors})

json.dump(template, open(out, "w"), indent=2)
print(f"wrote {len(template)} devices to {out}")
