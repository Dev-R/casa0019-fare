// One list of lifts with traffic lights: station lifts (TfL, via the lift bridge on mqtt.cetools.org)
// and park lifts (Dabo, via <ROOT>/parklifts from routing/router/live.js). Each row: name, location,
// type, and the last known status (green = working, red = not working) with the time reported.
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

import { toLocal } from "./geoManager.js";
import { createLabel, setLabelText } from "./labelManager.js";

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
 * New message from the lift bridge (or null on page load: use the stored report).
 */
export function showStationLifts(lifts) {
    if (lifts && lifts.src !== "error") {
        tfl = { t: lifts.t, out: (lifts.out ?? []).map((item) => item.id ?? item) };
        try { localStorage.setItem(STORE_KEY, JSON.stringify(tfl)); } catch { /* storage off */ }
    } else if (!tfl) {
        try { tfl = JSON.parse(localStorage.getItem(STORE_KEY)); } catch { tfl = null; }
    }
    render();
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
    park = message;
    showParkLifts(scene, { t: message.t, lifts: message.lifts });
}

const BUGGY_TEXT = {
    running: ["green", "Running now"],
    waiting: ["green", "In service"],
    finished_for_today: ["red", "Finished for today"],
    out_of_service: ["red", "Not running (out of service)"],
    no_service_event: ["red", "No service (event day)"]
};

function renderPark(list) {
    if (!park) return;
    const when = clock(park.t);
    const light = (name) => ({ ...STATES.in_service, light: name, word: "" });

    // Park Mobility buggy
    const [colour, word] = BUGGY_TEXT[park.buggy?.status] ?? ["grey", "No report"];
    addRow(list, { ...light(colour), word }, "Park Mobility buggy", `From ${park.buggy?.from ?? "Information Point"}`,
        "Mobility service (simulated)", park.buggy?.next ? `next ${park.buggy.next}, at ${when}` : `at ${when}`);

    // Event closures
    const zoneClosed = park.events?.zone === "closed";
    addRow(list, { ...light(zoneClosed ? "red" : "green"), word: zoneClosed ? "Closed" : "Open" },
        "Stadium island and towpaths", park.events?.name ?? "London Stadium", "Event closure (simulated)", `at ${when}`);
    const roadsClosed = park.events?.roads && park.events.roads !== "open";
    addRow(list, { ...light(roadsClosed ? "red" : "green"), word: roadsClosed ? "Closed to vehicles" : "Open" },
        "Event road closures", "12 roads around the stadium", "Taxis and drop-off (simulated)", `at ${when}`);

    // Blue badge bays
    const reason = { closed_event: "Closed (event day)", closed_match_days_only: "West Ham match days only" };
    for (const bay of park.bluebadge ?? []) {
        const open = bay.status === "open";
        const word = open ? `${bay.free} of ${bay.capacity}${bay.plus ? "+" : ""} free` : reason[bay.status] ?? "Closed";
        addRow(list, { ...light(open && bay.free > 0 ? "green" : "red"), word }, "Blue badge bays", bay.name,
            "Blue badge parking (simulated)", `at ${when}`);
    }
}

function parkState(lift) {
    const known = lift.known ?? (lift.status in STATES ? lift.status : null);
    const at = lift.at ?? (known ? dabo?.t : null);
    return { state: STATES[known] ?? STATES.none, at, confirmed: lift.status === known };
}

function render() {
    const list = document.getElementById("lift-list");

    if (!list) return;

    document.getElementById("lifts").hidden = false;
    list.replaceChildren();

    // Station lifts (TfL)
    const tflOld = tfl && Date.now() / 1000 - tfl.t > STALE_S;
    for (const station of STATIONS) {
        const out = tfl?.out.some((id) => station.ids.includes(id));
        const state = !tfl ? STATES.none : out ? STATES.out_of_service : STATES.in_service;
        addRow(list, state, `${station.name} lifts`, `${station.name} station`, "Station lift (TfL, live)",
            tfl ? `${tflOld ? "last known " : ""}${clock(tfl.t)}` : "");
    }

    // Park lifts (Dabo)
    for (const lift of dabo?.lifts ?? []) {
        const { state, at, confirmed } = parkState(lift);
        const info = PARK[lift.id] ?? { name: lift.name, location: "" };
        addRow(list, state, info.name, info.location, "Park lift (simulated)",
            at ? `${confirmed ? "" : "last known "}${clock(at)}` : "");
    }

    renderPark(list);
}

function addRow(list, state, name, location, type, when) {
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
