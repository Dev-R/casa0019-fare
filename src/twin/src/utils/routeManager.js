import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

import { toLocal, decodePolyline } from "./geoManager.js";
import { createLabel, setLabelText } from "./labelManager.js";

// Valhalla maneuver types worth a label on the map
const MANEUVER_STAIRS = 40;
const MANEUVER_ESCALATOR = 41;

// The machine's teal and orange: teal for step-free, orange for the shortest walk
const COLOR_STEP = new Color3(0.11, 0.36, 0.71);   // accessibility blue (style.css --blue)
const COLOR_FOOT = new Color3(0.91, 0.41, 0.16);   // the device's orange rail (--rail)
const COLOR_CURRENT = new Color3(1, 0.85, 0.1);

// The step-free line is wider and lower; the shortest line is thinner and on top
const STYLE = {
    step: { color: COLOR_STEP, radius: 5, height: 3 },
    foot: { color: COLOR_FOOT, radius: 2.5, height: 8 }
};

let routeMeshes = [];
let currentMesh = null;
let routeScale = 1;   // the AR view makes the lines thicker when zoomed out

/**
 * Multiply the width and height of the routes drawn from now on.
 * The twin keeps 1; the AR view raises it so a line stays visible on a
 * 5 cm picture.
 *
 * @param {number} scale
 */
export function setRouteScale(scale) {
    routeScale = scale;
}

/**
 * Turn a route from routes.json into scene points.
 *
 * @param {{shape: string}} route
 * @returns {{x: number, z: number}[]}
 */
export function routePoints(route) {
    return decodePolyline(route.shape).map(([lat, lon]) => toLocal(lat, lon));
}

/**
 * Draw the shortest and the step-free route to a venue.
 * Replaces the routes that were drawn before.
 *
 * @param {Scene} scene
 * @param {{foot: Object, step: Object}} routes The two routes to draw
 * @param {string} active "step" or "foot": the route being guided
 */
export function showRoutes(scene, routes, active) {
    clearRoutes();

    ["step", "foot"].forEach((kind) => {
        const style = STYLE[kind];
        const points = routePoints(routes[kind]);

        const tube = CreateTube(
            `route-${kind}`,
            {
                path: points.map((p) => new Vector3(p.x, style.height * routeScale, p.z)),
                radius: style.radius * routeScale,
                tessellation: 8
            },
            scene
        );
        tube.isPickable = false;

        const material = new StandardMaterial(`routeMaterial-${kind}`, scene);
        material.diffuseColor = style.color;
        material.emissiveColor = style.color;
        material.disableLighting = true;
        material.alpha = kind === active ? 1 : 0.5;
        tube.material = material;

        routeMeshes.push(tube);

        // Name stairs and escalators on the route, so colour is not the only clue
        // (the park lift has its own marker). Both routes are drawn and often share a path,
        // so say which route the obstacle is on: the step-free route never has stairs.
        routes[kind].steps.forEach((step) => {
            const word = obstacleWord(step.type);

            if (!word) return;

            const point = points[step.at];
            // On the shortest route: orange like that route, and say the step-free route avoids it
            const text = kind === "foot" ? `${word}: shortest route only` : word;
            const label = createLabel(scene, text, 50);
            if (kind === "foot") setLabelText(label, text, "rgba(168, 64, 15, 0.95)");
            label.position = new Vector3(point.x, 30, point.z);

            routeMeshes.push(label);
        });
    });
}

/**
 * Remove every route mesh from the scene.
 */
export function clearRoutes() {
    routeMeshes.forEach((mesh) => {
        mesh.material?.diffuseTexture?.dispose();
        mesh.material?.dispose();
        mesh.dispose();
    });
    routeMeshes = [];

    clearCurrentStep();
}

/**
 * Highlight the part of the route the current direction covers.
 *
 * @param {Scene} scene
 * @param {{x: number, z: number}[]} points Route points
 * @param {number} from Index of the first point of the step
 * @param {number} to Index of the last point of the step
 */
export function showCurrentStep(scene, points, from, to) {
    clearCurrentStep();

    // The last direction ("you have arrived") has no length
    if (to <= from) return;

    currentMesh = CreateTube(
        "route-current",
        {
            path: points
                .slice(from, to + 1)
                .map((p) => new Vector3(p.x, 12, p.z)),
            radius: 6,
            tessellation: 8
        },
        scene
    );
    currentMesh.isPickable = false;

    const material = new StandardMaterial("currentMaterial", scene);
    material.diffuseColor = COLOR_CURRENT;
    material.emissiveColor = COLOR_CURRENT;
    material.disableLighting = true;
    currentMesh.material = material;
}

function clearCurrentStep() {
    currentMesh?.material?.dispose();
    currentMesh?.dispose();
    currentMesh = null;
}

function obstacleWord(type) {
    if (type === MANEUVER_STAIRS) return "Stairs";
    if (type === MANEUVER_ESCALATOR) return "Escalator";
    return null;
}
