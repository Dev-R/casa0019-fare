"""
Fair Fares sensor types for Dabo (https://github.com/ucl-casa-ce/dabo).

Drop this file into dabo/dabo/ next to data_generator.py and apply the two-line
hook described in README (see data_generator.patch). Every function here has the
same signature:

    fn(hour, minute, device_id, sensor_info) -> value

* hour/minute are Dabo's simulated clock (sped up by REALTIME_MULTIPLIER).
* device_id is "<GeoJSON id>_01", e.g. "LIFT-WALLIS_01", because
  make_dabo_template.py uses the GeoJSON id as Dabo's device_type.
* sensor_info is the sensor's dict from device_template.json. make_dabo_template.py
  fills it from routing/data/model.json, which the park simulator (src/sim) reads too,
  so every rate and threshold is set in one place, not in code.

Scenario forcing (for the showcase): write a scenario name into scenario.txt
(or set FAIRFARES_SCENARIO). Names come from ../scenarios.json. "auto" (default)
means: no forcing, let the simulation run.
"""
import fnmatch
import json
import os
import random

HERE = os.path.dirname(os.path.abspath(__file__))
SCENARIO_JSON = os.getenv("FAIRFARES_SCENARIOS") or next(
    (p for p in (os.path.join(HERE, "scenarios.json"),
                 os.path.join(HERE, "..", "scenarios.json"),
                 os.path.join(HERE, "..", "..", "data", "scenarios.json")) if os.path.exists(p)),
    "scenarios.json")
SCENARIO_TXT = os.getenv("FAIRFARES_SCENARIO_FILE", os.path.join(HERE, "scenario.txt"))
MODEL_JSON = os.getenv("FAIRFARES_MODEL") or next(
    (p for p in (os.path.join(HERE, "model.json"),
                 os.path.join(HERE, "..", "data", "model.json"),
                 os.path.join(HERE, "..", "..", "data", "model.json")) if os.path.exists(p)),
    "model.json")

_state = {}          # per-device state (lift up/down etc.)
_shared = {}         # park-wide state (river level, today's event)


# --------------------------------------------------
# Helpers
# --------------------------------------------------

def _feature_id(device_id):
    """'LIFT-WALLIS_01' -> 'LIFT-WALLIS'."""
    return device_id.rsplit("_", 1)[0]


def _load_scenarios():
    try:
        with open(SCENARIO_JSON) as f:
            return json.load(f)
    except OSError:
        return {}


_SCENARIOS = _load_scenarios()
if not _SCENARIOS:
    print(f"[fairfares] scenarios.json not found ({SCENARIO_JSON}): scenario forcing is off")


def current_scenario():
    """scenario.txt wins (so you can switch live), then the env var, then 'auto'."""
    try:
        with open(SCENARIO_TXT) as f:
            name = f.read().strip()
            if name:
                return name
    except OSError:
        pass
    return os.getenv("FAIRFARES_SCENARIO", "auto")


def forced_value(device_id):
    """Value forced by the active scenario for this feature, or None."""
    rules = _SCENARIOS.get(current_scenario(), {})
    fid = _feature_id(device_id)
    for pattern, value in rules.items():
        if not pattern.startswith("_") and fnmatch.fnmatch(fid, pattern):
            return value
    return None


def _minutes_elapsed(key, hour, minute):
    """Simulated minutes since this key was last advanced (handles midnight)."""
    now = (hour % 24) * 60 + (minute % 60)
    last = _state.get(key)
    _state[key] = now
    if last is None:
        return 0, False
    if now < last:                       # new simulated day
        return now + 1440 - last, True
    return now - last, False


# --------------------------------------------------
# Generic
# --------------------------------------------------

def ff_constant(hour, minute, device_id, info):
    return info.get("value")


def ff_feature_id(hour, minute, device_id, info):
    return _feature_id(device_id)


# --------------------------------------------------
# Lifts: two-state Markov chain (in_service <-> out_of_service)
# --------------------------------------------------

def ff_lift_status(hour, minute, device_id, info):
    forced = forced_value(device_id)
    if forced:
        return forced

    s = _state.setdefault(("lift", device_id), {"up": True, "repair_left": 0})
    steps, _ = _minutes_elapsed(("lift_clock", device_id), hour, minute)
    p_fail = info.get("fail_per_day", 0.3) / 1440.0      # per simulated minute
    lo, hi = info.get("repair_minutes", [45, 240])

    for _ in range(steps):
        if s["up"]:
            if random.random() < p_fail:
                s["up"] = False
                s["repair_left"] = random.randint(lo, hi)
        else:
            s["repair_left"] -= 1
            if s["repair_left"] <= 0:
                s["up"] = True

    # Occasionally nobody has reported on the lift: publish "unknown".
    if random.random() < info.get("unknown_prob", 0.0):
        return "unknown"
    return "in_service" if s["up"] else "out_of_service"


# --------------------------------------------------
# Event days: one draw per simulated day, shared by the zone and the roads
# --------------------------------------------------

def _load_model():
    """Model settings shared with the park simulator (routing/data/model.json)."""
    try:
        with open(MODEL_JSON) as f:
            return json.load(f)
    except OSError:
        print(f"[fairfares] model.json not found ({MODEL_JSON}): using built-in defaults")
        return {}


MODEL = _load_model()
_EV = MODEL.get("events", {})
_FL = MODEL.get("flood", {})

# (closed_from, closed_until) in hours. Defaults: ~3 h either side of a 15:00 kick-off;
# the island stays shut all day around concerts; concert roads "10:00-15:00 until ~2 h after"
EVENT_WINDOWS = {k: tuple(v) for k, v in _EV.get("zone_hours", {"match": [12, 20], "concert": [0, 24]}).items()}
ROAD_WINDOWS = {k: tuple(v) for k, v in _EV.get("road_hours", {"match": [12, 20], "concert": [10, 23.5]}).items()}


def _todays_event(hour, minute, info):
    _, new_day = _minutes_elapsed(("event_clock",), hour, minute)
    if new_day or "event" not in _shared:
        r = random.random()
        p_match = info.get("p_match_day", 0.15)
        p_concert = info.get("p_concert_day", 0.10)
        _shared["event"] = ("match" if r < p_match else
                            "concert" if r < p_match + p_concert else None)
    return _shared["event"]


def ff_event_zone_status(hour, minute, device_id, info):
    forced = forced_value(device_id)
    if forced:
        return forced
    event = _todays_event(hour, minute, info)
    if event:
        start, end = EVENT_WINDOWS[event]
        if start <= hour + minute / 60 < end:
            return "closed"
    return "open"


def ff_event_name(hour, minute, device_id, info):
    if forced_value(device_id) == "closed":
        return current_scenario()
    return _shared.get("event") or "none"


def ff_road_closure_status(hour, minute, device_id, info):
    forced = forced_value(device_id)
    if forced:
        return forced
    event = _todays_event(hour, minute, info)
    if event:
        start, end = ROAD_WINDOWS[event]
        if start <= hour + minute / 60 < end:
            return "closed_to_vehicles"
    return "open"


# --------------------------------------------------
# Flooding: one shared river level, each zone floods above its own threshold
# (same random-walk idea as Dabo's ultrasonic_water_level)
# --------------------------------------------------

def _river_level(hour, minute):
    """Mean-reverting level (cm): drifts back to ~55 cm, storms push it up."""
    steps, _ = _minutes_elapsed(("river_clock",), hour, minute)
    mean = _FL.get("river_mean_cm", 55)
    drain = _FL.get("drain_per_minute", 0.002)               # drains back (~6 h half-life)
    storm = _FL.get("storm_prob_per_minute", 0.0015)         # ~2 storms a day
    rise_lo, rise_hi = _FL.get("storm_rise_cm", [10, 35])
    low, high = _FL.get("river_range_cm", [30, 140])
    level = _shared.get("river_cm", random.uniform(mean - 10, mean + 10))
    for _ in range(steps):
        level += (mean - level) * drain
        if random.random() < storm:
            level += random.uniform(rise_lo, rise_hi)
        level = max(float(low), min(float(high), level))
    _shared["river_cm"] = level
    return level


def ff_river_level(hour, minute, device_id, info):
    if current_scenario() in ("flood", "worstcase"):
        return 125.0
    return round(_river_level(hour, minute), 1)


def ff_flood_status(hour, minute, device_id, info):
    forced = forced_value(device_id)
    if forced:
        return forced
    level = _river_level(hour, minute)
    threshold = info.get("flood_above_cm", 100)
    clear_below = info.get("clear_below_cm", threshold - 10)   # hysteresis
    key = ("flood", device_id)
    if level >= threshold:
        _state[key] = True
    elif level < clear_below:
        _state[key] = False
    return "flooded" if _state.get(key) else "dry"


TYPES = {
    "ff_constant": ff_constant,
    "ff_feature_id": ff_feature_id,
    "ff_lift_status": ff_lift_status,
    "ff_event_zone_status": ff_event_zone_status,
    "ff_event_name": ff_event_name,
    "ff_road_closure_status": ff_road_closure_status,
    "ff_river_level": ff_river_level,
    "ff_flood_status": ff_flood_status,
}
