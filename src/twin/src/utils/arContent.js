import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";

import {
    createVenues,
    createMachinePin,
    createLift
} from "./mapManager.js";

// Space left round the routes, as a share of the area shown
const MARGIN = 0.15;

// The printed picture is 288 x 384 dots: 4 units tall for every 3 wide
const PICTURE_ASPECT = 384 / 288;

// Buildings and route lines are squashed to this share of their height, so
// the model lies on the paper like a printed map instead of standing up
const FLATTEN = 0.15;

let parkRoot = null;   // rotation and scale: the whole model
let fitNode = null;    // shifts the area being shown to the middle of the ticket
let card = null;       // plain white base under the routes
let shown = null;      // {minX, maxX, minZ, maxZ} in metres: the area on the card

/**
 * Build the small park model that sits on the ticket's picture.
 * The same managers as the twin build the venues and routes. There are no
 * map tiles: on a 5 cm picture they turn to blur, so the routes sit on a
 * plain white card instead. fitView() then zooms the model so the area
 * that matters fills the width of the picture.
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

    // Lay the map on the image like a poster, buildings rising towards the
    // viewer (rotation taken from the CASA0019 workshop 7 AR example, UCL CASA)
    parkRoot.rotationQuaternion = Quaternion.RotationYawPitchRoll(
        Math.PI,
        Math.PI / 2,
        0
    );

    fitNode = new TransformNode("fitNode", scene);
    fitNode.parent = parkRoot;
    fitNode.scaling.y = FLATTEN;

    new HemisphericLight("light", new Vector3(0.3, 1, 0.2), scene);

    card = CreateGround("card", { width: 1, height: 1 }, scene);
    const cardMaterial = new StandardMaterial("cardMaterial", scene);
    cardMaterial.emissiveColor = new Color3(0.97, 0.97, 0.95);
    cardMaterial.disableLighting = true;
    card.material = cardMaterial;
    card.position.y = -1;
    card.isPickable = false;

    createVenues(scene, data.venues);
    createMachinePin(scene, data.start);
    createLift(scene, data.lift);


    adoptMeshes(scene);

    return { anchor, parkRoot };
}

/**
 * Zoom and centre the model so these points fill the picture's width.
 * The picture is 1 unit wide on the anchor (the tracked image's scale).
 *
 * @param {{x: number, z: number}[]} points Scene positions in metres
 * @returns {number} Metres shown across the picture
 */
export function fitView(points) {
    const xs = points.map((p) => p.x);
    const zs = points.map((p) => p.z);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    // Width shown across the picture; the height is PICTURE_ASPECT times it
    const size = Math.max(maxX - minX, (maxZ - minZ) / PICTURE_ASPECT, 200) * (1 + MARGIN * 2);
    const height = size * PICTURE_ASPECT;

    fitNode.position.set(-(minX + maxX) / 2, 0, -(minZ + maxZ) / 2);
    parkRoot.scaling.setAll(1 / size);

    card.position.x = (minX + maxX) / 2;
    card.position.z = (minZ + maxZ) / 2;
    // The card covers the whole printed picture, so the model replaces it
    card.scaling.set(size, 1, height);

    shown = {
        minX: card.position.x - size / 2,
        maxX: card.position.x + size / 2,
        minZ: card.position.z - height / 2,
        maxZ: card.position.z + height / 2
    };

    return size;
}

/**
 * Put every mesh that has no parent yet under the model.
 * Call it again after the routes are redrawn.
 *
 * @param {Scene} scene
 */
export function adoptMeshes(scene) {
    scene.meshes.forEach((mesh) => {
        if (!mesh.parent) {
            mesh.parent = fitNode;
        }
    });
    tidyView(scene);
}

/**
 * Keep the picture readable: hide whatever lies off the card (other venues,
 * far markers) and the text labels.
 *
 * @param {Scene} scene
 */
function tidyView(scene) {
    if (!shown) return;

    scene.meshes.forEach((mesh) => {
        if (mesh === card || mesh.parent !== fitNode) return;

        // Centre of the mesh in model metres (routes and buildings keep
        // their shape in the vertices, labels in their position)
        const centre = mesh.getBoundingInfo().boundingBox.center.add(mesh.position);
        const inside = centre.x >= shown.minX && centre.x <= shown.maxX
            && centre.z >= shown.minZ && centre.z <= shown.maxZ;
        mesh.isVisible = inside;

        // Text labels are hidden: on a 5 cm picture they are too small to
        // read and, as camera-facing planes, drift away from the paper as
        // the phone tilts. The top bar names the venue and the result.
        if (mesh.name === "label") {
            mesh.isVisible = false;
        }
    });
}
