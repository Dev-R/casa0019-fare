// Live router: listens to Dabo on <ROOT>/conditions/#, publishes routes.
//   <ROOT>/route/<FROM>/<TO>   full comparison with paths (digital twin)   retained
//   <ROOT>/gauge/<FROM>/<TO>   small payload (ESP32)                       retained
//   <ROOT>/request  {"from":"STRATFORD","to":"AQUATICS"}  -> <ROOT>/route
//   <ROOT>/whatif   {"LIFT-WALLIS":"in_service"}          -> <ROOT>/whatif/result/<FROM>/<TO>
import fs from 'node:fs';
import mqtt from 'mqtt';
import { setup, compare, gaugePayload, isActive } from './router.js';
import { MQTT_URL, MQTT_OPTS, ROOT, JOURNEYS, PLACES, PATHS, TWIN_LIFT_IDS } from './config.js';

const { G, kinds } = setup();
const PARK_LIFTS = JSON.parse(fs.readFileSync(new URL(PATHS.park, import.meta.url))).features
  .filter(f => f.properties.kind === 'lift')
  .map(f => ({ id: f.properties.id, name: f.properties.name ?? f.properties.id,
    lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
const live = {};
for (const [id, k] of Object.entries(kinds))
  if (['lift', 'event_closure_zone', 'flood_zone', 'event_road_closure'].includes(k)) live[id] = 'unknown';
let dirty = true;
const lastKnown = {};   // lift id -> { status, at }
let liftsDirty = false; // a Dabo lift report arrived since the last parklifts message

const client = mqtt.connect(MQTT_URL, MQTT_OPTS);
client.on('connect', () => {
  client.subscribe([`${ROOT}/conditions/#`, `${ROOT}/request`, `${ROOT}/whatif`]);
  console.log(`connected to ${MQTT_URL}, listening on ${ROOT}/conditions/#; publishing ${ROOT}/parklifts`);
});
client.on('error', err => console.error('MQTT error:', err.message));

client.on('message', (topic, payload) => {
  let data;
  try { data = JSON.parse(payload.toString()); } catch { return; }
  if (topic.startsWith(`${ROOT}/conditions/`)) {
    const fid = data.feature_id ?? topic.split('/').pop().replace(/_\d+$/, '');  // LIFT-WALLIS_01 -> LIFT-WALLIS
    if (fid in live && live[fid] !== data.status) { live[fid] = data.status; dirty = true; }
    // Last confirmed status per lift, for display; "unknown" keeps the previous one
    if (kinds[fid] === 'lift' && data.status !== 'unknown')
      lastKnown[fid] = { status: data.status, at: Math.floor(Date.now() / 1000) };
    if (kinds[fid] === 'lift') liftsDirty = true;
  } else if (topic === `${ROOT}/request`) {
    if (PLACES[data.from] && PLACES[data.to])
      client.publish(`${ROOT}/route`, JSON.stringify(compare(G, kinds, live, data.from, data.to)));
  } else if (topic === `${ROOT}/whatif`) {
    const trial = { ...live };
    for (const [k, v] of Object.entries(data)) if (k in trial) trial[k] = v;   // copy: real state untouched
    for (const [from, to] of JOURNEYS)
      client.publish(`${ROOT}/whatif/result/${from}/${to}`, JSON.stringify(compare(G, kinds, trial, from, to)));
  }
});

setInterval(() => {                       // debounce: at most one recompute per second
  if (!dirty) return;
  dirty = false;
  for (const [from, to] of JOURNEYS) {
    const c = compare(G, kinds, live, from, to);
    client.publish(`${ROOT}/route/${from}/${to}`, JSON.stringify(c), { retain: true });
    client.publish(`${ROOT}/gauge/${from}/${to}`, JSON.stringify(gaugePayload(c)), { retain: true });
  }
  const active = Object.keys(live).filter(k => isActive(live[k]));
  console.log(new Date().toTimeString().slice(0, 8), `published ${JOURNEYS.length} journeys; ${active.length} active:`,
    active.slice(0, 6).join(', ') + (active.length > 6 ? ' ...' : ''));
}, 1000);

// Every park lift for the twin's traffic lights, once per Dabo report (FREQUENCY=900: every 15 min),
// batched over 2 s so all the park lifts go out as one retained message:
//   status   = what Dabo says now (the router uses this; "unknown" counts as closed)
//   known/at = last confirmed status and when it was reported (what the lights show)
setInterval(() => {
  if (!liftsDirty) return;
  liftsDirty = false;
  client.publish(`${ROOT}/parklifts`, JSON.stringify({ t: Math.floor(Date.now() / 1000), src: 'dabo',
    lifts: PARK_LIFTS.map(l => ({ ...l, twinId: TWIN_LIFT_IDS[l.id], status: live[l.id] ?? 'unknown',
      known: lastKnown[l.id]?.status ?? null, at: lastKnown[l.id]?.at ?? null })) }),
    { qos: 1, retain: true });
}, 2000);
