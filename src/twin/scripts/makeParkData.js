/**
 * makeParkData.js
 *
 * Builds the two small park files the twin loads, from src/routing/data/park.geojson:
 * - public/data/closures.json: the event closure zone and the roads closed to vehicles
 *   (drawn by src/utils/closureManager.js);
 * - public/data/parkinfo.json: Blue Badge car park details, the event closure notes and the
 *   buggy timetable, for the information pop-ups on the map (src/utils/infoManager.js).
 *
 * Run from the twin folder: npm run park-data (whenever park.geojson changes).
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const park = JSON.parse(fs.readFileSync(path.join(here, "..", "..", "routing", "data", "park.geojson"), "utf8"));
const out = (name, data) => {
    const file = path.join(here, "..", "public", "data", name);
    fs.writeFileSync(file, JSON.stringify(data) + "\n");
    console.log(`[park data] wrote ${file}`);
};
const of = kind => park.features.filter(f => f.properties.kind === kind);
const SOURCE = "src/routing/data/park.geojson; regenerate with npm run park-data";

out("closures.json", {
    type: "FeatureCollection",
    source: SOURCE,
    features: park.features
        .filter(f => /^event_/.test(f.properties.kind))
        .map(f => ({ type: "Feature", properties: { id: f.properties.id, kind: f.properties.kind, name: f.properties.name }, geometry: f.geometry }))
});

const zone = of("event_closure_zone")[0]?.properties ?? {};
const road = of("event_road_closure")[0]?.properties ?? {};
const stop = of("park_mobility_buggy_stop").find(f => f.properties.stop_number === 1)?.properties ?? {};

out("parkinfo.json", {
    source: SOURCE,
    bays: Object.fromEntries(of("blue_badge_parking").map(({ properties: p }) => [p.id, {
        name: p.name, bays: p.bays, conditions: p.conditions, eventDay: p.event_day_note, source: p.source
    }])),
    zone: { note: zone.affects_note, when: zone.when, source: zone.source },
    roads: { note: road.affects_note, westHam: road.west_ham_timing, concerts: road.concert_timing, extent: road.extent, source: road.source },
    buggy: { from: stop.name, times: stop.scheduled_times_non_event_days ?? [], source: stop.source }
});
