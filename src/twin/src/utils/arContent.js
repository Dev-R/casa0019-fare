import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";

import {
    createGround,
    createVenues,
    createMachinePin,
    createLift
} from "./mapManager.js";
import { setLabelScale } from "./labelManager.js";

// The park is built in metres, like the twin. On the target it is shown
// as a small model: 1 km of park = 20 cm.
const MODEL_SCALE = 0.0002;

let parkRoot = null;

/**
 * Build the small park model that sits on the image target.
 * The same managers as the twin build it, then every mesh is moved
 * under one root node, so the whole park follows the target.
 *
 * @param {Scene} scene
 * @param {Object} data routes.json
 * @returns {{anchor: TransformNode, parkRoot: TransformNode}}
 */
export function createARContent(scene, data) {
    // Follows the tracked image (position and rotation set on every frame)
    const anchor = new TransformNode("anchor", scene);
    anchor.setEnabled(false);

    parkRoot = new TransformNode("parkRoot", scene);
    parkRoot.parent = anchor;
    parkRoot.scaling.setAll(MODEL_SCALE);

    // Lay the map on the image like a poster, buildings rising towards the
    // viewer (rotation taken from the CASA0019 workshop 7 AR example, UCL CASA;
    // not yet checked on a phone)
    parkRoot.rotationQuaternion = Quaternion.RotationYawPitchRoll(
        Math.PI,
        Math.PI / 2,
        0
    );

    new HemisphericLight("light", new Vector3(0.3, 1, 0.2), scene);

    createGround(scene);
    createVenues(scene, data.venues);
    createMachinePin(scene, data.start);
    createLift(scene, data.lift);

    // The phone has no zoom, so labels keep one size
    setLabelScale(2.2);

    adoptMeshes(scene);

    return { anchor, parkRoot };
}

/**
 * Put every mesh that has no parent yet under the park root.
 * Call it again after the routes are redrawn.
 *
 * @param {Scene} scene
 */
export function adoptMeshes(scene) {
    scene.meshes.forEach((mesh) => {
        if (!mesh.parent) {
            mesh.parent = parkRoot;
        }
    });
}
