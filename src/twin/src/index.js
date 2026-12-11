import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color4 } from "@babylonjs/core/Maths/math.color";

import "./style.css";

import { toLocal, formatMetres } from "./utils/geoManager.js";
import {
    createGround,
    createVenues,
    createMachinePin,
    createLift,
    highlightVenue,
    setLiftOut
} from "./utils/mapManager.js";
import { showRoutes, clearRoutes } from "./utils/routeManager.js";
import {
    initGuide,
    setGuideRoute,
    clearGuide,
    goToStep,
    nextStep,
    previousStep,
    setSpeaking,
    followPosition
} from "./utils/guideManager.js";
import { focusPoint, focusBetween } from "./utils/focusManager.js";
import { startLocation, stopLocation } from "./utils/locationManager.js";
import {
    createVenueButtons,
    showStart,
    showResult,
    showInsideClosure,
    showDirections,
    showCurrentDirection,
    setBadge,
    setPill,
    setText
} from "./utils/panelManager.js";
import { createMQTTController } from "./utils/mqttController.js";
import { initInfo } from "./utils/infoManager.js";
import { setClosureHoles } from "./utils/closureManager.js";
import { showPark, showParkLifts, showStationLifts, stationsWithLiftOut, setEventWhatIf, eventIsOn } from "./utils/parkLiftManager.js";

// The machine and the lift bridge publish under this topic.
// The twin only listens, so it connects without a user name or password.
const MQTT_BROKER = "mqtt.cetools.org";
// Dabo's simulated park lifts come from a separate broker, kept apart from the real TfL feed:
// ?dabo=localhost (or ?broker=localhost) listens to src/routing/router/broker.js for <ROOT>/parklifts
const params = new URLSearchParams(location.search);
const DABO_BROKER = params.get("dabo") || params.get("broker");
const MQTT_TOPIC = "student/CASA0019/fare-fair";

// The bridge publishes every 2 minutes (laptop) or 2 hours (GitHub Action);
// older than 3 hours is not "live"
const LIFT_STALE_MS = 3 * 60 * 60 * 1000;

const canvas = document.getElementById("renderCanvas");
// Render at the screen's real pixel density (capped at 2), or it looks blurry
const engine = new Engine(canvas, true, {}, true);
engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));

// What the twin is showing
let data = null;           // routes.json
let venueSlug = null;      // chosen venue, null = overview
let activeRoute = "step";  // route being guided: "step" or "foot"

// Reasons the park lift can be out
let whatIf = false;          // the What If switch on this page
let machineLiftOut = false;  // the machine says so (DEMO or a live fault)
let feedLiftOut = false;     // the lift bridge says so
let daboLiftOut = false;     // Dabo's simulated lift that stands for this one is out
let daboLiftAt = null;       // when that lift's status was last confirmed (for the map tag)

const createScene = async () => {
    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.85, 0.89, 0.92, 1);

    const camera = new ArcRotateCamera(
        "camera",
        -Math.PI / 2,
        0.9,
        2800,
        Vector3.Zero(),
        scene
    );
    camera.attachControl(canvas, true);
    camera.lowerRadiusLimit = 150;
    camera.upperRadiusLimit = 5000;
    camera.upperBetaLimit = 1.35;
    camera.wheelPrecision = 0.4;
    camera.panningSensibility = 6;
    camera.maxZ = 20000;
    fitFov(camera);

    new HemisphericLight("light", new Vector3(0.3, 1, 0.2), scene);

    // Route data made by scripts/fetchRoutes.js
    const response = await fetch(`${import.meta.env.BASE_URL}data/routes.json`);
    data = await response.json();

    createGround(scene);
    createVenues(scene, data.venues, chooseVenue);
    // The stadium sits inside the event zone: keep the hatching off its footprint
    setClosureHoles([data.venues.stadium?.footprint].filter(Boolean));
    createMachinePin(scene, data.start);
    createLift(scene, data.lift);

    return scene;
};

createScene().then((scene) => {
    initGuide(scene, showCurrentDirection);
    initPanel(scene);
    initInfo(scene);
    initMQTT();

    // A ticket's QR code opens the twin at that venue: ?v=stadium
    const linked = new URLSearchParams(location.search).get("v");

    if (data.venues[linked]) {
        // The ticket holder keeps their own venue
        document.getElementById("follow-machine").checked = false;
        chooseVenue(linked);
        // The AR view keeps the ticket's venue too
        document.getElementById("ar-link").href = `./ar.html?v=${linked}`;
    } else {
        showOverview();
    }

    engine.resize();
    engine.runRenderLoop(() => {
        scene.render();
    });

    // Small hook for testing from the browser console
    window.twin = { scene, chooseVenue, showOverview };
});

window.addEventListener("resize", () => {
    engine.resize();
    if (scene?.activeCamera) fitFov(scene.activeCamera);
});

/**
 * On a phone held upright, fix the camera's view width instead of its height,
 * so the map shows as much ground side to side as it does on a wide screen.
 */
function fitFov(camera) {
    camera.fovMode = engine.getRenderHeight() > engine.getRenderWidth()
        ? ArcRotateCamera.FOVMODE_HORIZONTAL_FIXED
        : ArcRotateCamera.FOVMODE_VERTICAL_FIXED;
}

/**
 * Should the routes go round the park lift? Only for real data (the lift
 * bridge), the machine, or the What If switch: the same reasons the machine
 * uses, so the ticket and the twin never disagree. The park simulator's lift
 * (daboLiftOut) is shown on the map tag, marked simulated, but moves no route.
 */
function liftIsOut() {
    const following = document.getElementById("follow-machine").checked;

    return whatIf || feedLiftOut || (following && machineLiftOut);
}

/**
 * The two routes to draw for a venue. If the step-free route needs the
 * park lift and the lift is out, the route round the lift is used.
 * When an event is on (live or the what-if), both routes go round the
 * closure zone; a venue inside the zone has no route ({ inside: true }).
 *
 * @param {Object} venue
 * @returns {{foot: Object, step: Object, event?: boolean, inside?: boolean}}
 */
function routesFor(venue) {
    const event = eventIsOn() && venue.routes.event;
    if (event?.inside) return { inside: true };
    if (event) return { foot: event.foot, step: event.step, event: true };

    const detour = venue.lift && liftIsOut() && venue.routes.nolift;

    return {
        foot: venue.routes.foot,
        step: detour ? venue.routes.nolift : venue.routes.step
    };
}

/**
 * Choose a venue: draw its routes, show the result and start the guide.
 *
 * @param {string} slug
 */
function chooseVenue(slug) {
    venueSlug = slug;
    update(true);
}

/**
 * Back to the overview: the machine's start screen.
 */
function showOverview() {
    const scene = engine.scenes[0];

    venueSlug = null;
    clearRoutes();
    clearGuide();
    highlightVenue(null);
    setLiftOut(liftIsOut() || daboLiftOut, whatIf ? null : daboLiftAt);   // a what-if has no report time
    showStart();

    focusPoint(scene, { x: 0, z: 0 }, 2800);
}

/**
 * Redraw everything for the chosen venue.
 *
 * @param {boolean} moveCamera Frame the machine and the venue
 */
function update(moveCamera = false) {
    const scene = engine.scenes[0];

    // The AR view shows what the twin shows: the ticket's venue, and the event what-if
    const arParams = new URLSearchParams();
    const ticketVenue = new URLSearchParams(location.search).get("v");
    if (data.venues[ticketVenue]) arParams.set("v", ticketVenue);
    if (document.getElementById("event-what-if")?.checked) arParams.set("event", "1");
    document.getElementById("ar-link").href = `./ar.html${arParams.size ? "?" + arParams : ""}`;

    setLiftOut(liftIsOut() || daboLiftOut, whatIf ? null : daboLiftAt);   // a what-if has no report time

    if (!venueSlug) return;

    const venue = data.venues[venueSlug];
    const routes = routesFor(venue);

    highlightVenue(venueSlug);

    if (routes.inside) {
        // The venue is inside the event closure: no route through it
        clearRoutes();
        clearGuide();
        showInsideClosure(venueSlug, venue.name);
        if (moveCamera) focusBetween(scene, toLocal(data.start.lat, data.start.lon), toLocal(venue.lat, venue.lon));
        return;
    }

    showRoutes(scene, routes, activeRoute);

    showResult({
        slug: venueSlug,
        footMetres: routes.foot.m,
        stepMetres: routes.step.m,
        usesLift: Boolean(venue.lift) && !routes.event,   // event-day routes keep clear of the lift
        liftOut: liftIsOut(),
        event: Boolean(routes.event),
        usualStepMetres: venue.routes.step.m,
        active: activeRoute
    });

    showDirections(routes[activeRoute], goToStep);
    setGuideRoute(routes[activeRoute]);

    if (moveCamera) {
        focusBetween(
            scene,
            toLocal(data.start.lat, data.start.lon),
            toLocal(venue.lat, venue.lon)
        );
    }
}

/**
 * Connect the buttons and switches of the panel.
 */
function initPanel(scene) {
    createVenueButtons(data.venues, (slug) => {
        // Choosing by hand stops the machine from changing the venue
        document.getElementById("follow-machine").checked = false;
        chooseVenue(slug);
    });

    document.getElementById("route-step").addEventListener("click", () => {
        activeRoute = "step";
        update();
    });

    document.getElementById("route-foot").addEventListener("click", () => {
        activeRoute = "foot";
        update();
    });

    document.getElementById("what-if").addEventListener("change", (event) => {
        whatIf = event.target.checked;
        update();
    });

    // Match day what-if: closures, car parks and buggy as on an event day (parkLiftManager.js)
    document.getElementById("event-what-if").addEventListener("change", (event) => {
        setEventWhatIf(event.target.checked);
        update();
    });

    // Minimise the side panel to the essentials: FARE, route buttons, directions, AR view
    // On a phone the panel is a sheet along the bottom and the button is its handle, at the top of the sheet
    const toggle = document.getElementById("panel-toggle");
    const panel = document.getElementById("info-panel");
    const phone = matchMedia("(max-width: 700px)");
    const showToggle = () => {
        const hidden = document.body.classList.contains("panel-hidden");
        if (phone.matches) panel.prepend(toggle); else panel.before(toggle);
        toggle.setAttribute("aria-expanded", String(!hidden));
        toggle.querySelector(".toggle-text").textContent = hidden ? "Show all" : (phone.matches ? "Show less" : "Minimise panel");
        toggle.querySelector(".toggle-arrow").textContent = phone.matches
            ? (hidden ? "\u25B2" : "\u25BC")
            : (hidden ? "\u25B6" : "\u25C0");
    };
    toggle.addEventListener("click", () => {
        document.body.classList.toggle("panel-hidden");
        showToggle();
        // On a phone the sheet changes height: frame the route again in the map left above it
        if (phone.matches) update(true);
    });
    phone.addEventListener("change", showToggle);
    showToggle();

    document.getElementById("follow-machine").addEventListener("change", () => {
        update();
    });

    document.getElementById("guide-next").addEventListener("click", nextStep);
    document.getElementById("guide-back").addEventListener("click", previousStep);

    document.getElementById("guide-speak").addEventListener("click", (event) => {
        const on = event.target.getAttribute("aria-pressed") !== "true";

        if (setSpeaking(on)) {
            event.target.setAttribute("aria-pressed", String(on));
        } else {
            setText("locate-text", "This browser cannot read aloud.");
        }
    });

    document.getElementById("guide-locate").addEventListener("click", (event) => {
        const button = event.currentTarget;   // the click may land on the icon inside it
        const on = button.getAttribute("aria-pressed") !== "true";

        button.setAttribute("aria-pressed", String(on));

        if (!on) {
            stopLocation();
            setText("locate-text", "");
            return;
        }

        setText("locate-text", "Finding you...");

        startLocation(scene, {
            onMove: (point, accuracy) => {
                const away = followPosition(point);

                if (away === null) return;

                setText(
                    "locate-text",
                    away > 150
                        ? `You are ${formatMetres(away)} from this route. Directions start at the ticket machine.`
                        : `You are on the route (within ${Math.round(accuracy)} m).`
                );
            },
            onError: (message) => {
                button.setAttribute("aria-pressed", "false");
                setText("locate-text", message);
            }
        });
    });
}

/**
 * Listen to the machine and the lift bridge.
 */
function initMQTT() {
    showStationLifts(null);   // last known TfL report from this browser, until a new one arrives

    const mqttController = createMQTTController({ autoConnect: false });

    mqttController.connect(
        MQTT_BROKER,
        undefined,
        undefined,
        {
            onDisconnect: () => {
                setPill("machine-status", "Ticket machine", "No connection", "grey");
                setBadge("data-status", "Station lifts (TfL): no connection", false);
            }
        }
    );

    mqttController.subscribeToTopic(
        MQTT_TOPIC,
        (topic, payload) => {
            // The part after the base topic says who is talking
            const name = topic.slice(MQTT_TOPIC.length + 1);

            if (name === "online") {
                onMachineOnline(payload);
            } else if (name === "machine") {
                onMachineView(payload);
            } else if (name === "lifts") {
                onLifts(payload);
            } else if (name === "ticket") {
                onTicket(payload);
            } else if (name === "park" && !DABO_BROKER) {
                onPark(name, payload);   // the park simulator's GitHub Action
            }
        }
    );

    if (DABO_BROKER) initLocal();
}

/**
 * Local testing: simulated park conditions from src/routing/router/broker.js, on their own connection
 * (park from src/sim/park_sim.js, parklifts from Dabo via src/routing/router/live.js).
 */
function initLocal() {
    const local = createMQTTController({ autoConnect: false });

    local.connect(DABO_BROKER, undefined, undefined, {
        onDisconnect: () => console.warn("[Twin] local broker: no connection")
    });

    local.subscribeToTopic(MQTT_TOPIC, (topic, payload) => {
        const name = topic.slice(MQTT_TOPIC.length + 1);

        if (name === "park" || name === "parklifts") onPark(name, payload);
    });
}

/**
 * Simulated park conditions: lights in the Live access list, posts on the map, and the
 * step-free detour when the lift that stands for the twin's park lift is out.
 */
function onPark(name, payload) {
    const message = parse(payload);

    if (!message?.lifts) return;

    if (name === "park") {
        showPark(engine.scenes[0], message);
        update();   // an event starting or ending changes the routes
    } else {
        showParkLifts(engine.scenes[0], message);
    }
    daboLiftOut = message.lifts.some(
        (lift) => lift.twinId === data?.lift.id && lift.status === "out_of_service"
    );
    daboLiftAt = message.lifts.find((lift) => lift.twinId === data?.lift.id)?.at ?? message.t ?? null;
    if (data) update();
}

function onMachineOnline(payload) {
    const online = payload === "1";

    setPill("machine-status", "Ticket machine", online ? "Online" : "Offline", online ? "green" : "red");
}

/**
 * The machine's view: {venue, result, gap, status, liftOut}
 */
function onMachineView(payload) {
    const view = parse(payload);

    if (!view) return;

    machineLiftOut = Boolean(view.liftOut);

    if (!document.getElementById("follow-machine").checked) return;

    if (data.venues[view.venue]) {
        chooseVenue(view.venue);
    } else {
        // An empty venue is the machine's "you are here" start screen
        showOverview();
    }
}

/**
 * The lift bridge: {t, src, out[], n, all, stn, note, msg}
 */
function onLifts(payload) {
    const lifts = parse(payload);

    if (!lifts) return;

    // The bridge still sends a message when its TfL fetch fails (src "error"),
    // so a recent message is only live data when the fetch worked
    const failed = lifts.src === "error";
    const fresh = !failed && Date.now() - lifts.t * 1000 < LIFT_STALE_MS;
    const out = (lifts.out ?? []).map((item) => item.id ?? item);

    feedLiftOut = fresh && out.includes(data.lift.id);

    // Warnings that do not change a distance: said in words, as on the machine
    let notice = "";

    if (fresh && lifts.stn === 1) {
        notice = "Notice: the lift at Pudding Mill Lane DLR station is out of service (TfL, live).";
    } else if (fresh && lifts.note) {
        notice = `Notice: ${lifts.note}`;
    }
    setText("notice-text", notice);

    // Only the stations around the park count, not faults across the whole TfL network
    const nearOut = stationsWithLiftOut(out);
    setBadge(
        "data-status",
        fresh
            ? `Station lifts (TfL, live): ${nearOut ? `${nearOut} station${nearOut === 1 ? "" : "s"} with a lift out` : "all working"}`
            : failed ? "Station lifts (TfL): not reachable" : "Station lifts (TfL): no recent report",
        fresh
    );
    showStationLifts(lifts);
    update();
}

/**
 * One message per printed ticket: {venue, result, gap, status, t}
 */
function onTicket(payload) {
    const ticket = parse(payload);
    const venue = data.venues[ticket?.venue];

    if (!venue) return;

    const time = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

    setText(
        "ticket-text",
        `Ticket printed at ${time}: ${venue.name}, ${ticket.result} +${ticket.gap} m`
    );
}

function parse(payload) {
    try {
        return JSON.parse(payload);
    } catch (error) {
        console.warn("[Twin] message was not JSON", payload);
        return null;
    }
}
