// Adapted from the CASA0019 module materials (UCL CASA), workshop 7: Babylon.js image tracking with 8th Wall (src/utils/imageTargetPipeline.js).
import { Quaternion } from "@babylonjs/core/Maths/math.vector";

import { createARScene } from "./arScene.js";
import { createARContent, adoptMeshes, fitView } from "./arContent.js";
import { toLocal } from "./geoManager.js";
import { highlightVenue, setLiftOut } from "./mapManager.js";
import { showRoutes, clearRoutes, routePoints } from "./routeManager.js";
import { createMQTTController } from "./mqttController.js";

const TARGET_NAME = "fare-fair-ticket";
const MQTT_BROKER = "mqtt.cetools.org";
const MQTT_TOPIC = "student/CASA0019/fare-fair";
const LIFT_STALE_MS = 3 * 60 * 60 * 1000;  // as in index.js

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

        if (fromTicket) venueSlug = ticketSlug;

        /**
         * Redraw the routes for the venue the machine shows.
         */
        function update() {
            const liftOut = feedLiftOut || (!fromTicket && machineLiftOut);
            const venue = data.venues[venueSlug];

            setLiftOut(liftOut);
            highlightVenue(venueSlug);

            const start = toLocal(data.start.lat, data.start.lon);

            if (!venue) {
                clearRoutes();
                // Overview: the entrance and every venue
                fitView([start, ...Object.values(data.venues).map((v) => toLocal(v.lat, v.lon))]);
                document.getElementById("ar-result").textContent =
                    "You are here: Pudding Mill Lane. Turn the dial on the machine.";
                return;
            }

            const detour = venue.lift && liftOut && venue.routes.nolift;
            const routes = {
                foot: venue.routes.foot,
                step: detour ? venue.routes.nolift : venue.routes.step
            };
            const gap = routes.step.m - routes.foot.m;

            showRoutes(scene, routes, "step");
            adoptMeshes(scene);

            // Zoom to this walk: both routes, start to door
            fitView([...routePoints(routes.foot), ...routePoints(routes.step)]);

            document.getElementById("ar-result").textContent =
                `${venue.name}: ${gap > 0 ? "FARE" : "FAIR"} +${gap} m` +
                (detour ? " (park lift out)" : "");
        }

        update();

        // Listen to the machine and the lift bridge, without a login
        const mqttController = createMQTTController({ autoConnect: false });

        mqttController.connect(MQTT_BROKER);

        mqttController.subscribeToTopic(
            MQTT_TOPIC,
            (topic, payload) => {
                const name = topic.slice(MQTT_TOPIC.length + 1);

                if (name !== "machine" && name !== "lifts") return;

                let message;

                try {
                    message = JSON.parse(payload);
                } catch (error) {
                    return;
                }

                if (name === "machine") {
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
            // (8th Wall: width in the scene = scaledWidth x scale)
            const width = (event.scale ?? 1) * (event.scaledWidth ?? 1);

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
