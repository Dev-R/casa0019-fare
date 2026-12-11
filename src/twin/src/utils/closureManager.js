// Event closures on the map, from the park simulator's events state (src/sim/park_sim.js), in the
// same style as the project's annotated park map:
// - the stadium island and its towpaths, closed to everyone without a ticket: yellow and black
//   hatching with a black edge;
// - roads closed to vehicles (walking and wheeling still allowed): yellow and black dashed lines.
// A small key on the map explains both. Everything is hidden when nothing is closed.
// Shapes: public/data/closures.json, cut from src/routing/data/park.geojson (roads snapped to OSM).
import { CreatePolygon } from "@babylonjs/core/Meshes/Builders/polygonBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import earcut from "earcut";

import { toLocal } from "./geoManager.js";
import { createLabel, setLabelText } from "./labelManager.js";

const YELLOW = new Color3(0.98, 0.78, 0.0);
const BLACK = new Color3(0.08, 0.08, 0.09);
const DASH_M = 14;        // length of each dash along a closed road
const HATCH_M = 40;       // one hatch tile, in metres

let shapes = null;      // closures.json features, once loaded
let loading = null;
let built = null;       // { zone: [meshes], roads: [meshes], label }
let holes = [];         // building outlines inside the zone, left unhatched so the 3D buildings stay clear

/**
 * Leave these building outlines out of the hatching (the London Stadium sits inside the zone).
 * Call before the first event is shown.
 *
 * @param {Array<Array<[number, number]>>} footprints Outlines as [lat, lon] pairs
 */
export function setClosureHoles(footprints) {
    holes = footprints;
}

function flat(scene, name, colour) {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = colour;
    m.emissiveColor = colour;
    m.disableLighting = true;
    m.backFaceCulling = false;
    return m;
}

const points = (coords, y) => coords.map(([lon, lat]) => {
    const p = toLocal(lat, lon);
    return new Vector3(p.x, y, p.z);
});

/** Yellow with black diagonal stripes, see-through so the map shows under it. */
function hatchMaterial(scene, size) {
    const texture = new DynamicTexture("closureHatch", { width: 128, height: 128 }, scene, true);
    const ctx = texture.getContext();
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = "rgba(250, 200, 0, 0.5)";
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = "rgba(20, 20, 22, 0.7)";
    ctx.lineWidth = 14;
    for (let x = -128; x <= 256; x += 64) {
        ctx.beginPath(); ctx.moveTo(x, 128); ctx.lineTo(x + 128, 0); ctx.stroke();
    }
    texture.update();
    texture.hasAlpha = true;
    texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
    // The polygon's UVs span its bounding box: repeat the tile once per HATCH_M metres
    texture.uScale = size.x / HATCH_M;
    texture.vScale = size.z / HATCH_M;
    const m = new StandardMaterial("closureZoneMat", scene);
    m.diffuseTexture = texture;
    m.useAlphaFromDiffuseTexture = true;
    m.emissiveColor = Color3.White();
    m.disableLighting = true;
    m.backFaceCulling = false;
    return m;
}

/** A closed road: a yellow tube with black dashes over it, every other DASH_M metres. */
function dashedRoad(scene, id, path, yellow, black) {
    const base = CreateTube(id, { path, radius: 2.4 }, scene);
    base.material = yellow;
    const dashes = [];
    let carry = 0, on = true, dash = [path[0]];
    for (let i = 1; i < path.length; i++) {
        let a = path[i - 1];
        const b = path[i];
        let left = Vector3.Distance(a, b);
        while (carry + left >= DASH_M) {
            const cut = Vector3.Lerp(a, b, (DASH_M - carry) / left);
            if (on) dashes.push([...dash, cut]);
            left -= Vector3.Distance(a, cut);
            a = cut; dash = [cut]; carry = 0; on = !on;
        }
        carry += left;
        dash.push(b);
    }
    if (on && dash.length > 1) dashes.push(dash);
    const tubes = dashes.map((d, k) => CreateTube(`${id}Dash${k}`, { path: d, radius: 2.7 }, scene));
    const merged = tubes.length ? Mesh.MergeMeshes(tubes, true) : null;
    if (merged) merged.material = black;
    return [base, merged].filter(Boolean);
}

function build(scene) {
    const yellow = flat(scene, "closureYellow", YELLOW);
    const black = flat(scene, "closureBlack", BLACK);
    const out = { zone: [], roads: [], label: null };
    for (const f of shapes) {
        const { id, kind } = f.properties;
        if (kind === "event_closure_zone") {
            const ring = points(f.geometry.coordinates[0], 0);
            const xs = ring.map((p) => p.x), zs = ring.map((p) => p.z);
            const size = { x: Math.max(...xs) - Math.min(...xs), z: Math.max(...zs) - Math.min(...zs) };
            const inner = holes.map((outline) => outline.slice(0, -1).map(([lat, lon]) => {
                const p = toLocal(lat, lon);
                return new Vector3(p.x, 0, p.z);
            }));
            const fill = CreatePolygon(id, { shape: ring.slice(0, -1), holes: inner }, scene, earcut);
            fill.position.y = 0.8;   // just above the map tiles
            fill.material = hatchMaterial(scene, size);
            fill.alphaIndex = 0;     // drawn before the see-through buildings, so they stay on top
            const edge = CreateTube(`${id}Edge`, { path: points(f.geometry.coordinates[0], 1.2), radius: 1.8 }, scene);
            edge.material = black;
            out.zone.push(fill, edge);
            // Label over the southern part of the zone, clear of the stadium and its name
            const c = ring.reduce((a, p) => a.add(p), Vector3.Zero()).scale(1 / ring.length);
            const south = ring.reduce((a, p) => (p.z < a.z ? p : a));
            out.label = createLabel(scene, "", 56);
            out.label.position = new Vector3((c.x + south.x) / 2, 30, (c.z + south.z) / 2);
        } else if (kind === "event_road_closure") {
            const lines = f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates];
            lines.forEach((line, k) => out.roads.push(...dashedRoad(scene, `${id}-${k}`, points(line, 1.5), yellow, black)));
        }
    }
    // Hover or tap any of it for "who is affected" (infoManager.js)
    [...out.zone, ...out.roads].forEach((m) => { m.isPickable = true; m.metadata = { info: "event" }; });
    return out;
}

/**
 * Show or hide the closures for the park message's events state.
 *
 * @param {Scene} scene
 * @param {{events?: {zone?: string, roads?: string, name?: string}}} message
 */
export async function showClosures(scene, message) {
    if (!scene) return;
    if (!shapes) {
        loading ??= fetch(`${import.meta.env.BASE_URL}data/closures.json`)
            .then((r) => r.json()).then((g) => { shapes = g.features; })
            .catch((err) => console.warn("[closures] could not load shapes:", err));
        await loading;
        if (!shapes) return;
    }
    built ??= build(scene);
    const zoneClosed = message.events?.zone === "closed";
    const roadsClosed = Boolean(message.events?.roads) && message.events.roads !== "open";
    built.zone.forEach((m) => m.setEnabled(zoneClosed));
    built.roads.forEach((m) => m.setEnabled(roadsClosed));
    if (built.label) {
        built.label.setEnabled(zoneClosed);
        setLabelText(built.label, "Event: no entry without a ticket", "rgba(20, 20, 22, 0.92)");
    }
    const key = document.getElementById("closure-key");
    if (key) {
        key.hidden = !(zoneClosed || roadsClosed);
        key.querySelector("[data-key=zone]").hidden = !zoneClosed;
        key.querySelector("[data-key=roads]").hidden = !roadsClosed;
    }
}
