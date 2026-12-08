import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

import { toLocal } from "./geoManager.js";

let watchId = null;
let dot = null;

/**
 * Show the visitor's own position on the map (asks the browser first).
 * The position stays in the browser; it is never sent anywhere.
 *
 * @param {Scene} scene
 * @param {Object} callbacks
 * @param {Function} [callbacks.onMove] Called with the scene position {x, z} and accuracy in metres
 * @param {Function} [callbacks.onError] Called with a message when the position is not available
 */
export function startLocation(scene, { onMove, onError } = {}) {
    if (!("geolocation" in navigator)) {
        onError?.("This browser cannot share a location.");
        return;
    }

    if (!dot) {
        dot = CreateSphere("locationDot", { diameter: 26 }, scene);
        dot.isPickable = false;

        const material = new StandardMaterial("locationMaterial", scene);
        material.diffuseColor = new Color3(0.1, 0.35, 0.9);
        material.emissiveColor = new Color3(0.1, 0.35, 0.9);
        material.disableLighting = true;
        dot.material = material;
    }

    watchId = navigator.geolocation.watchPosition(
        (position) => {
            const point = toLocal(
                position.coords.latitude,
                position.coords.longitude
            );

            dot.setEnabled(true);
            dot.position = new Vector3(point.x, 16, point.z);

            onMove?.(point, position.coords.accuracy);
        },
        (error) => {
            console.warn("[Location]", error.message);
            onError?.("Could not get your location.");
        },
        { enableHighAccuracy: true, maximumAge: 5000 }
    );
}

/**
 * Stop following the visitor's position and hide the dot.
 */
export function stopLocation() {
    if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
    }
    dot?.setEnabled(false);
}
