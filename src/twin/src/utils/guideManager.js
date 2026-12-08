import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

import { distanceBetween } from "./geoManager.js";
import { focusPoint } from "./focusManager.js";
import { routePoints, showCurrentStep } from "./routeManager.js";

let scene = null;
let walker = null;
let route = null;
let points = [];
let stepIndex = 0;
let speaking = false;
let onStepChange = null;

/**
 * Set up the turn-by-turn guide.
 *
 * @param {Scene} targetScene
 * @param {Function} onStep Called with (stepIndex, step, route) when the direction changes
 */
export function initGuide(targetScene, onStep) {
    scene = targetScene;
    onStepChange = onStep;

    // The dot that walks along the route
    walker = CreateSphere("walker", { diameter: 22 }, scene);
    walker.isPickable = false;
    walker.setEnabled(false);

    const material = new StandardMaterial("walkerMaterial", scene);
    material.diffuseColor = Color3.White();
    material.emissiveColor = new Color3(1, 0.85, 0.1);
    walker.material = material;
}

/**
 * Give the guide a new route and go to its first direction.
 *
 * @param {{m: number, shape: string, steps: Object[]}} newRoute
 * @param {boolean} [moveCamera] Fly the camera to the first direction
 */
export function setGuideRoute(newRoute, moveCamera = false) {
    route = newRoute;
    points = routePoints(newRoute);
    walker.setEnabled(true);

    goToStep(0, moveCamera);
}

/**
 * Hide the guide (no venue chosen).
 */
export function clearGuide() {
    route = null;
    points = [];
    walker?.setEnabled(false);
    window.speechSynthesis?.cancel();
}

/**
 * Show one direction: move the dot, highlight that part of the route,
 * and read it aloud if "Read aloud" is on.
 *
 * @param {number} index
 * @param {boolean} [moveCamera]
 */
export function goToStep(index, moveCamera = true) {
    if (!route) return;

    stepIndex = Math.max(0, Math.min(index, route.steps.length - 1));

    const step = route.steps[stepIndex];
    const next = route.steps[stepIndex + 1];
    const point = points[step.at];

    walker.position = new Vector3(point.x, 14, point.z);

    showCurrentStep(
        scene,
        points,
        step.at,
        next ? next.at : step.at
    );

    if (moveCamera) {
        focusPoint(scene, point, 420);
    }

    if (speaking) {
        say(step.say);
    }

    onStepChange?.(stepIndex, step, route);
}

export function nextStep() {
    goToStep(stepIndex + 1);
}

export function previousStep() {
    goToStep(stepIndex - 1);
}

/**
 * Turn reading aloud on or off. Turning it on reads the current direction.
 *
 * @param {boolean} on
 * @returns {boolean} false if this browser cannot speak
 */
export function setSpeaking(on) {
    if (!("speechSynthesis" in window)) {
        console.warn("[Guide] this browser has no speech synthesis");
        return false;
    }

    speaking = on;

    if (on && route) {
        say(route.steps[stepIndex].say);
    } else {
        window.speechSynthesis.cancel();
    }
    return true;
}

/**
 * Follow a real position: jump to the direction that covers the route
 * point nearest to it.
 *
 * @param {{x: number, z: number}} position Scene position of the visitor
 * @returns {number|null} Metres from the route, or null with no route
 */
export function followPosition(position) {
    if (!route) return null;

    let nearest = 0;
    let best = Infinity;

    points.forEach((point, i) => {
        const distance = distanceBetween(point, position);

        if (distance < best) {
            best = distance;
            nearest = i;
        }
    });

    // The last direction that starts at or before the nearest point
    let index = 0;

    route.steps.forEach((step, i) => {
        if (step.at <= nearest) {
            index = i;
        }
    });

    if (index !== stepIndex) {
        goToStep(index, false);
    }
    return best;
}

function say(text) {
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = "en-GB";

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(speech);
}
