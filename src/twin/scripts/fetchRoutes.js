/**
 * fetchRoutes.js
 *
 * Purpose:
 * Builds public/data/routes.json, the route data the twin loads, from
 * OpenStreetMap. Run it again whenever the map or the venues change.
 *
 * Functionality:
 * - Routes Pudding Mill Lane to each venue with Valhalla (FOSSGIS public
 *   server): the shortest walk ("foot"), the wheelchair route ("step"), and,
 *   where the step-free route uses the park lift, the wheelchair route with
 *   that lift excluded ("nolift").
 * - Event days: the same routes with the event closure zone around the London
 *   Stadium (EVENT-ZONE-01 in src/routing/data/park.geojson) excluded ("event").
 *   A venue inside the zone gets { inside: true } instead: no route through it.
 * - Reads each venue's building outline from the OpenStreetMap API, so the
 *   twin can draw it in 3D.
 *
 * Notes:
 * Run from the twin folder: npm run fetch-data (Node 18+, no packages needed).
 * npm run fetch-data -- --event-only adds the event-day routes to the existing
 * routes.json without fetching the others again.
 * Waits between requests to respect the public servers' usage policies.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const VALHALLA = "https://valhalla1.openstreetmap.de/route";
const OSM_API = "https://api.openstreetmap.org/api/0.6";
const HEADERS = { "User-Agent": "FareFairTwin/1.0 (UCL CASA0019 student project)" };

const START = { name: "Pudding Mill Lane entrance", lat: 51.5343, lon: -0.0136 };
// label: the lift's short name on the map tag (LIFT-STADIUM in src/routing/data/park.geojson)
const LIFT = { id: "osm:7756218340", name: "park lift near the London Stadium", label: "Bridge 4 lift", lat: 51.5370537, lon: -0.0171151 };

// Destination = the venue's mapped main entrance where OSM has one
const VENUES = {
    aquatics:  { name: "Aquatics Centre",  lat: 51.5397269, lon: -0.0107195, way: 1169737833, height: 25 },
    stadium:   { name: "London Stadium",   lat: 51.53862,   lon: -0.01662,   way: 486297861,  height: 50 },
    orbit:     { name: "The Orbit",        lat: 51.53828,   lon: -0.01298,   way: 149637725,  height: 114.5 },
    velopark:  { name: "VeloPark",         lat: 51.5499184, lon: -0.0149311, way: 645435271,  height: 22 },
    copperbox: { name: "Copper Box Arena", lat: 51.5446873, lon: -0.0197099, way: 125200166,  height: 18 }
};

const MANEUVER_LIFT = 39;

const here = path.dirname(fileURLToPath(import.meta.url));
// The event closure zone as a [lon, lat] ring, the form Valhalla's exclude_polygons takes
const PARK = JSON.parse(fs.readFileSync(path.join(here, "..", "..", "routing", "data", "park.geojson"), "utf8"));
const EVENT_ZONE = PARK.features.find(f => f.properties.id === "EVENT-ZONE-01").geometry.coordinates[0];

/** Is the point inside the ring? (ray casting) */
function inZone(lat, lon) {
    let inside = false;
    for (let i = 0, j = EVENT_ZONE.length - 1; i < EVENT_ZONE.length; j = i++) {
        const [xi, yi] = EVENT_ZONE[i], [xj, yj] = EVENT_ZONE[j];
        if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * One Valhalla pedestrian route, trimmed to what the twin needs.
 */
async function route(to, { wheelchair = false, avoid = [], zones = [] } = {}) {
    const body = {
        locations: [START, to],
        costing: "pedestrian",
        costing_options: { pedestrian: wheelchair ? { type: "wheelchair", shortest: true } : { shortest: true } },
        exclude_locations: avoid,
        exclude_polygons: zones,
        units: "kilometers",
        language: "en-GB"
    };
    const response = await fetch(`${VALHALLA}?json=${encodeURIComponent(JSON.stringify(body))}`, { headers: HEADERS });
    if (!response.ok) {
        throw new Error(`Valhalla answered ${response.status}`);
    }
    const trip = (await response.json()).trip;
    const leg = trip.legs[0];
    await wait(700);
    return {
        m: Math.round(trip.summary.length * 1000),
        shape: leg.shape,  // polyline, 6 decimal places
        steps: leg.maneuvers.map(m => ({
            type: m.type,
            m: Math.round(m.length * 1000),
            at: m.begin_shape_index,
            text: m.instruction,
            say: m.verbal_pre_transition_instruction || m.instruction
        }))
    };
}

/**
 * A building outline from OSM as [lat, lon] pairs.
 */
async function footprint(wayId) {
    const response = await fetch(`${OSM_API}/way/${wayId}/full.json`, { headers: HEADERS });
    if (!response.ok) {
        throw new Error(`OpenStreetMap answered ${response.status}`);
    }
    const elements = (await response.json()).elements;
    const nodes = Object.fromEntries(
        elements.filter(e => e.type === "node").map(e => [e.id, [+e.lat.toFixed(6), +e.lon.toFixed(6)]])
    );
    const way = elements.find(e => e.type === "way");
    await wait(700);
    return way.nodes.map(id => nodes[id]);
}

/**
 * Event-day routes: the closure zone excluded. Pedestrians may still walk the roads
 * closed to vehicles, so only the zone is avoided.
 */
async function eventRoutes(venue) {
    if (inZone(venue.lat, venue.lon)) return { inside: true };
    const zones = [EVENT_ZONE];
    const foot = await route(venue, { zones });
    const step = await route(venue, { wheelchair: true, zones });
    return { foot, step };
}

async function eventOnly(file) {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const [slug, venue] of Object.entries(data.venues)) {
        console.log(`[Routes] ${venue.name}, event day`);
        venue.routes.event = await eventRoutes(VENUES[slug] ?? venue);
        const e = venue.routes.event;
        console.log(e.inside ? "  inside the closure zone" : `  shortest ${e.foot.m} m, step-free ${e.step.m} m`);
    }
    data.eventGenerated = new Date().toISOString();
    fs.writeFileSync(file, JSON.stringify(data));
    console.log(`[Routes] wrote ${file}`);
}

async function main() {
    const file = path.join(here, "..", "public", "data", "routes.json");
    if (process.argv.includes("--event-only")) return eventOnly(file);
    const venues = {};
    for (const [slug, venue] of Object.entries(VENUES)) {
        console.log(`[Routes] ${venue.name}`);
        const foot = await route(venue);
        const step = await route(venue, { wheelchair: true });
        const usesLift = step.steps.some(s => s.type === MANEUVER_LIFT);
        const nolift = usesLift ? await route(venue, { wheelchair: true, avoid: [LIFT] }) : null;
        venues[slug] = {
            name: venue.name,
            lat: venue.lat,
            lon: venue.lon,
            height: venue.height,
            footprint: await footprint(venue.way),
            lift: usesLift ? LIFT.id : null,
            routes: { foot, step, nolift, event: await eventRoutes(venue) }
        };
        console.log(`  shortest ${foot.m} m, step-free ${step.m} m${nolift ? `, without lift ${nolift.m} m` : ""}`);
    }

    const data = {
        generated: new Date().toISOString(),
        source: "OpenStreetMap contributors (ODbL), routed with Valhalla",
        start: START,
        lift: LIFT,
        venues
    };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data));
    console.log(`[Routes] wrote ${file}`);
}

main().catch(error => {
    console.error("[Routes] failed:", error.message);
    process.exit(1);
});
