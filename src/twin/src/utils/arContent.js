import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { ExtrudePolygon } from "@babylonjs/core/Meshes/Builders/polygonBuilder";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import earcut from "earcut";

import { toLocal } from "./geoManager.js";
import { createARMap, drawARMap } from "./arMapManager.js";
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
let adjustNode = null; // turn and tilt set by the visitor's finger
let fitNode = null;    // shifts the area being shown to the middle of the ticket
let card = null;       // plain white base under the routes
let startDot = null;   // where the visitor stands
let endDot = null;     // the venue
let race = null;       // { runners: [{dot, path, total}], longest, startTime }
let raceSize = 1;      // metres shown across the picture, for the runner size
let frame = null;      // thin dark border round the card
let outlines = {};     // flat outline of each venue, by slug
let scaleBar = null;   // scale bar in one corner of the card
let northArrow = null; // arrow pointing north in the opposite corner
let stairs = [];       // diamond markers on the shortest route
let shown = null;
let scaleMetres = 100; // length of the scale bar      // {minX, maxX, minZ, maxZ} in metres: the area on the card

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

    // Between the model and the map: the visitor's own correction, turning
    // round the middle of the card, for when tracking leaves it a little off
    adjustNode = new TransformNode("adjustNode", scene);
    adjustNode.parent = parkRoot;

    fitNode = new TransformNode("fitNode", scene);
    fitNode.parent = adjustNode;
    fitNode.scaling.y = FLATTEN;

    new HemisphericLight("light", new Vector3(0.3, 1, 0.2), scene);

    card = CreateGround("card", { width: 1, height: 1 }, scene);
    const cardMaterial = new StandardMaterial("cardMaterial", scene);
    // Warm paper, like a printed map, so it stands out from a white table
    cardMaterial.emissiveColor = new Color3(0.98, 0.95, 0.88);
    cardMaterial.disableLighting = true;
    card.material = cardMaterial;
    card.position.y = -1;
    card.isPickable = false;
    // A sharp street map for just the area shown (off with ?map=0 or the Map button)
    createARMap(scene, cardMaterial);

    // A dark frame just under the card shows round its edge as a border
    frame = CreateGround("ar-frame", { width: 1, height: 1 }, scene);
    frame.material = flatMaterial(scene, "ar-frameMaterial", new Color3(0.12, 0.13, 0.14));
    frame.material.zOffset = 4;
    frame.position.y = -1.5;
    frame.isPickable = false;
    frame.parent = fitNode;

    // Venue buildings drawn flat in pale grey: all of them on the overview,
    // only the chosen one (where the route ends) on a venue
    Object.entries(data.venues).forEach(([slug, venue]) => {
        const shape = venue.footprint
            .slice(0, -1)
            .map(([lat, lon]) => {
                const point = toLocal(lat, lon);
                return new Vector3(point.x, 0, point.z);
            });
        const outline = ExtrudePolygon(`ar-venue-${slug}`, { shape, depth: 0.2 }, scene, earcut);
        outline.material = flatMaterial(scene, `ar-venueMaterial-${slug}`, new Color3(0.78, 0.77, 0.74));
        outline.material.zOffset = -2;
        outline.position.y = -0.4;
        outline.isPickable = false;
        outline.parent = fitNode;
        outlines[slug] = outline;
    });

    // Scale bar: a dark bar whose length fitView() sets to a round number of metres
    scaleBar = CreateBox("ar-scale", { size: 1 }, scene);
    scaleBar.material = flatMaterial(scene, "ar-scaleMaterial", new Color3(0.12, 0.13, 0.14));
    scaleBar.isPickable = false;
    scaleBar.parent = fitNode;

    // North arrow: an arrowhead drawn in map space, so it points north
    // however the model is turned on the ticket
    const arrowShape = [
        new Vector3(0, 0, 0.5),
        new Vector3(0.32, 0, -0.5),
        new Vector3(0, 0, -0.22),
        new Vector3(-0.32, 0, -0.5)
    ];
    northArrow = ExtrudePolygon("ar-north", { shape: arrowShape, depth: 0.2 }, scene, earcut);
    northArrow.material = flatMaterial(scene, "ar-northMaterial", new Color3(0.12, 0.13, 0.14));
    northArrow.isPickable = false;
    northArrow.parent = fitNode;

    // The AR view is a simple map: the two routes, a dark dot where the
    // visitor stands and a green dot at the venue. Buildings, lifts and
    // labels are still built (the twin's managers expect them) but hidden.
    startDot = makeDot(scene, "ar-start", new Color3(0.12, 0.13, 0.14));

    // The race: one runner per route, leaving together at the same pace
    const footRunner = makeDot(scene, "ar-run-foot", new Color3(0.91, 0.41, 0.16));
    const stepRunner = makeDot(scene, "ar-run-step", new Color3(0.11, 0.36, 0.71));
    footRunner.setEnabled(false);
    stepRunner.setEnabled(false);
    race = { runners: [{ dot: footRunner }, { dot: stepRunner }], longest: 0, startTime: 0 };
    scene.onBeforeRenderObservable.add(moveRunners);
    // Green, so the venue is not mistaken for the orange shortest route
    endDot = makeDot(scene, "ar-end", new Color3(0.1, 0.55, 0.31));

    createVenues(scene, data.venues);
    createMachinePin(scene, data.start);
    createLift(scene, data.lift);


    adoptMeshes(scene);

    return { anchor, parkRoot };
}

// Unlit colour that looks the same from any angle, for flat map marks
function flatMaterial(scene, name, colour) {
    const material = new StandardMaterial(name, scene);
    material.emissiveColor = colour;
    material.disableLighting = true;
    material.backFaceCulling = false;
    return material;
}

/**
 * Turn the map flat on the card, and tilt it towards or away from the viewer.
 *
 * @param {number} turn Radians round the card's middle
 * @param {number} tilt Radians about the card's left-right line
 */
export function setAdjust(turn, tilt) {
    adjustNode.rotation.set(tilt, turn, 0);
}

/**
 * Show the flat outline of one venue, of every venue with null, or of none with false.
 *
 * @param {string|null|false} slug
 */
export function showVenueOutline(slug) {
    Object.entries(outlines).forEach(([key, outline]) => {
        outline.setEnabled(slug !== false && (!slug || key === slug));
    });
}

function makeDot(scene, name, colour, tessellation = 24) {
    const dot = CreateCylinder(name, { diameter: 1, height: 1, tessellation }, scene);
    const material = new StandardMaterial(`${name}Material`, scene);
    material.emissiveColor = colour;
    material.disableLighting = true;
    dot.material = material;
    dot.isPickable = false;
    dot.parent = fitNode;
    return dot;
}

// Seconds for the longer route; the shorter runner arrives early by the gap
const RACE_SECONDS = 8;
// Pause at the finish before the race starts again
const RACE_PAUSE = 2.5;

/**
 * Start the race along both routes, or stop it with null.
 * Both runners move at the same speed, so the step-free runner arrives
 * later by exactly the extra distance: the FARE gap, played out on the ticket.
 *
 * @param {{x: number, z: number}[]|null} footPoints Shortest route
 * @param {{x: number, z: number}[]} [stepPoints] Step-free route
 */
export function setRace(footPoints, stepPoints) {
    if (!footPoints) {
        race.runners.forEach((runner) => runner.dot.setEnabled(false));
        race.longest = 0;
        return;
    }

    [footPoints, stepPoints].forEach((points, i) => {
        const runner = race.runners[i];
        // Distance from the start to each point, for walking along the line
        runner.path = points;
        runner.along = [0];
        for (let k = 1; k < points.length; k++) {
            const dx = points[k].x - points[k - 1].x;
            const dz = points[k].z - points[k - 1].z;
            runner.along.push(runner.along[k - 1] + Math.hypot(dx, dz));
        }
        runner.total = runner.along[runner.along.length - 1];
        runner.dot.setEnabled(true);
    });

    race.longest = Math.max(...race.runners.map((runner) => runner.total));
    race.startTime = performance.now();
}

// Called every frame: place each runner at the distance walked so far
function moveRunners() {
    if (!race.longest) return;

    const seconds = (performance.now() - race.startTime) / 1000;
    const lap = RACE_SECONDS + RACE_PAUSE;
    const walked = Math.min(seconds % lap, RACE_SECONDS) / RACE_SECONDS * race.longest;
    const size = raceSize * 0.045;

    race.runners.forEach((runner) => {
        const d = Math.min(walked, runner.total);
        let k = 1;
        while (k < runner.along.length - 1 && runner.along[k] < d) k++;
        const segment = runner.along[k] - runner.along[k - 1] || 1;
        const t = (d - runner.along[k - 1]) / segment;
        const a = runner.path[k - 1];
        const b = runner.path[k];

        // Above the route lines so they are never hidden by them
        runner.dot.position.set(a.x + (b.x - a.x) * t, raceSize * 0.05, a.z + (b.z - a.z) * t);
        runner.dot.scaling.set(size, 4, size);
    });
}

// Dark red, so the stairs read apart from the orange route under them
const STAIRS_COLOUR = new Color3(0.55, 0.08, 0.08);

/**
 * Mark the stairs (and escalators) on the shortest route with small
 * diamonds, so the reason the routes differ is on the ticket too.
 * Call after fitView(), which sets the size shown.
 *
 * @param {Scene} scene
 * @param {{x: number, z: number}[]} points Where the stairs are; [] for none
 */
export function setStairs(scene, points) {
    // Reuse the markers: make more only when a route has more stairs
    while (stairs.length < points.length) {
        stairs.push(makeDot(scene, `ar-stairs-${stairs.length}`, STAIRS_COLOUR, 4));
    }

    const size = raceSize * 0.04;

    stairs.forEach((marker, i) => {
        const point = points[i];
        marker.setEnabled(Boolean(point));
        if (!point) return;
        // Between the route lines and the runners
        marker.position.set(point.x, raceSize * 0.04, point.z);
        marker.scaling.set(size, 4, size);
    });
}

/**
 * Put the start and venue dots. Call before fitView(), which sizes them.
 *
 * @param {{x: number, z: number}} start
 * @param {{x: number, z: number}|null} end null on the start screen
 */
export function setEndpoints(start, end) {
    startDot.position.set(start.x, 0, start.z);
    endDot.setEnabled(Boolean(end));
    if (end) endDot.position.set(end.x, 0, end.z);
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
    // Dots about 6% of the picture wide, flat on the card
    [startDot, endDot].forEach((dot) => dot.scaling.set(size * 0.06, 4, size * 0.06));
    raceSize = size;

    // The card covers the whole printed picture, so the model replaces it
    card.scaling.set(size, 1, height);

    shown = {
        minX: card.position.x - size / 2,
        maxX: card.position.x + size / 2,
        minZ: card.position.z - height / 2,
        maxZ: card.position.z + height / 2
    };

    drawARMap(shown);

    // Border about 1.5% of the picture wide, outside the card
    frame.position.x = card.position.x;
    frame.position.z = card.position.z;
    frame.scaling.set(size * 1.03, 1, height + size * 0.03);

    // Scale bar about a quarter of the width, rounded to a length people know
    const inset = size * 0.06;
    scaleMetres = [50, 100, 200, 250, 500, 1000].filter((m) => m <= size * 0.3).pop() ?? 50;
    scaleBar.scaling.set(scaleMetres, 2, size * 0.012);
    scaleBar.position.set(shown.minX + inset + scaleMetres / 2, 0, shown.minZ + inset);

    const arrowSize = size * 0.07;
    northArrow.scaling.set(arrowSize, 1, arrowSize);
    northArrow.position.set(shown.maxX - inset, 0, shown.minZ + inset + arrowSize / 2);

    return size;
}

/**
 * The length the scale bar stands for, for the map key.
 *
 * @returns {number} Metres
 */
export function getScaleMetres() {
    return scaleMetres;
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
 * Keep the picture simple: show only the routes and the two dots.
 *
 * @param {Scene} scene
 */
function tidyView(scene) {
    scene.meshes.forEach((mesh) => {
        if (mesh === card || mesh.parent !== fitNode) return;
        // Only the routes and the two dots are drawn
        mesh.isVisible = mesh.name.startsWith("route-") || mesh.name.startsWith("ar-");
        // Both routes solid: the twin fades the one not being guided, which
        // on paper made the shortest route look washed out
        if (mesh.name === "route-foot" || mesh.name === "route-step") {
            mesh.material.alpha = 1;
        }
    });
}
