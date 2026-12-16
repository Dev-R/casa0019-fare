// Adapted from the CASA0019 module materials (UCL CASA), workshop 7: Babylon.js image tracking with 8th Wall (src/utils/imageTargetPipeline.js).
import { Quaternion } from "@babylonjs/core/Maths/math.vector";

import { createARScene } from "./arScene.js";
import { createARContent, adoptMeshes, fitView, setEndpoints, setRace, setStairs, showVenueOutline, getScaleMetres, setAdjust } from "./arContent.js";
import { toLocal } from "./geoManager.js";
import { setARMapOn, isARMapOn } from "./arMapManager.js";
import { highlightVenue, setLiftOut } from "./mapManager.js";
import { showRoutes, clearRoutes, routePoints, setRouteScale } from "./routeManager.js";
import { createMQTTController } from "./mqttController.js";
import { showClosures, setClosureHoles } from "./closureManager.js";

const TARGET_NAME = "fare-fair-ticket";
const MQTT_BROKER = "mqtt.cetools.org";
const MQTT_TOPIC = "student/CASA0019/fare-fair";
const LIFT_STALE_MS = 3 * 60 * 60 * 1000;  // as in index.js
// ?event=1 shows a West Ham match day, as the twin's "What if there's an event on?" switch does
// Widens the model so its card covers the printed picture (tuned on a ticket)
const PICTURE_FIT = 1.0;

const EVENT_DEMO = new URLSearchParams(location.search).get("event") === "1";
const DEMO_EVENTS = { zone: "closed", roads: "closed_to_vehicles", name: "West Ham match day (what if)" };

// Walking pace for times, the same as the machine's gauge (fare_machine/gauge.ino)
const WALK_M_PER_MIN = 60;
// Route step types from Valhalla: 40 stairs, 41 escalator
const STAIRS_TYPES = [40, 41];

/**
 * Minutes to walk a distance, rounded up as on the machine.
 *
 * @param {number} metres
 * @returns {number}
 */
function walkMinutes(metres) {
    return metres <= 0 ? 0 : Math.ceil(metres / WALK_M_PER_MIN);
}

// What the read-aloud button says: kept up to date by setResult()
let spoken = "";

/**
 * Read the result aloud with the phone's own voice (Web Speech API),
 * for visitors who cannot easily read the screen over the camera view.
 */
function speakResult() {
    if (!spoken) return;
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = "en-GB";
    speechSynthesis.speak(utterance);
}

/**
 * Show the result in the top bar, and a note under it when needed.
 *
 * @param {Object} result
 * @param {string} result.venue Venue name, or the start text
 * @param {string} [result.word] FARE, FAIR or CLOSED
 * @param {string} [result.gap] e.g. "+179 m"
 * @param {string} [result.note] One line under the bar
 * @param {boolean} [result.event] The note is about an event
 * @param {Object} [result.times] Walking minutes for the map key
 * @param {number} result.times.foot Shortest route
 * @param {number} result.times.step Step-free route
 * @param {string} [result.say] Extra sentences for the read-aloud button
 */
function setResult({ venue, word, gap = "", note = "", event = false, times = null, say = "" }) {
    document.getElementById("ar-venue").textContent = venue;
    const badge = document.getElementById("ar-word");
    badge.hidden = !word;
    badge.textContent = word ?? "";
    badge.className = (word ?? "").toLowerCase();
    document.getElementById("ar-gap").textContent = gap;
    const line = document.getElementById("ar-note");
    line.hidden = !note;
    line.textContent = note;
    line.classList.toggle("event", event);

    // The race's finishing times, next to each line in the map key
    document.getElementById("time-foot").textContent = times ? ` ${times.foot} min` : "";
    document.getElementById("time-step").textContent = times ? ` ${times.step} min` : "";
    document.getElementById("scale-text").textContent = `${getScaleMetres()} m`;

    spoken = [venue, word && `${word}.`, say, note].filter(Boolean).join(" ");
}

/**
 * Create the 8th Wall camera pipeline module for the FARE / FAIR AR view.
 * When the phone sees the picture on the ticket, a small model of the park
 * appears on it with the ticket's route (or, without ?v=, the machine's).
 *
 * @param {Object} config
 * @param {Object[]} config.imageTargets Targets from imageTargets.js
 */
export function createImageTargetPipeline({
    imageTargets
}) {
    // Keep a reference to the running Babylon.js application
    let application = null;
    // Prevent the scene from being created more than once
    let started = false;

    let data = null;            // routes.json
    let venueSlug = null;       // venue shown, null = start screen
    // Opened from a ticket (?v=stadium): keep that venue, do not follow the machine
    const ticketSlug = new URLSearchParams(location.search).get("v");
    let machineLiftOut = false;
    let feedLiftOut = false;
    let parkEvents = null;      // events from the park simulator (<ROOT>/park)
    let userScale = 1;          // changed with the + and - buttons

    async function startScene() {
        const canvas = document.getElementById("renderCanvas");

        if (!canvas) {
            throw new Error(
                'Canvas with ID "renderCanvas" was not found.'
            );
        }

        application = await createARScene({
            canvas,
            imageTargets
        });

        const { scene } = application;

        const response = await fetch(`${import.meta.env.BASE_URL}data/routes.json`);
        data = await response.json();

        const { anchor } = createARContent(scene, data);
        const fromTicket = Boolean(data.venues[ticketSlug]);

        // The stadium sits inside the event zone: keep the hatching off its footprint, as in the twin
        setClosureHoles([data.venues.stadium?.footprint].filter(Boolean));

        if (fromTicket) venueSlug = ticketSlug;

        /**
         * Redraw the routes for the venue the machine shows.
         */
        function update() {
            const liftOut = feedLiftOut || (!fromTicket && machineLiftOut);
            const venue = data.venues[venueSlug];
            const events = EVENT_DEMO ? DEMO_EVENTS : (parkEvents ?? {});
            const eventOn = events.zone === "closed";

            setLiftOut(liftOut);
            highlightVenue(venueSlug);
            // The street map already shows the buildings: outlines only on plain paper
            showVenueOutline(isARMapOn() ? false : (venue ? venueSlug : null));
            // The same hatched zone and dashed roads as the twin, on the model
            showClosures(scene, { events }).then(() => adoptMeshes(scene));

            const start = toLocal(data.start.lat, data.start.lon);
            const eventNote = eventOn
                ? `${events.name ?? "Event on"}: the hatched area is closed without a ticket`
                : "";

            if (!venue) {
                clearRoutes();
                setRace(null);
                setStairs(scene, []);
                // Overview: the entrance and every venue
                setEndpoints(start, null);
                fitView([start, ...Object.values(data.venues).map((v) => toLocal(v.lat, v.lon))]);
                adoptMeshes(scene);
                setResult({ venue: "You are here: Pudding Mill Lane", note: eventNote || "Turn the dial on the machine to choose a venue", event: eventOn });
                return;
            }

            const event = eventOn && venue.routes.event;

            if (event?.inside) {
                // Inside the closure zone: no route, as in the twin
                clearRoutes();
                setRace(null);
                setStairs(scene, []);
                setEndpoints(start, toLocal(venue.lat, venue.lon));
                fitView([start, toLocal(venue.lat, venue.lon)]);
                adoptMeshes(scene);
                setResult({ venue: venue.name, word: "CLOSED", note: "Inside the event zone: ticket holders only, by the stewards' route", event: true });
                return;
            }

            const detour = !event && venue.lift && liftOut && venue.routes.nolift;
            const routes = event
                ? { foot: event.foot, step: event.step }
                : { foot: venue.routes.foot, step: detour ? venue.routes.nolift : venue.routes.step };
            const gap = routes.step.m - routes.foot.m;

            // Zoom to this walk: both routes, start to door. Lines drawn in
            // metres would be hairlines on the picture, so thicken them to
            // about 1.5% of its width.
            const stepPoints = routePoints(routes.step);
            setEndpoints(start, stepPoints[stepPoints.length - 1]);
            const size = fitView([...routePoints(routes.foot), ...stepPoints]);
            setRouteScale(Math.max(1, size / 330));
            showRoutes(scene, routes, "step");
            adoptMeshes(scene);

            // Race the two routes on the ticket: same pace, so the blue
            // runner arrives later by the extra step-free distance
            const footPoints = routePoints(routes.foot);
            setRace(footPoints, stepPoints);

            // Stairs on the shortest route: the reason the step-free route is longer
            const stairsAt = routes.foot.steps
                .filter((step) => STAIRS_TYPES.includes(step.type))
                .map((step) => footPoints[step.at])
                .filter(Boolean);
            setStairs(scene, stairsAt);

            // Step-free time is the shortest time plus the extra minutes, so the
            // key always agrees with the "+N min" in the bar (rounding each walk
            // on its own could show 12 and 12 min for a +1 min gap)
            const footMinutes = walkMinutes(routes.foot.m);
            const times = { foot: footMinutes, step: footMinutes + walkMinutes(gap) };
            const stairsWords = stairsAt.length === 1 ? "one set of stairs" : `${stairsAt.length} sets of stairs`;
            const say = [
                gap > 0
                    ? `The step-free route is ${gap} metres longer, about ${walkMinutes(gap)} more minutes.`
                    : "Both routes are the same length.",
                `Shortest route: ${times.foot} minutes${stairsAt.length ? `, with ${stairsWords}` : ""}.`,
                `Step-free route: ${times.step} minutes.`
            ].join(" ");

            setResult({
                venue: venue.name,
                word: gap > 0 ? "FARE" : "FAIR",
                gap: gap > 0 ? `+${gap} m · +${walkMinutes(gap)} min` : `+${gap} m`,
                times,
                say,
                note: event ? `${eventNote}. Both routes go round it` : detour ? "Park lift out: step-free route goes the long way" : "",
                event: Boolean(event)
            });
        }

        update();

        // Listen to the machine and the lift bridge, without a login
        const mqttController = createMQTTController({ autoConnect: false });

        mqttController.connect(MQTT_BROKER);

        mqttController.subscribeToTopic(
            MQTT_TOPIC,
            (topic, payload) => {
                const name = topic.slice(MQTT_TOPIC.length + 1);

                if (name !== "machine" && name !== "lifts" && name !== "park") return;

                let message;

                try {
                    message = JSON.parse(payload);
                } catch (error) {
                    return;
                }

                if (name === "park") {
                    // The park simulator: only its event closures matter here
                    parkEvents = message.events ?? null;
                } else if (name === "machine") {
                    if (fromTicket) return;
                    venueSlug = data.venues[message.venue] ? message.venue : null;
                    machineLiftOut = Boolean(message.liftOut);
                } else {
                    // A message with src "error" means the TfL fetch failed
                    const fresh = message.src !== "error"
                        && Date.now() - message.t * 1000 < LIFT_STALE_MS;

                    feedLiftOut = fresh && (message.out ?? []).includes(data.lift.id);
                }
                update();
            }
        );

        // Size buttons: the model can be made bigger or smaller on the target
        document.getElementById("ar-bigger").addEventListener("click", () => {
            userScale = Math.min(userScale * 1.25, 6);
        });

        document.getElementById("ar-smaller").addEventListener("click", () => {
            userScale = Math.max(userScale / 1.25, 0.2);
        });

        // Touch gestures on the camera view, for when tracking leaves the map a
        // little off the paper: drag sideways to turn it, up and down to
        // tilt it, pinch to resize, double-tap to put everything back
        let turn = 0;
        let tilt = 0;
        const pointers = new Map();    // pointerId -> {x, y}
        let pinchStart = null;         // {distance, scale} when two fingers land
        let lastTap = 0;

        const fingerGap = () => {
            const [a, b] = [...pointers.values()];
            return Math.hypot(a.x - b.x, a.y - b.y);
        };

        canvas.addEventListener("pointerdown", (event) => {
            pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

            if (pointers.size === 2) {
                pinchStart = { distance: fingerGap(), scale: userScale };
            }

            if (pointers.size === 1) {
                const now = performance.now();
                if (now - lastTap < 300) {
                    turn = 0;
                    tilt = 0;
                    userScale = 1;
                    setAdjust(turn, tilt);
                }
                lastTap = now;
            }
        });

        canvas.addEventListener("pointermove", (event) => {
            const previous = pointers.get(event.pointerId);
            if (!previous) return;

            const dx = event.clientX - previous.x;
            const dy = event.clientY - previous.y;
            pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

            if (pointers.size === 1) {
                // About a quarter turn across the screen; tilt up to 35 degrees
                turn += dx * 0.005;
                tilt = Math.max(-0.6, Math.min(0.6, tilt + dy * 0.004));
                setAdjust(turn, tilt);
            } else if (pointers.size === 2 && pinchStart) {
                userScale = Math.max(0.2, Math.min(6, pinchStart.scale * fingerGap() / pinchStart.distance));
            }
        });

        const release = (event) => {
            pointers.delete(event.pointerId);
            if (pointers.size < 2) pinchStart = null;
        };
        canvas.addEventListener("pointerup", release);
        canvas.addEventListener("pointercancel", release);

        // Map button: street map on the card, or plain paper
        const mapButton = document.getElementById("ar-map");
        const showMapState = () => {
            mapButton.setAttribute("aria-pressed", String(isARMapOn()));
            document.getElementById("ar-credit").hidden = !isARMapOn();
        };
        showMapState();
        mapButton.addEventListener("click", () => {
            setARMapOn(!isARMapOn());
            showMapState();
            update();
        });

        // Read-aloud button, only where the browser has a voice
        const speakButton = document.getElementById("ar-speak");
        speakButton.hidden = !("speechSynthesis" in window);
        speakButton.addEventListener("click", speakResult);

        // Runs each time the image target is found
        scene.onXrImageFoundObservable.add((event) => {
            console.log("[AR] image target found:", event.name);

            if (event.name === TARGET_NAME) {
                document.getElementById("onboarding-panel").classList.add("hidden");
                anchor.setEnabled(true);
            }
        });

        // Run continuously while the image target is tracked
        scene.onXrImageUpdatedObservable.add((event) => {
            if (event.name !== TARGET_NAME) {
                return;
            }

            // Move the park to the tracked image
            anchor.position.set(
                event.position.x,
                event.position.y,
                event.position.z
            );

            anchor.rotationQuaternion ??= new Quaternion();

            anchor.rotationQuaternion.set(
                event.rotation.x,
                event.rotation.y,
                event.rotation.z,
                event.rotation.w
            );

            // The model is 1 unit wide; make it the picture's width
            // (8th Wall: width in the scene = scaledWidth x scale). The tracker
            // reports the picture a little small, so PICTURE_FIT, set by eye
            // as the CASA0019 workshop 7 example sets its model scale, widens
            // the model until the card covers the printed frame.
            const width = (event.scale ?? 1) * (event.scaledWidth ?? 1) * PICTURE_FIT;

            anchor.scaling.setAll(width * userScale);
        });

        // Run when the image target is no longer visible
        scene.onXrImageLostObservable.add((event) => {
            console.log("[AR] image target lost:", event.name);

            if (event.name === TARGET_NAME) {
                document.getElementById("onboarding-panel").classList.remove("hidden");
                anchor.setEnabled(false);
            }
        });
    }

    // Called by 8th Wall when the camera pipeline starts
    async function onStart() {
        if (started) {
            return;
        }

        started = true;

        try {
            await startScene();

            // The AR view is ready and running
            document.getElementById("onboarding-panel").classList.remove("hidden");
            document.getElementById("top-bar").classList.remove("hidden");
            document.getElementById("ar-controls").classList.remove("hidden");
            document.getElementById("ar-legend").classList.remove("hidden");
        } catch (error) {
            console.error(
                "[AR] failed to create the scene:",
                error
            );

            // Display the default 8th Wall error screen
            XRExtras?.RuntimeError
                ?.showRuntimeError?.();
        }
    }

    // Return the custom 8th Wall camera pipeline module
    return {
        name: "fare-fair-image-target",
        onStart
    };
}
