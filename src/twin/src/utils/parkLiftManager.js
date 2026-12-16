// One list of lifts with traffic lights: station lifts (TfL, via the lift bridge on mqtt.cetools.org)
// and park lifts (Dabo, via <ROOT>/parklifts from routing/router/live.js). Each row: name, location,
// type, and the last known status (green = working, red = not working) with the time reported.
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";

import { toLocal } from "./geoManager.js";
import { createLabel, setLabelText } from "./labelManager.js";
import { showClosures } from "./closureManager.js";
import { infoButton } from "./infoManager.js";

const STATES = {
    in_service: { word: "Working", light: "green", color: new Color3(0.1, 0.65, 0.25), label: "rgba(0, 108, 60, 0.95)" },
    out_of_service: { word: "Not working", light: "red", color: new Color3(0.8, 0.1, 0.1), label: "rgba(176, 20, 20, 0.95)" },
    none: { word: "Waiting for first report", light: "grey", color: new Color3(0.5, 0.5, 0.5), label: "rgba(80, 80, 80, 0.95)" }
};

// Station lifts the bridge watches (src/bridge/lift_bridge.js WATCH), one row per station
const STATIONS = [
    { name: "Stratford", ids: ["HUBSRA", "940GZZLUSTD"] },
    { name: "Stratford DLR", ids: ["940GZZDLSTD"] },
    { name: "Stratford International", ids: ["940GZZDLSIT"] },
    { name: "Pudding Mill Lane", ids: ["940GZZDLPUD"] },
    { name: "Hackney Wick", ids: ["910GHACKNYW"] }
];

// Map positions of those stations, from TfL's StopPoint API (read 2026-12-16). One marker per
// station: the feed says which station has a lift out, not which lift. Stratford and Stratford DLR
// are about 15 m apart, so they share a marker.
// Pudding Mill Lane (51.534302, -0.012755) is 59 m from the ticket machine, too close for both to
// show: its sign stands beside the machine's pin and its label above "You are here".
// sign and text move the sign and label [right, up] in the camera-facing plane, to keep them clear
// of their neighbours, first of all in the opening view.
const STATION_MARKERS = [
    { name: "Stratford", ids: ["HUBSRA", "940GZZLUSTD", "940GZZDLSTD"], lat: 51.541806, lon: -0.003458 },
    { name: "Stratford Int'l", ids: ["940GZZDLSIT"], lat: 51.545265, lon: -0.009638 },
    { name: "Pudding Mill Ln", ids: ["940GZZDLPUD"], lat: 51.5343, lon: -0.0136, labelY: 88, sign: [38, -16], text: [0, 42] },
    { name: "Hackney Wick", ids: ["910GHACKNYW"], lat: 51.54341, lon: -0.02492, text: [-80, 12] }
];

// Park lifts: short name and location for the list (ids from routing/data/park.geojson).
// A lift not listed here still shows, with its GeoJSON name.
const PARK = {
    "LIFT-AQUATICS": { name: "Riverside lift", location: "London Aquatics Centre" },
    "LIFT-STADIUM": { name: "Bridge 4 lift", location: "London Stadium" },
    "LIFT-CARPENTERS": { name: "Carpenters Road lift", location: "Aquatics Centre north side" },
    "LIFT-EASTBANK": { name: "East Bank Walk lift", location: "Waterfront Square, East Bank" },
    "LIFT-WHITEPOST": { name: "White Post Lane lift", location: "Hackney Wick side" },
    "LIFT-WALLIS": { name: "Wallis Road bridge lift", location: "Hackney Wick entrance" },
    "LIFT-CARPARK": { name: "Car park lift", location: "North Park multi-storey" }
};

const STALE_S = 3 * 60 * 60;            // TfL: older than 3 hours is not current
const STORE_KEY = "fairfare.tflLifts";  // last good TfL report, so a reload still shows it
const markers = {};                     // park lift id -> { mesh, label }

let tfl = null;    // { t, out[] } last good TfL report
let dabo = null;   // last park lifts message (Dabo parklifts or the simulator's park)
let park = null;   // last simulator message: blue badge bays, buggy, events

const clock = (t) => new Date(t * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/**
 * How many of the park's stations have a lift out, from the bridge's out[] list.
 */
export function stationsWithLiftOut(out) {
    return STATIONS.filter((station) => out.some((id) => station.ids.includes(id))).length;
}

/**
 * New message from the lift bridge (or null on page load: use the stored report).
 */
export function showStationLifts(scene, lifts) {
    if (lifts && lifts.src !== "error") {
        tfl = { t: lifts.t, out: (lifts.out ?? []).map((item) => item.id ?? item) };
        try { localStorage.setItem(STORE_KEY, JSON.stringify(tfl)); } catch { /* storage off */ }
    } else if (!tfl) {
        try { tfl = JSON.parse(localStorage.getItem(STORE_KEY)); } catch { tfl = null; }
    }
    render();
    showStationMarkers(scene);
}

const stationMarkers = {};   // station name -> { texture, label, state }

/**
 * Station lifts on the map (TfL, live): a round sign, so they are not mistaken for the simulated
 * park lifts (posts), in the same green, red and grey as the Live access list.
 */
function showStationMarkers(scene) {
    if (!scene) return;
    const old = tfl && Date.now() / 1000 - tfl.t > STALE_S;
    for (const station of STATION_MARKERS) {
        let marker = stationMarkers[station.name];
        if (!marker) {
            const point = toLocal(station.lat, station.lon);
            const texture = createSign(scene, `station-${station.name}`, point);
            const label = createLabel(scene, "", 46);
            label.position = new Vector3(point.x, station.labelY ?? 66, point.z);
            const [right, up] = station.text ?? [0, 12];
            label.bakeTransformIntoVertices(Matrix.Translation(right, up, 0));
            if (station.sign) {
                scene.getMeshByName(`station-${station.name}`)
                    .bakeTransformIntoVertices(Matrix.Translation(...station.sign, 0));
            }
            marker = stationMarkers[station.name] = { texture, label, state: null };
        }
        const out = tfl?.out.some((id) => station.ids.includes(id));
        const state = !tfl ? STATES.none : out ? STATES.out_of_service : STATES.in_service;
        if (marker.state !== state) { drawStationSign(marker.texture, state); marker.state = state; }
        const word = !tfl ? "waiting" : `${out ? "lift out" : "lifts OK"}${old ? ", last known" : ""} ${clock(tfl.t)}`;
        setLabelText(marker.label, `${station.name}: ${word}`, state.label);
    }
}

/** Station sign: a disc in the state colour with the up and down arrows of a lift. */
function drawStationSign(texture, state) {
    const ctx = texture.getContext();
    ctx.clearRect(0, 0, 128, 128);
    ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2);
    ctx.fillStyle = state.label; ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = "#ffffff"; ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(64, 24); ctx.lineTo(90, 56); ctx.lineTo(38, 56); ctx.closePath(); ctx.fill();    // up
    ctx.beginPath(); ctx.moveTo(64, 104); ctx.lineTo(90, 72); ctx.lineTo(38, 72); ctx.closePath(); ctx.fill();   // down
    texture.update();
}

/**
 * New parklifts message from Dabo: also colours the map posts.
 */
export function showParkLifts(scene, message) {
    if (!Array.isArray(message?.lifts)) return;
    dabo = message;
    render();

    for (const lift of message.lifts) {
        const { state, at } = parkState(lift);
        let marker = markers[lift.id];

        // The lift the twin's routes use (twinId) already has its own box on the map
        if (!marker && scene && Number.isFinite(lift.lat) && !lift.twinId) {
            const point = toLocal(lift.lat, lift.lon);
            const mesh = CreateCylinder(`parklift-${lift.id}`, { diameter: 16, height: 30 }, scene);
            mesh.position = new Vector3(point.x, 15, point.z);
            mesh.isPickable = false;
            mesh.material = new StandardMaterial(`parkliftMat-${lift.id}`, scene);
            mesh.material.disableLighting = true;

            const label = createLabel(scene, "", 40);
            label.position = new Vector3(point.x, 62, point.z);
            marker = markers[lift.id] = { mesh, label };
        }

        if (marker) {
            marker.mesh.material.diffuseColor = state.color;
            marker.mesh.material.emissiveColor = state.color;
            const name = PARK[lift.id]?.name ?? lift.id;
            setLabelText(marker.label, at ? `${name}: ${state.word} ${clock(at)}` : name, state.label);
        }
    }
}

/**
 * New message from the park simulator (src/sim/park_sim.js): lifts, blue badge bays, buggy, events.
 */
export function showPark(scene, message) {
    if (!message?.lifts) return;
    reported = { scene, message };
    drawPark();
}

/**
 * The "What if there's an event on?" switch: shows the latest park report as a West Ham match day
 * (closure zone and roads closed, car parks at risk closed, no buggy), the way the simulator does it.
 */
export function setEventWhatIf(on) {
    eventWhatIf = on;
    if (reported) drawPark();
}

/** Is an event closure on, live or as the what-if? */
export function eventIsOn() {
    return park?.events?.zone === "closed";
}

let reported = null;      // last park report and its scene
let eventWhatIf = false;
// Car parks marked event_day_status "at_risk" in routing/data/park.geojson; BB-08 opens on match days
const AT_RISK_BAYS = ["BB-04", "BB-06", "BB-07"];

function asMatchDay(m) {
    return {
        ...m,
        event: "West Ham match day (what if)",
        events: { zone: "closed", roads: "closed_to_vehicles", name: "West Ham match day (what if)" },
        bluebadge: (m.bluebadge ?? []).map((b) =>
            AT_RISK_BAYS.includes(b.id) ? { ...b, status: "closed_event", free: 0 }
                : b.status === "closed_match_days_only" ? { ...b, status: "open", free: b.capacity }
                    : b),
        buggy: m.buggy && { ...m.buggy, status: "no_service_event", next: null }
    };
}

function drawPark() {
    const { scene } = reported;
    const message = eventWhatIf ? asMatchDay(reported.message) : reported.message;
    park = message;
    showParkLifts(scene, { t: message.t, lifts: message.lifts });
    showBays(scene, message);
    showBuggyStart(scene, message);
    showClosures(scene, message);
}

// Park Mobility buggy start point: an information-point sign (white "i", own drawing) at the
// Information Point, on a blue face. The live status is a dot in its corner: green when running or in service, red otherwise
// (no service on event days, out of service, finished for today).
// Older park messages have no position: the Information Point, from park.geojson stop 1.
const BUGGY_START = { lat: 51.541709, lon: -0.009937 };
let buggyMarker = null;

function showBuggyStart(scene, message) {
    if (!scene || !message.buggy) return;
    const lat = message.buggy.lat ?? BUGGY_START.lat, lon = message.buggy.lon ?? BUGGY_START.lon;
    if (!buggyMarker) {
        const point = toLocal(lat, lon);
        const texture = createSign(scene, "buggy-start", point, { info: "buggy" });
        const label = createLabel(scene, "", 46);
        label.position = new Vector3(point.x, 66, point.z);
        buggyMarker = { texture, label, colour: null };
    }
    const [colour, word] = BUGGY_TEXT[message.buggy.status] ?? ["grey", "No report"];
    const state = colour === "green" ? STATES.in_service : colour === "red" ? STATES.out_of_service : STATES.none;
    // Blue information sign; the live status is the dot in its corner and the label colour
    const face = { green: "#1aa640", red: "#b01414" }[colour] ?? "#8a8a8a";
    if (buggyMarker.colour !== face) {
        const ctx = signFace(buggyMarker.texture, "#1d5bb5");
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(64, 34, 11, 0, Math.PI * 2); ctx.fill();   // dot of the i
        ctx.beginPath(); ctx.roundRect(54, 54, 20, 50, 4); ctx.fill();      // stem
        ctx.fillRect(46, 54, 16, 9);                                         // serif
        ctx.fillRect(46, 96, 36, 9);                                         // foot
        ctx.beginPath(); ctx.arc(104, 24, 17, 0, Math.PI * 2);               // status dot
        ctx.fillStyle = face; ctx.fill();
        ctx.lineWidth = 5; ctx.strokeStyle = "#ffffff"; ctx.stroke();
        buggyMarker.texture.update();
        buggyMarker.colour = face;
    }
    const next = message.buggy.next ? `, next ${message.buggy.next}` : "";
    setLabelText(buggyMarker.label, `Buggy start: ${word}${next} ${clock(message.t)}`, state.label);
}

// Blue badge bays on the map: a square sign per car park with a white wheelchair symbol, like a
// Blue Badge, on a short post, and a label with free spaces and report time. Blue when there is
// space; red when full or closed; graphite when shut as expected (the stadium car park outside
// West Ham match days).
const BAY_COLOURS = {
    free: { sign: "#1d5bb5", label: "rgba(29, 91, 181, 0.95)" },
    none: { sign: "#b01414", label: "rgba(176, 20, 20, 0.95)" },
    shut: { sign: "#3a3b3e", label: "rgba(31, 32, 35, 0.92)" }
};
const bayMarkers = {};   // bay id -> { sign, texture, label, kind }
// The North Park car park and the lift inside it share one map position. A bay this close to a lift
// gets its sign beside the lift post and its label a row higher, so the lift stays visible. The
// shift is inside the camera-facing planes, so it holds from every side and at any zoom.
const SAME_PLACE_M = 10;
const SIGN_ASIDE = Matrix.Translation(28, 0, 0);
const LABEL_UP = Matrix.Translation(0, 46, 0);

/** A map sign: a square that faces the camera, on a short graphite post. */
function createSign(scene, name, point, info = null) {
    const post = CreateCylinder(`${name}Post`, { diameter: 3, height: 18 }, scene);
    post.position = new Vector3(point.x, 9, point.z);
    post.isPickable = false;
    post.material = new StandardMaterial(`${name}PostMat`, scene);
    post.material.disableLighting = true;
    post.material.emissiveColor = new Color3(0.12, 0.13, 0.14);

    const sign = CreatePlane(name, { size: 30 }, scene);
    sign.position = new Vector3(point.x, 32, point.z);
    sign.billboardMode = Mesh.BILLBOARDMODE_ALL;
    // A sign with info opens a pop-up on hover or tap (infoManager.js)
    sign.isPickable = Boolean(info);
    sign.metadata = info;
    const texture = new DynamicTexture(`${name}Tex`, { width: 128, height: 128 }, scene, true);
    texture.hasAlpha = true;
    const material = new StandardMaterial(`${name}Mat`, scene);
    material.diffuseTexture = texture;
    material.emissiveColor = Color3.White();
    material.disableLighting = true;
    material.backFaceCulling = false;
    material.useAlphaFromDiffuseTexture = true;
    sign.material = material;
    return texture;
}

/** The sign's face: a rounded square in the state colour with a white edge; returns the context. */
function signFace(texture, colour) {
    const ctx = texture.getContext();
    const s = 128;
    ctx.clearRect(0, 0, s, s);
    ctx.fillStyle = colour;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(4, 4, s - 8, s - 8, 18);
    ctx.fill();
    ctx.stroke();
    return ctx;
}

/** Blue Badge sign: a white wheelchair user (own drawing). */
function drawBaySign(texture, colour) {
    const ctx = signFace(texture, colour);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath(); ctx.arc(64, 26, 9, 0, Math.PI * 2); ctx.fill();            // head
    ctx.beginPath(); ctx.moveTo(62, 42); ctx.lineTo(60, 72); ctx.lineTo(84, 72); // back and seat
    ctx.lineTo(94, 98); ctx.stroke();                                            // leg
    ctx.beginPath(); ctx.moveTo(61, 54); ctx.lineTo(80, 54); ctx.stroke();       // arm
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(56, 86, 22, -0.2 * Math.PI, 1.35 * Math.PI); ctx.stroke(); // wheel
    texture.update();
}

function showBays(scene, message) {
    if (!scene) return;
    const reason = { closed_event: "closed (event day)", closed_match_days_only: "match days only" };
    for (const bay of message.bluebadge ?? []) {
        if (!Number.isFinite(bay.lat)) continue;
        let marker = bayMarkers[bay.id];
        if (!marker) {
            const point = toLocal(bay.lat, bay.lon);
            const texture = createSign(scene, `bay-${bay.id}`, point, { info: "bay", id: bay.id });
            const label = createLabel(scene, "", 46);
            label.position = new Vector3(point.x, 66, point.z);
            const byLift = (message.lifts ?? []).some((lift) => {
                if (!Number.isFinite(lift.lat)) return false;
                const post = toLocal(lift.lat, lift.lon);
                return Math.hypot(post.x - point.x, post.z - point.z) < SAME_PLACE_M;
            });
            if (byLift) {
                scene.getMeshByName(`bay-${bay.id}`).bakeTransformIntoVertices(SIGN_ASIDE);
                label.bakeTransformIntoVertices(LABEL_UP);
            }
            marker = bayMarkers[bay.id] = { texture, label, kind: null };
        }
        const open = bay.status === "open";
        const kind = open && bay.free > 0 ? "free" : bay.status === "closed_match_days_only" ? "shut" : "none";
        const word = open ? `${bay.free} of ${bay.capacity}${bay.plus ? "+" : ""} free` : reason[bay.status] ?? "closed";
        if (marker.kind !== kind) { drawBaySign(marker.texture, BAY_COLOURS[kind].sign); marker.kind = kind; }
        setLabelText(marker.label, `Blue badge: ${word} ${clock(message.t)}`, BAY_COLOURS[kind].label);
    }
}

const BUGGY_TEXT = {
    running: ["green", "Running now"],
    waiting: ["green", "In service"],
    finished_for_today: ["red", "Finished for today"],
    out_of_service: ["red", "Not running (out of service)"],
    no_service_event: ["red", "No service (event day)"]
};

// The panel groups rows by category. Each group is a collapsed section with one summary light
// (green: nothing wrong, red: something needs attention, grey: no report yet); opening it shows
// the rows. Groups the user opened stay open when new data arrives.
const openGroups = new Set();

// The same summaries as pills in the top bar; a pill opens its section. ?bar=0 turns them off.
const SHOW_BAR = new URLSearchParams(location.search).get("bar") !== "0";
// Live access lives in the top bar: each pill opens its own drop-down with the details.
// ?live=panel brings back the old list in the side panel.
const LIVE_TOP = SHOW_BAR && new URLSearchParams(location.search).get("live") !== "panel";
let menuGroup = null;   // the group whose drop-down is open, if any
if (LIVE_TOP) {
    document.body.classList.add("live-top");
    const menu = document.createElement("div");
    menu.id = "pill-menu";
    menu.hidden = true;
    document.body.append(menu);
    const close = () => { if (menuGroup) { menuGroup = null; render(); } };
    document.addEventListener("click", (e) => {
        // A pill click re-draws the bar, so its target may be gone by now: that is not an outside click
        if (!e.target.isConnected || e.target.closest("#pill-menu, #status-bar, #map-info")) return;
        close();
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    addEventListener("resize", () => placeMenu());
    // On a phone the pills scroll sideways: keep the drop-down under its pill
    document.getElementById("status-scroll")?.addEventListener("scroll", () => placeMenu(), { passive: true });
}
const SHORT = { stations: "Station lifts", parklifts: "Park lifts", parking: "Blue Badge parking", events: "Events", buggy: "Park Mobility buggy" };

/** A row's light state for a simple green/red/grey light with its own word. */
const light = (name, word) => ({ ...STATES.in_service, light: name, word });

function parkState(lift) {
    const known = lift.known ?? (lift.status in STATES ? lift.status : null);
    const at = lift.at ?? (known ? dabo?.t : null);
    return { state: STATES[known] ?? STATES.none, at, confirmed: lift.status === known };
}

/** Station lifts (TfL, live): one row per station. */
function stationGroup() {
    const tflOld = tfl && Date.now() / 1000 - tfl.t > STALE_S;
    const rows = STATIONS.map((station) => {
        const out = tfl?.out.some((id) => station.ids.includes(id));
        const state = !tfl ? STATES.none : out ? STATES.out_of_service : STATES.in_service;
        return { state, name: `${station.name} lifts`, location: `${station.name} station`, type: "Station lift (TfL, live)",
            when: tfl ? `${tflOld ? "last known " : ""}${clock(tfl.t)}` : "" };
    });
    return { id: "stations", title: "Station lifts", rows, unit: ["station", "stations"], problem: "with a lift out" };
}

/** Park lifts (simulated): last confirmed status per lift. */
function parkLiftGroup() {
    const rows = (dabo?.lifts ?? []).map((lift) => {
        const { state, at, confirmed } = parkState(lift);
        const info = PARK[lift.id] ?? { name: lift.name, location: "" };
        return { state, name: info.name, location: info.location, type: "Park lift (simulated)",
            when: at ? `${confirmed ? "" : "last known "}${clock(at)}` : "" };
    });
    return { id: "parklifts", title: "Park lifts", rows, unit: ["lift", "lifts"], problem: "not working" };
}

/** Blue badge bays (simulated): free bays per car park. */
function parkingGroup() {
    if (!park) return { id: "parking", title: "Blue Badge parking", rows: [] };
    const when = `at ${clock(park.t)}`;
    const reason = { closed_event: "Closed (event day)", closed_match_days_only: "West Ham match days only" };
    const rows = (park.bluebadge ?? []).map((bay) => {
        const open = bay.status === "open";
        const word = open ? `${bay.free} of ${bay.capacity}${bay.plus ? "+" : ""} free` : reason[bay.status] ?? "Closed";
        // A car park that only opens on match days is expected to be shut: not a problem
        const expected = bay.status === "closed_match_days_only";
        return { state: light(open && bay.free > 0 ? "green" : "red", word), name: bay.name, location: "",
            type: "Blue badge parking (simulated)", when, ignore: expected };
    });
    const free = (park.bluebadge ?? []).filter((b) => b.status === "open").reduce((n, b) => n + b.free, 0);
    const bad = rows.filter((r) => r.state.light === "red" && !r.ignore).length;
    return { id: "parking", title: "Blue Badge parking", rows, unit: ["car park", "car parks"], problem: "full or closed",
        okText: `${free} bays free`, barText: `${bad} full or closed` };
}

/** Event closures (simulated): stadium island and towpaths, and road closures for vehicles. */
function eventGroup() {
    if (!park) return { id: "events", title: "Events and closures", rows: [] };
    const when = `at ${clock(park.t)}`;
    const zoneClosed = park.events?.zone === "closed";
    const roadsClosed = Boolean(park.events?.roads) && park.events.roads !== "open";
    const rows = [
        { state: light(zoneClosed ? "red" : "green", zoneClosed ? "Closed" : "Open"), name: "Stadium island and towpaths",
            location: park.events?.name ?? "London Stadium", type: "Event closure (simulated)", when },
        { state: light(roadsClosed ? "red" : "green", roadsClosed ? "Closed to vehicles" : "Open"), name: "Event road closures",
            location: "12 roads around the stadium", type: "Taxis and drop-off (simulated)", when }
    ];
    return { id: "events", title: "Events and closures", rows, unit: ["closure", "closures"], problem: "in place",
        okText: "No closures", barText: "Closures in place", badText: park.events?.name ? `${park.events.name}: closures in place` : null };
}

/** Park Mobility buggy (simulated). */
function buggyGroup() {
    if (!park) return { id: "buggy", title: "Park Mobility buggy", rows: [] };
    const [colour, word] = BUGGY_TEXT[park.buggy?.status] ?? ["grey", "No report"];
    const when = park.buggy?.next ? `next ${park.buggy.next}, at ${clock(park.t)}` : `at ${clock(park.t)}`;
    const rows = [{ state: light(colour, word), name: "Park Mobility buggy", location: `From ${park.buggy?.from ?? "Information Point"}`,
        type: "Mobility service (simulated)", when }];
    // Shorter in the top bar on event days
    const barText = park.buggy?.status === "no_service_event" ? "No service today" : word;
    return { id: "buggy", title: "Park Mobility buggy", rows, okText: word, badText: word, barText };
}

/** The summary light and words for a group, from its rows. */
function summarise(group) {
    if (!group.rows.length || group.rows.every((r) => r.state.light === "grey")) {
        return { light: "grey", text: "Waiting for first report" };
    }
    const bad = group.rows.filter((r) => r.state.light === "red" && !r.ignore);
    if (!bad.length) return { light: "green", text: group.okText ?? "All working" };
    if (group.badText) return { light: "red", text: group.badText };
    const [one, many] = group.unit ?? ["item", "items"];
    return { light: "red", text: `${bad.length} ${bad.length === 1 ? one : many} ${group.problem}` };
}

function render() {
    const list = document.getElementById("lift-list");

    if (!list) return;

    const section = document.getElementById("lifts");
    if (section.hidden) {
        section.hidden = false;
        // The top-bar pills already give the summary, so the panel's list starts closed then
        document.getElementById("lifts-box").open = !SHOW_BAR;
    }
    list.replaceChildren();

    const groups = [stationGroup(), parkLiftGroup(), parkingGroup(), eventGroup(), buggyGroup()]
        .filter((group) => group.rows.length || group.id === "stations");   // no park data yet: no empty sections
    for (const group of groups) addGroup(list, group);
    // How many sections need attention, on the closed Live access heading
    const bad = groups.filter((group) => summarise(group).light === "red").length;
    const hint = document.getElementById("lifts-hint");
    hint.textContent = bad ? `${bad} need${bad === 1 ? "s" : ""} attention` : "All clear";
    hint.classList.toggle("alert", bad > 0);   // red, with a Show/Hide cue, so it asks to be opened
    if (SHOW_BAR) {
        renderBar(groups);
        if (LIVE_TOP) renderMenu(groups);
        document.getElementById("data-status")?.setAttribute("hidden", "");   // the Stations pill says the same
    }
}

function renderBar(groups) {
    const bar = document.getElementById("status-bar");
    if (!bar) return;
    bar.hidden = false;
    bar.replaceChildren();
    for (const group of groups) {
        const summary = summarise(group);
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "status-pill";
        pill.title = `${group.title}: ${summary.text}`;
        pill.innerHTML = `<span class="lift-light lift-${summary.light}" aria-hidden="true"></span><span class="pill-name"></span><span class="pill-text"></span>`;
        pill.querySelector(".pill-name").textContent = SHORT[group.id] ?? group.title;
        // A short form in the bar where the panel text is long (the event name)
        pill.querySelector(".pill-text").textContent = summary.light === "red" && group.barText ? group.barText : summary.text;
        pill.dataset.group = group.id;
        if (LIVE_TOP) {
            // Click once: its drop-down opens under the pill. Click again (or anywhere else): it closes.
            pill.setAttribute("aria-expanded", String(menuGroup === group.id));
            pill.setAttribute("aria-controls", "pill-menu");
            pill.classList.toggle("open", menuGroup === group.id);
            pill.addEventListener("click", () => {
                menuGroup = menuGroup === group.id ? null : group.id;
                render();
            });
            bar.append(pill);
            continue;
        }
        // Click once: open the panel at that section. Click again: fold that section back up.
        const box = document.getElementById("lifts-box");
        pill.addEventListener("click", () => {
            // Read the state now: the section may have been opened or closed in the panel since
            const isOpen = box.open && openGroups.has(group.id) && !document.body.classList.contains("panel-hidden");
            if (isOpen) {
                openGroups.delete(group.id);
                render();
                return;
            }
            if (document.body.classList.contains("panel-hidden")) document.getElementById("panel-toggle").click();
            box.open = true;
            openGroups.add(group.id);
            render();
            document.querySelector(`[data-group="${group.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        bar.append(pill);
    }
}

/** ?live=top: the open pill's drop-down, with the same rows the side panel had. */
function renderMenu(groups) {
    const menu = document.getElementById("pill-menu");
    const group = groups.find((g) => g.id === menuGroup);
    if (!group) { menu.hidden = true; menu.replaceChildren(); return; }
    const summary = summarise(group);
    menu.setAttribute("role", "region");
    menu.setAttribute("aria-label", group.title);
    menu.innerHTML = `<div class="menu-head"><span class="lift-light lift-${summary.light}" aria-hidden="true"></span>
        <h2 class="access-title"></h2><span class="access-status"></span></div>`;
    menu.querySelector(".access-title").textContent = group.title;
    menu.querySelector(".access-status").textContent = summary.text;
    menu.querySelector(".access-title").after(infoButton(group.id, group.title));
    const rows = document.createElement("ul");
    rows.className = "access-rows";
    for (const row of group.rows) addRow(rows, row);
    menu.append(rows);
    menu.hidden = false;
    placeMenu();
}

/** Line the drop-down up under its pill, kept inside the window. */
function placeMenu() {
    const menu = document.getElementById("pill-menu");
    const pill = menuGroup && document.querySelector(`#status-bar [data-group="${menuGroup}"]`);
    if (!menu || menu.hidden || !pill) return;
    const r = pill.getBoundingClientRect();
    const width = menu.offsetWidth;
    menu.style.top = `${r.bottom + 10}px`;
    menu.style.maxHeight = `${innerHeight - r.bottom - 22}px`;   // scrolls inside if long, never off the screen
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - width - 8))}px`;
}

function addGroup(list, group) {
    const summary = summarise(group);
    const item = document.createElement("li");
    item.className = "access-group";
    item.dataset.group = group.id;

    const details = document.createElement("details");
    details.open = openGroups.has(group.id);
    details.addEventListener("toggle", () => {
        if (details.open) openGroups.add(group.id); else openGroups.delete(group.id);
    });

    const head = document.createElement("summary");
    head.className = "access-summary";
    head.innerHTML = `<span class="lift-light lift-${summary.light}" aria-hidden="true"></span>
        <span class="access-title"></span><span class="access-status"></span>`;
    head.querySelector(".access-title").textContent = group.title;
    head.querySelector(".access-status").textContent = summary.text;
    head.querySelector(".access-title").after(infoButton(group.id, group.title));
    details.append(head);

    const rows = document.createElement("ul");
    rows.className = "access-rows";
    for (const row of group.rows) addRow(rows, row);
    details.append(rows);

    item.append(details);
    list.append(item);
}

function addRow(list, { state, name, location, type, when }) {
    const item = document.createElement("li");
    item.className = "lift-row";
    item.innerHTML = `<span class="lift-light lift-${state.light}" aria-hidden="true"></span>
        <span class="lift-text"><strong class="lift-name"></strong><span class="lift-meta"></span></span>
        <span class="lift-state"><span class="lift-word"></span><span class="lift-when"></span></span>`;
    item.querySelector(".lift-name").textContent = name;
    item.querySelector(".lift-meta").textContent = [location, type].filter(Boolean).join(" · ");
    item.querySelector(".lift-word").textContent = state.word;
    item.querySelector(".lift-when").textContent = when;
    list.append(item);
}
