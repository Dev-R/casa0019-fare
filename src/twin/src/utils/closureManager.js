// Event closures on the map, from the park simulator's events state (src/sim/park_sim.js):
// the closure zone around the London Stadium as a see-through red area with a red edge, and the
// roads closed to vehicles as red lines. Hidden when nothing is closed.
// Shapes: public/data/closures.json, cut from routing/data/park.geojson.
import { CreatePolygon } from "@babylonjs/core/Meshes/Builders/polygonBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import earcut from "earcut";

import { toLocal } from "./geoManager.js";
import { createLabel, setLabelText } from "./labelManager.js";

const RED = new Color3(0.82, 0.08, 0.1);
const LABEL_RED = "rgba(176, 20, 20, 0.95)";

let shapes = null;      // closures.json features, once loaded
let loading = null;
let built = null;       // { zone: [meshes], roads: [meshes], label }

function material(scene, name, alpha) {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = RED;
    m.emissiveColor = RED;
    m.disableLighting = true;
    m.alpha = alpha;
    m.backFaceCulling = false;
    return m;
}

const points = (coords, y) => coords.map(([lon, lat]) => {
    const p = toLocal(lat, lon);
    return new Vector3(p.x, y, p.z);
});

function build(scene) {
    const zoneFill = material(scene, "closureZoneMat", 0.28);
    const edge = material(scene, "closureEdgeMat", 0.95);
    const out = { zone: [], roads: [], label: null };
    for (const f of shapes) {
        const { id, kind } = f.properties;
        if (kind === "event_closure_zone") {
            const ring = points(f.geometry.coordinates[0], 0);
            const fill = CreatePolygon(id, { shape: ring.slice(0, -1) }, scene, earcut);
            fill.position.y = 0.8;   // just above the map tiles
            fill.material = zoneFill;
            fill.isPickable = false;
            const outline = CreateTube(`${id}Edge`, { path: points(f.geometry.coordinates[0], 1.2), radius: 1.6 }, scene);
            outline.material = edge;
            outline.isPickable = false;
            out.zone.push(fill, outline);
            // Label over the middle of the zone
            const c = ring.reduce((a, p) => a.add(p), Vector3.Zero()).scale(1 / ring.length);
            out.label = createLabel(scene, "", 60);
            out.label.position = new Vector3(c.x, 40, c.z);
        } else if (kind === "event_road_closure") {
            const road = CreateTube(id, { path: points(f.geometry.coordinates, 1.5), radius: 2.4 }, scene);
            road.material = edge;
            road.isPickable = false;
            out.roads.push(road);
        }
    }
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
        setLabelText(built.label, "Event closure zone", LABEL_RED);
    }
}
