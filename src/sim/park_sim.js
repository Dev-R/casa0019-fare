/**
 * FARE / FAIR park simulator: synthetic live conditions for the park, in JavaScript so it runs
 * in a GitHub Action with no hosting. One retained message, <ROOT>/park, holds both the
 * conditions and the simulator's own state, so each run carries on from the last one.
 *
 *   Lifts        the Dabo add-on's lift model (routing/dabo-addon/fairfares_generators.py):
 *                failures per day, repairs of 45-240 min, occasional "unknown" report.
 *                Settings shared with Dabo in routing/data/model.json
 *   Blue badge   free bays per car park, following a time-of-day curve; some close on event days
 *   Buggy        Park Mobility buggy: timetable from the park data, occasional breakdowns,
 *                no service on event days
 *   Events       closure zone and event road closures from events.json (and scenarios)
 *
 * Usage
 *   node park_sim.js --once                     one step, publish, exit (GitHub Action)
 *   node park_sim.js --every 900                one step every 15 minutes (local)
 *   node park_sim.js --broker localhost ...     local test broker (routing/router/broker.js)
 *   node park_sim.js --once --scenario liftsdown [--hours 2]   force a scenario for a while
 *   node park_sim.js --once --scenario auto     back to simulation
 *
 * Without --broker it publishes to mqtt.cetools.org with MQTT_USER / MQTT_PASS.
 */
import fs from "node:fs";
import mqtt from "mqtt";

const ROOT = "student/CASA0019/fare-fair";
const TOPIC = `${ROOT}/park`;
const here = (p) => new URL(p, import.meta.url);
const PARK = JSON.parse(fs.readFileSync(here("../../routing/data/park.geojson")));
const SCENARIOS = JSON.parse(fs.readFileSync(here("../../routing/data/scenarios.json")));
const EVENTS = JSON.parse(fs.readFileSync(here("./events.json"))).events;

// ---------- settings ----------
// Lift and buggy settings are shared with the Dabo add-on: routing/data/model.json
const MODEL = JSON.parse(fs.readFileSync(here("../../routing/data/model.json")));
const LIFT = MODEL.lift;
const BUGGY = MODEL.buggy;
const BAYS_PLUS = 12;   // capacity used for "10+" bays
const MAX_STEP_MIN = 6 * 60;   // after a long gap, simulate at most 6 hours
// Park lift -> the lift id the twin's routes know (src/twin/public/data/routes.json): the Bridge 4
// lift by the London Stadium (OSM node 7756218340) is on the step-free routes to the Aquatics Centre
// and the Stadium
const TWIN_LIFT_IDS = { "LIFT-STADIUM": "osm:7756218340" };

// ---------- arguments ----------
const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const brokerHost = arg("--broker") ?? "mqtt.cetools.org";
const local = /^(localhost|127\.0\.0\.1)$/.test(brokerHost);
const everyS = Number(arg("--every") ?? 0);
const scenarioArg = arg("--scenario");
const scenarioHours = Number(arg("--hours") ?? 2);

// ---------- helpers ----------
const features = (kind) => PARK.features.filter((f) => f.properties.kind === kind);
const rand = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
const glob = (p) => new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");

/** Hours and minutes in London, whatever the machine's time zone (Actions run in UTC). */
function london(date) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(date);
    const get = (type) => parts.find((p) => p.type === type).value;
    return { day: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

/** Value a forced scenario sets for a feature id, or undefined. */
function forced(scenario, id) {
    const rules = SCENARIOS[scenario] ?? {};
    for (const [pattern, value] of Object.entries(rules)) {
        if (!pattern.startsWith("_") && glob(pattern).test(id)) return value;
    }
    return undefined;
}

/** A two-state up/down model stepped minute by minute (the Dabo lift model). */
function stepUpDown(s, minutes, { fail_per_day, repair_minutes }) {
    const pFail = fail_per_day / 1440;
    for (let i = 0; i < minutes; i++) {
        if (s.up) {
            if (Math.random() < pFail) { s.up = false; s.repair_left = rand(...repair_minutes); }
        } else if (--s.repair_left <= 0) {
            s.up = true;
        }
    }
    return s;
}

// ---------- events ----------
/** The event affecting the park now, from events.json: closure zone and road closure windows. */
function activeEvent(now) {
    const t = now.getTime();
    for (const e of EVENTS) {
        const start = new Date(e.start).getTime(), end = new Date(e.end).getTime();
        // Roads close a few hours before and reopen a few hours after (see park.geojson notes)
        const roadsFrom = start - (e.roads_before_h ?? 3) * 3600e3, roadsTo = end + (e.roads_after_h ?? 3) * 3600e3;
        // The island and towpaths close for the whole event day(s)
        const zoneFrom = new Date(london(new Date(start)).day + "T00:00").getTime();
        const zoneTo = new Date(london(new Date(end)).day + "T23:59").getTime() + (e.zone_extra_days ?? 0) * 86400e3;
        if (t >= Math.min(roadsFrom, zoneFrom) && t <= Math.max(roadsTo, zoneTo)) {
            return { name: e.name, zone: t >= zoneFrom && t <= zoneTo, roads: t >= roadsFrom && t <= roadsTo,
                westHam: e.type === "west_ham" };
        }
    }
    return null;
}

// ---------- one step ----------
function step(previous, now) {
    const st = previous?._state ?? {};
    const lastT = previous?.t ? previous.t * 1000 : now.getTime() - 15 * 60e3;
    const minutes = Math.max(1, Math.min(MAX_STEP_MIN, Math.round((now.getTime() - lastT) / 60e3)));
    const t = Math.floor(now.getTime() / 1000);
    const { minutes: clock } = london(now);

    // Scenario: a forced one lasts until it expires, then the simulation takes over again
    let scenario = st.scenario ?? { name: "auto", until: null };
    if (scenarioArg) {
        scenario = scenarioArg === "auto" ? { name: "auto", until: null }
            : { name: scenarioArg, until: t + Math.round(scenarioHours * 3600) };
    }
    if (scenario.until && t > scenario.until) scenario = { name: "auto", until: null };
    const sc = scenario.name;

    // Events
    const ev = activeEvent(now);
    const zoneForced = forced(sc, "EVENT-ZONE-01");
    const roadForced = forced(sc, "EVENT-ROAD-01");
    const zone = zoneForced ?? (ev?.zone ? "closed" : "open");
    const roads = roadForced ?? (ev?.roads ? "closed_to_vehicles" : "open");
    const eventDay = zone === "closed" || roads !== "open";
    const westHam = Boolean(ev?.westHam) || sc === "matchday";
    // A forced match day has no calendar entry, so name it for the closure label and panel
    const eventName = ev?.name ?? (sc === "matchday" ? "West Ham match day (demo)" : null);

    // Lifts (keep the last confirmed status when the report is "unknown")
    const liftState = st.lifts ?? {};
    const lifts = features("lift").map((f) => {
        const id = f.properties.id;
        const s = stepUpDown(liftState[id] ?? { up: true, repair_left: 0 }, minutes, LIFT);
        liftState[id] = s;
        let status = forced(sc, id) ?? (Math.random() < LIFT.unknown_prob ? "unknown" : s.up ? "in_service" : "out_of_service");
        const before = previous?.lifts?.find((l) => l.id === id);
        const known = status === "unknown" ? before?.known ?? null : status;
        const at = status === "unknown" ? before?.at ?? null : t;
        return { id, name: f.properties.name, lat: f.properties.lat, lon: f.properties.lon,
            twinId: TWIN_LIFT_IDS[id], status, known, at };
    });

    // Blue badge bays: occupancy follows the day (busiest 11:00-16:00), moves gradually
    const busy = Math.max(0.1, Math.min(0.95, 0.15 + 0.7 * Math.exp(-(((clock - 13.5 * 60) / 180) ** 2))));
    const bluebadge = features("blue_badge_parking").map((f) => {
        const p = f.properties;
        const plus = String(p.bays).endsWith("+");
        const capacity = plus ? BAYS_PLUS : Number(p.bays) || 1;
        const before = previous?.bluebadge?.find((b) => b.id === p.id);
        // Car parks that may close on event days, and the stadium car park that only opens for West Ham
        let status = "open";
        if (eventDay && p.event_day_status === "at_risk") status = "closed_event";
        if (p.id === "BB-08" && !westHam) status = "closed_match_days_only";
        let free = 0;
        if (status === "open") {
            const target = capacity * (1 - (eventDay ? Math.min(0.98, busy + 0.3) : busy));
            const last = before?.free ?? Math.round(target);
            free = Math.round(last + (target - last) * 0.5 + (Math.random() - 0.5) * Math.max(1, capacity * 0.15));
            free = Math.max(0, Math.min(capacity, free));
        }
        return { id: p.id, name: p.name, lat: p.lat, lon: p.lon, capacity, plus, free, status };
    });

    // Park Mobility buggy: runs on the timetable on non-event days; can break down
    const stops = features("park_mobility_buggy_stop");
    const departures = (stops.find((s) => s.properties.stop_number === 1)?.properties.scheduled_times_non_event_days ?? [])
        .map((hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5)));
    const buggyState = stepUpDown(st.buggy ?? { up: true, repair_left: 0 }, minutes, BUGGY);
    const nextDep = departures.find((d) => d >= clock);
    const onLoop = departures.some((d) => clock >= d && clock < d + BUGGY.loop_minutes);
    let buggyStatus;
    if (eventDay) buggyStatus = "no_service_event";
    else if (!buggyState.up) buggyStatus = "out_of_service";
    else if (onLoop) buggyStatus = "running";
    else if (nextDep !== undefined) buggyStatus = "waiting";
    else buggyStatus = "finished_for_today";
    const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const start = stops.find((s) => s.properties.stop_number === 1)?.properties;
    const buggy = { status: buggyStatus, next: nextDep !== undefined && !eventDay && buggyState.up ? hm(nextDep) : null,
        from: start?.name ?? "Information Point", lat: start?.lat ?? null, lon: start?.lon ?? null };

    return {
        t, src: "park_sim", scenario: sc, event: eventName,
        lifts, bluebadge, buggy,
        events: { zone, roads, name: eventName },
        _state: { lifts: liftState, buggy: buggyState, scenario }
    };
}

// ---------- MQTT ----------
const url = local ? `mqtt://${brokerHost}:1883` : `wss://${brokerHost}:8091`;
const client = mqtt.connect(url, local ? {} : { username: process.env.MQTT_USER, password: process.env.MQTT_PASS });
let previous = null;
let done = false;   // set once the step is published, so a reset while closing isn't an error

client.on("error", (error) => {
    if (done) return;
    console.error("[sim] MQTT error:", error.message);
    if (!everyS) process.exit(1);
});
if (!everyS) setTimeout(() => { console.error("[sim] timed out"); process.exit(1); }, 30_000);
client.on("message", (topic, payload) => {
    if (topic !== TOPIC) return;
    try { previous = JSON.parse(payload.toString()); } catch { /* start fresh */ }
});

function publishStep() {
    const message = step(previous, new Date());
    previous = message;
    const text = JSON.stringify(message);
    client.publish(TOPIC, text, { qos: 1, retain: true }, (error) => {
        if (error) console.error("[sim] publish failed:", error.message);
        const out = message.lifts.filter((l) => l.status !== "in_service").map((l) => `${l.id}:${l.status}`);
        console.log(`[sim] ${new Date().toISOString()} scenario=${message.scenario} event=${message.event ?? "-"} ` +
            `lifts=${out.join(",") || "all ok"} buggy=${message.buggy.status} bytes=${text.length}`);
        if (!everyS) {
            done = true;
            client.end(false, () => process.exit(error ? 1 : 0));
        }
    });
}

client.on("connect", () => {
    console.log(`[sim] connected to ${url}`);
    client.subscribe(TOPIC, { qos: 1 });
    // Give the retained message a moment to arrive, then step from it
    setTimeout(() => {
        publishStep();
        if (everyS) setInterval(publishStep, everyS * 1000);
    }, 2500);
});
