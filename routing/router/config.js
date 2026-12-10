// Fair Fares router settings. Change numbers here, not in the logic.
export const PATHS = {
  park: '../data/park.geojson',            // the park GeoJSON (84 features)
  osm: '../data/osm_park.json',            // real OSM paths from overpass-turbo (see README)
  osmDemo: '../data/demo_osm.json',        // schematic fallback graph, used if osm_park.json is missing
  scenarios: '../data/scenarios.json',
};

export const MQTT_URL = process.env.MQTT_URL ?? 'mqtt://localhost:1883';
export const MQTT_OPTS = process.env.MQTT_USERNAME
  ? { username: process.env.MQTT_USERNAME, password: process.env.MQTT_PASSWORD } : {};
export const ROOT = process.env.FAIRFARE_ROOT ?? 'student/CASA0019/fare-fair';

// live.js publishes <ROOT>/parklifts (Dabo, simulated), never the bridge's <ROOT>/lifts (TfL, real).
// Dabo lift -> the lift id the twin knows (main's routes.json), sent as twinId so the twin's
// step-free detour follows it. LIFT-STADIUM is the Bridge 4 lift (OSM node 7756218340) on the
// routes to the Aquatics Centre and the Stadium.
export const TWIN_LIFT_IDS = { 'LIFT-STADIUM': 'osm:7756218340' };

export const SPEED = 1.2;          // m/s, same for both people
export const LIFT_WAIT_S = 90;     // call + wait + ride
export const STEPS_PENALTY_S = 20; // per flight, for people who can use steps
export const STEPS_SNAP_M = 35;    // GeoJSON positions are +/- 20-30 m
export const LIFT_SNAP_M = 40;

export const PROFILES = {
  standard: { label: 'Shortest route', stepsOk: true },
  step_free: { label: 'Step-free route', stepsOk: false },
};

// If OSM has no elevator near a park lift, a virtual lift joins these two points [top, bottom].
// CHECK THESE ON THE MAP against your OSM data.
export const LIFT_LINKS = {
  'LIFT-AQUATICS': [[-0.01158, 51.54107], [-0.01205, 51.54010]],
  'LIFT-WALLIS':   [[-0.02275, 51.54440], [-0.02205, 51.54470]],
  // LIFT-CARPARK links parking floors, not park paths: not routed.
};

// Approximate entrances [lon, lat]; each snaps to the nearest graph node.
export const PLACES = {
  STRATFORD:    { at: [-0.00700, 51.54190], name: 'Stratford (Westfield side)' },
  HACKNEY_WICK: { at: [-0.02470, 51.54340], name: 'Hackney Wick station' },
  AQUATICS:     { at: [-0.01070, 51.53980], name: 'London Aquatics Centre' },
  STADIUM:      { at: [-0.01660, 51.53860], name: 'London Stadium' },
  COPPER_BOX:   { at: [-0.02030, 51.54470], name: 'Copper Box Arena' },
  UCL_EAST:     { at: [-0.00930, 51.53880], name: 'UCL East (One Pool Street)' },
};

export const JOURNEYS = [
  ['STRATFORD', 'AQUATICS'], ['STRATFORD', 'STADIUM'], ['STRATFORD', 'COPPER_BOX'],
  ['STRATFORD', 'UCL_EAST'], ['HACKNEY_WICK', 'COPPER_BOX'],
];
