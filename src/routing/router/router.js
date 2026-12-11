// Fair Fares router: OSM graph + park GeoJSON features + live state -> routes per profile.
import fs from 'node:fs';
import osmtogeojson from 'osmtogeojson';
import * as turf from '@turf/turf';
import Graph from 'graphology';
import { dijkstra } from 'graphology-shortest-path';
import * as C from './config.js';

const readJson = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url)));

// ---------- 1. GRAPH ----------
export function loadGraph() {
  const realOsm = fs.existsSync(new URL(C.PATHS.osm, import.meta.url));
  const osm = readJson(realOsm ? C.PATHS.osm : C.PATHS.osmDemo);
  console.log(realOsm ? 'graph: real OSM paths' : 'graph: DEMO schematic paths (add data/osm_park.json for real ones)');
  return buildGraph(osm);
}

// Ways a pedestrian can use: real OSM exports also hold motor roads, planned paths and private ways.
const NOT_WALKABLE = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'proposed', 'construction',
  'platform', 'raceway', 'bus_guideway', 'abandoned', 'disused']);
function walkable(tags) {
  if (!tags.highway || NOT_WALKABLE.has(tags.highway)) return false;
  if (tags.foot === 'no') return false;
  if (['private', 'no'].includes(tags.access) && !['yes', 'designated', 'permissive'].includes(tags.foot)) return false;
  return true;
}

export function buildGraph(osmJson) {
  // osmtogeojson 3.x nests OSM tags under properties.tags; older versions flatten them.
  const tagsOf = f => f.properties.tags ?? f.properties;
  const all = osmtogeojson(osmJson).features;
  const lines = all.filter(f => f.geometry.type === 'LineString' && walkable(tagsOf(f)));
  const G = new Graph({ type: 'directed' });
  for (const f of lines) {
    const cs = f.geometry.coordinates;
    const tags = tagsOf(f);
    const bridge = !!tags.bridge && tags.bridge !== 'no';
    for (let i = 0; i < cs.length - 1; i++) {
      const a = cs[i].join(','), b = cs[i + 1].join(',');
      if (a === b) continue;
      G.mergeNode(a, { lon: cs[i][0], lat: cs[i][1] });
      G.mergeNode(b, { lon: cs[i + 1][0], lat: cs[i + 1][1] });
      const base = { length: turf.distance(cs[i], cs[i + 1], { units: 'meters' }),
        highway: String(tags.highway), bridge, line: turf.lineString([cs[i], cs[i + 1]]) };
      G.mergeEdge(a, b, { ...base, zones: [], stepsIds: [], liftId: null });
      G.mergeEdge(b, a, { ...base, zones: [], stepsIds: [], liftId: null });
    }
  }
  // OSM lifts are usually a node where two paths at different levels meet: mark those nodes
  for (const f of all) {
    if (f.geometry.type !== 'Point' || tagsOf(f).highway !== 'elevator') continue;
    const key = f.geometry.coordinates.join(',');
    if (G.hasNode(key)) G.setNodeAttribute(key, 'elevator', true);
  }
  return G;
}

// Nearest node that is not only on steps, so a place or lift end never starts mid-staircase.
export function nearestNode(G, [lon, lat]) {
  let best = null, bestD = Infinity;
  G.forEachNode((n, a) => {
    if (!G.someOutEdge(n, (e, ea) => ea.highway !== 'steps')) return;
    const d = turf.distance([lon, lat], [a.lon, a.lat]);
    if (d < bestD) { bestD = d; best = n; }
  });
  return best;
}

// ---------- 2. FEATURES: match the park GeoJSON onto edges, once ----------
export function attachFeatures(G, park) {
  const kinds = {}, qa = [];
  for (const f of park.features) {
    const { id, kind } = f.properties;
    kinds[id] = kind;

    if (kind === 'steps' || kind === 'stepped_terrace') {
      // Confirm OSM steps; never invent them (a 30 m error could block the ramp beside them).
      const area = f.geometry.type === 'Point' ? null : turf.buffer(f, C.STEPS_SNAP_M, { units: 'meters' });
      let n = 0;
      G.forEachEdge((e, a) => {
        if (a.highway !== 'steps' || !a.line) return;
        const near = area ? turf.booleanIntersects(area, a.line)
          : turf.pointToLineDistance(f, a.line, { units: 'meters' }) <= C.STEPS_SNAP_M;
        if (near) { a.stepsIds.push(id); n++; }
      });
      qa.push({ id, kind, matched: n, note: n ? '' : 'no OSM steps nearby: check on map' });

    } else if (kind === 'lift') {
      let n = 0;
      G.forEachEdge((e, a) => {
        if (a.highway === 'elevator' && a.line &&
            turf.pointToLineDistance(f, a.line, { units: 'meters' }) <= C.LIFT_SNAP_M) { a.liftId = id; n++; }
      });
      if (!n) {
        // An OSM elevator node near the park lift: every path through it uses the lift
        let node = null, best = C.LIFT_SNAP_M;
        G.forEachNode((k, na) => {
          if (!na.elevator) return;
          const d = turf.distance(f, [na.lon, na.lat], { units: 'meters' });
          if (d <= best) { best = d; node = k; }
        });
        if (node) {
          G.forEachEdge(node, (e, a) => { a.liftId = id; a.liftShare = 0.5; n++; });
          qa.push({ id, kind, matched: n, note: `OSM elevator node ${Math.round(best)} m away` });
          continue;
        }
      }
      if (!n && C.LIFT_LINKS[id]) {
        const [top, bottom] = C.LIFT_LINKS[id].map(p => nearestNode(G, p));
        if (top !== bottom) {
          const pos = n => [G.getNodeAttribute(n, 'lon'), G.getNodeAttribute(n, 'lat')];
          const half = turf.distance(pos(top), pos(bottom), { units: 'meters' }) / 2;
          const [lon, lat] = f.geometry.coordinates;
          G.addNode(id, { lon, lat });            // own node, so the steps edge top-bottom survives
          for (const end of [top, bottom]) for (const [s, t] of [[end, id], [id, end]])
            G.addEdge(s, t, { length: half, highway: 'elevator', bridge: false, line: null,
              zones: [], stepsIds: [], liftId: id, liftShare: 0.5 });
          qa.push({ id, kind, matched: 'virtual', note: `${top} <-> ${bottom}` });
          continue;
        }
      }
      qa.push({ id, kind, matched: n, note: n ? 'OSM elevator' : 'not routed' });

    } else if (kind === 'event_closure_zone' || kind === 'flood_zone') {
      let n = 0;
      G.forEachEdge((e, a) => {
        if (!a.line) return;
        if (kind === 'flood_zone' && (a.bridge || a.highway === 'steps')) return; // bridges stay open
        if (turf.booleanIntersects(a.line, f)) { a.zones.push(id); n++; }
      });
      qa.push({ id, kind, matched: n, note: '' });
    }
    // event_road_closure: vehicles only, kept in state for taxi/drop-off messages.
  }
  return { kinds, qa };
}

// ---------- 3. STATE ----------
const NORMAL = { lift: 'in_service', event_closure_zone: 'open', flood_zone: 'dry', event_road_closure: 'open' };
export function normalState(kinds) {
  const s = {};
  for (const [id, k] of Object.entries(kinds)) if (NORMAL[k]) s[id] = NORMAL[k];
  return s;
}
const glob = p => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
export function applyScenario(state, rules) {
  const s = { ...state };
  for (const id of Object.keys(s))
    for (const [p, v] of Object.entries(rules)) if (!p.startsWith('_') && glob(p).test(id)) s[id] = v;
  return s;
}
export const isActive = v => !['in_service', 'open', 'dry'].includes(v);

// ---------- ROUTING ----------
// Unknown lift = closed for step-free (worst failure is sending a wheelchair user to a dead lift).
const BLOCK = { lift: ['out_of_service', 'unknown'], event_closure_zone: ['closed'], flood_zone: ['flooded'] };

export function makeCost(profile, state, kinds) {
  return (edge, a) => {
    let t = a.length / C.SPEED;
    if (a.liftId) {
      if (BLOCK.lift.includes(state[a.liftId] ?? 'unknown')) return Infinity;
      t += C.LIFT_WAIT_S * (a.liftShare ?? 1);
    } else if (a.highway === 'steps') {
      if (!profile.stepsOk) return Infinity;
      t += C.STEPS_PENALTY_S;
    }
    for (const z of a.zones) if ((BLOCK[kinds[z]] ?? []).includes(state[z])) return Infinity;
    return t;
  };
}

export function route(G, kinds, state, from, to, profile) {
  const cost = makeCost(profile, state, kinds);
  const path = dijkstra.bidirectional(G, from, to, cost);
  if (!path) return { reachable: false };
  let time = 0, length = 0;
  const barriers = [], coords = [];
  for (let i = 0; i < path.length; i++) {
    const n = G.getNodeAttributes(path[i]);
    coords.push([+n.lon.toFixed(6), +n.lat.toFixed(6)]);
    if (i === path.length - 1) break;
    const e = G.edge(path[i], path[i + 1]), a = G.getEdgeAttributes(e);
    time += cost(e, a); length += a.length;
    const label = a.liftId ? `lift ${a.liftId}`
      : a.highway === 'steps' ? `steps${a.stepsIds.length ? ' (' + a.stepsIds.join(', ') + ')' : ''}` : null;
    if (label && barriers.at(-1) !== label) barriers.push(label);
  }
  // graphology returns a path even when every option costs Infinity: check the total.
  if (!Number.isFinite(time)) return { reachable: false };
  return { reachable: true, timeS: Math.round(time), lengthM: Math.round(length), barriers, path: coords };
}

export function compare(G, kinds, live, fromKey, toKey) {
  const base = normalState(kinds);
  const from = nearestNode(G, C.PLACES[fromKey].at), to = nearestNode(G, C.PLACES[toKey].at);
  const out = { from: fromKey, to: toKey, routes: {}, synthetic: true, computedAt: new Date().toISOString() };
  for (const [name, profile] of Object.entries(C.PROFILES)) {
    const r = route(G, kinds, live, from, to, profile);
    const b = route(G, kinds, base, from, to, profile);
    if (r.reachable && b.reachable) r.liveDelayS = r.timeS - b.timeS;   // caused by today's conditions
    out.routes[name] = r;
  }
  const s = out.routes.standard, f = out.routes.step_free;
  if (s.reachable && f.reachable) {
    out.accessGapS = f.timeS - s.timeS;      // the needle on the ticket machine
    out.accessGapM = f.lengthM - s.lengthM;
  }
  if (!f.reachable) out.advice = 'No step-free route right now. Park Mobility: 0800 0722 110, Information Point.';
  out.active = Object.keys(live).filter(k => isActive(live[k])).sort();
  return out;
}

// Small payload for the ESP32 (PubSubClient default buffer is 256 bytes).
export function gaugePayload(c) {
  const s = c.routes.standard, f = c.routes.step_free;
  const min = r => r.reachable ? +(r.timeS / 60).toFixed(1) : null;
  return { std_min: min(s), sf_min: min(f),
    gap_min: c.accessGapS != null ? +(c.accessGapS / 60).toFixed(1) : null,
    status: f.reachable ? 'ok' : (s.reachable ? 'no_step_free_route' : 'closed'),
    n_active: c.active.length };
}

export function setup() {
  const G = loadGraph();
  const park = readJson(C.PATHS.park);
  const { kinds, qa } = attachFeatures(G, park);
  console.log(`graph: ${G.order} nodes, ${G.size} edges`);
  return { G, kinds, qa, scenarios: readJson(C.PATHS.scenarios) };
}
