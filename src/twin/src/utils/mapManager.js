import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { ExtrudePolygon } from "@babylonjs/core/Meshes/Builders/polygonBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import "@babylonjs/core/Culling/ray";
import earcut from "earcut";

import {
    toLocal,
    lonToTileX,
    latToTileY,
    tileXToLon,
    tileYToLat
} from "./geoManager.js";
import { createLabel, setLabelText } from "./labelManager.js";

// Area of the park the map covers
const BOUNDS = { south: 51.5300, north: 51.5530, west: -0.0280, east: 0.0000 };
const TILE_ZOOM = 16;
const TILE_SIZE = 256;
// Standard OpenStreetMap tiles, under the OSM tile usage policy: light use, attribution shown on the page
const TILE_URL = "https://tile.openstreetmap.org";

const COLOR_BUILDING = new Color3(0.42, 0.42, 0.44);   // graphite, lighter than the panel ink
const COLOR_SELECTED = new Color3(0.12, 0.13, 0.14);
// Same green/red as the park lift posts and the Live access list (parkLiftManager.js STATES)
const COLOR_LIFT_OK = new Color3(0.1, 0.65, 0.25);
const COLOR_LIFT_OUT = new Color3(0.8, 0.1, 0.1);

let venueMeshes = {};
let liftMesh = null;
let liftLabel = null;
let liftName = "Lift";      // short name on the map tag, from routes.json lift.label

/**
 * Create the ground with a street map drawn on it.
 * If the map tiles cannot be loaded the ground stays plain, and the
 * routes and buildings still work.
 *
 * @param {Scene} scene
 * @returns {Mesh}
 */
export function createGround(scene) {
    // Whole tiles that cover the bounds
    const x0 = lonToTileX(BOUNDS.west, TILE_ZOOM);
    const x1 = lonToTileX(BOUNDS.east, TILE_ZOOM);
    const y0 = latToTileY(BOUNDS.north, TILE_ZOOM);
    const y1 = latToTileY(BOUNDS.south, TILE_ZOOM);

    const columns = x1 - x0 + 1;
    const rows = y1 - y0 + 1;

    // Corners of the tile block in scene metres
    const northWest = toLocal(tileYToLat(y0, TILE_ZOOM), tileXToLon(x0, TILE_ZOOM));
    const southEast = toLocal(tileYToLat(y1 + 1, TILE_ZOOM), tileXToLon(x1 + 1, TILE_ZOOM));

    const ground = CreateGround(
        "ground",
        {
            width: southEast.x - northWest.x,
            height: northWest.z - southEast.z
        },
        scene
    );
    ground.position.x = (northWest.x + southEast.x) / 2;
    ground.position.z = (northWest.z + southEast.z) / 2;
    ground.isPickable = false;

    const texture = new DynamicTexture(
        "mapTexture",
        { width: columns * TILE_SIZE, height: rows * TILE_SIZE },
        scene,
        true
    );
    const context = texture.getContext();
    context.fillStyle = "#e9edf0";
    context.fillRect(0, 0, columns * TILE_SIZE, rows * TILE_SIZE);
    texture.update();

    const material = new StandardMaterial("groundMaterial", scene);
    material.emissiveTexture = texture;
    material.specularColor = Color3.Black();
    // Unlit: the map is shown exactly as drawn (emissive texture only)
    material.emissiveColor = Color3.Black();
    material.diffuseColor = Color3.Black();
    material.disableLighting = true;
    ground.material = material;

    // Draw each tile onto the texture as it arrives
    for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
            const image = new Image();
            image.crossOrigin = "anonymous";
            image.onload = () => {
                context.drawImage(
                    image,
                    (x - x0) * TILE_SIZE,
                    (y - y0) * TILE_SIZE,
                    TILE_SIZE,
                    TILE_SIZE
                );
                texture.update();
            };
            image.onerror = () => {
                console.warn(`[Map] tile ${x}/${y} did not load`);
            };
            image.src = `${TILE_URL}/${TILE_ZOOM}/${x}/${y}.png`;
        }
    }

    return ground;
}

/**
 * Create the venue buildings from their OpenStreetMap outlines.
 *
 * @param {Scene} scene
 * @param {Object} venues The "venues" part of routes.json
 * @param {Function} onPick Called with the venue slug when a building is clicked
 */
export function createVenues(scene, venues, onPick) {
    Object.entries(venues).forEach(([slug, venue]) => {
        // Outline as scene points; drop the closing point that repeats the first
        const shape = venue.footprint
            .slice(0, -1)
            .map(([lat, lon]) => {
                const point = toLocal(lat, lon);
                return new Vector3(point.x, 0, point.z);
            });

        const building = ExtrudePolygon(
            `venue-${slug}`,
            { shape, depth: venue.height },
            scene,
            earcut
        );
        building.position.y = venue.height;

        const material = new StandardMaterial(`venueMaterial-${slug}`, scene);
        material.diffuseColor = COLOR_BUILDING;
        material.alpha = 0.9;
        building.material = material;
        building.metadata = { slug };

        const door = toLocal(venue.lat, venue.lon);
        const label = createLabel(scene, venue.name, 70);
        label.position = new Vector3(door.x, venue.height + 60, door.z);

        venueMeshes[slug] = building;
    });

    // Clicking a building chooses that venue
    scene.onPointerObservable.add((pointerInfo) => {
        const picked = pointerInfo.pickInfo?.pickedMesh;

        if (pointerInfo.type === PointerEventTypes.POINTERTAP && picked?.metadata?.slug) {
            onPick?.(picked.metadata.slug);
        }
    });
}

/**
 * Darken the chosen venue so it stands out from the others.
 *
 * @param {string|null} slug
 */
export function highlightVenue(slug) {
    Object.entries(venueMeshes).forEach(([key, mesh]) => {
        mesh.material.diffuseColor = key === slug ? COLOR_SELECTED : COLOR_BUILDING;
    });
}

/**
 * Create the "you are here" pin where the ticket machine stands.
 *
 * @param {Scene} scene
 * @param {{lat: number, lon: number}} start
 */
export function createMachinePin(scene, start) {
    const point = toLocal(start.lat, start.lon);

    // A red map pin (own drawing) that always faces the camera, tip on the spot
    const pin = CreatePlane("machinePin", { width: 39, height: 52 }, scene);
    pin.position = new Vector3(point.x, 26, point.z);
    pin.billboardMode = Mesh.BILLBOARDMODE_ALL;
    pin.isPickable = false;

    const texture = new DynamicTexture("machinePinTex", { width: 96, height: 128 }, scene, true);
    texture.hasAlpha = true;
    const ctx = texture.getContext();
    ctx.clearRect(0, 0, 96, 128);
    ctx.beginPath();
    ctx.moveTo(48, 126);                                     // tip
    ctx.bezierCurveTo(36, 96, 6, 74, 6, 46);                 // left side
    ctx.arc(48, 46, 42, Math.PI, 0);                         // round head
    ctx.bezierCurveTo(90, 74, 60, 96, 48, 126);              // right side
    ctx.closePath();
    ctx.fillStyle = "#d4161b";
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(48, 46, 16, 0, Math.PI * 2);                     // white centre
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    texture.update();

    const material = new StandardMaterial("machineMaterial", scene);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.emissiveColor = Color3.White();
    material.disableLighting = true;
    material.backFaceCulling = false;
    pin.material = material;

    const label = createLabel(scene, "You are here", 70);
    label.position = new Vector3(point.x, 88, point.z);

    return pin;
}

/**
 * Create the park lift marker.
 *
 * @param {Scene} scene
 * @param {{lat: number, lon: number}} lift
 */
export function createLift(scene, lift) {
    const point = toLocal(lift.lat, lift.lon);

    // Same post as the other park lifts (parkLiftManager.js), so every lift looks alike
    liftMesh = CreateCylinder("lift", { diameter: 16, height: 30 }, scene);
    liftMesh.position = new Vector3(point.x, 15, point.z);
    liftMesh.isPickable = false;

    const material = new StandardMaterial("liftMaterial", scene);
    material.diffuseColor = COLOR_LIFT_OK;
    material.emissiveColor = COLOR_LIFT_OK;
    material.disableLighting = true;
    liftMesh.material = material;

    liftName = lift.label ?? "Lift";
    liftLabel = createLabel(scene, `${liftName}: Working`, 55);
    liftLabel.position = new Vector3(point.x, 60, point.z);

    return liftMesh;
}

/**
 * Show the lift as working or out of service.
 * The label carries the state in words, not only the colour.
 *
 * @param {boolean} out
 * @param {number|null} [at] When the status was last reported (unix seconds), shown like the other lift posts
 */
export function setLiftOut(out, at = null) {
    if (!liftMesh) return;

    const color = out ? COLOR_LIFT_OUT : COLOR_LIFT_OK;
    liftMesh.material.diffuseColor = color;
    liftMesh.material.emissiveColor = color;

    const time = at ? " " + new Date(at * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
    setLabelText(
        liftLabel,
        `${liftName}: ${out ? "Not working" : "Working"}${time}`,
        out ? "rgba(176, 20, 20, 0.95)" : "rgba(0, 108, 60, 0.95)"
    );
}
