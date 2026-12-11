// Online router step: the park simulator's conditions -> routes, on the shared broker.
// Runs once after src/sim/park_sim.js in the 15-minute GitHub Action, so every device gets the
// same data from mqtt.cetools.org without running anything locally. It reads the retained
//   <ROOT>/park                       park simulator (lifts, blue badge bays, buggy, events)
// and publishes, all retained, the same topics the local setup (Dabo + live.js) produces:
//   <ROOT>/conditions/<root>/<id>_01  one per feature, Dabo's payload shape
//   <ROOT>/parklifts                  every park lift, for the twin's lights
//   <ROOT>/route/<FROM>/<TO>          full comparison with paths
//   <ROOT>/gauge/<FROM>/<TO>          small payload (ESP32)
// <ROOT>/request and <ROOT>/whatif need a listener that stays up: run live.js for those.
//
//   node online.js                       mqtt.cetools.org with MQTT_USER / MQTT_PASS
//   node online.js --broker localhost    local test broker (broker.js; localhost:1884 for another port)
import fs from 'node:fs';
import mqtt from 'mqtt';
import { setup, compare, gaugePayload, applyScenario, isActive } from './router.js';
import { ROOT, JOURNEYS, PATHS, TWIN_LIFT_IDS } from './config.js';

const args = process.argv.slice(2);
const i = args.indexOf('--broker');
const [host, port] = (i >= 0 ? args[i + 1] : 'mqtt.cetools.org').split(':');
const local = /^(localhost|127\.0\.0\.1)$/.test(host);
const url = local ? `mqtt://${host}:${port ?? 1883}` : `wss://${host}:8091`;
const opts = local ? {} : { username: process.env.MQTT_USER, password: process.env.MQTT_PASS };

const { G, kinds, scenarios } = setup();
const features = JSON.parse(fs.readFileSync(new URL(PATHS.park, import.meta.url))).features;
const ROOT_OF = { lift: 'lifts', event_closure_zone: 'events', event_road_closure: 'roads', flood_zone: 'flood' };

/** Live state per feature id from the park message (same values Dabo would send). */
function stateFrom(park) {
  const live = {};
  for (const [id, kind] of Object.entries(kinds)) {
    if (kind === 'lift') live[id] = park.lifts?.find(l => l.id === id)?.status ?? 'unknown';
    else if (kind === 'event_closure_zone') live[id] = park.events?.zone ?? 'open';
    else if (kind === 'event_road_closure') live[id] = park.events?.roads ?? 'open';
    else if (kind === 'flood_zone') live[id] = 'dry';   // the simulator has no flood model
  }
  // A forced scenario (e.g. flood) also sets what the simulator does not model
  const rules = scenarios[park.scenario];
  if (rules) for (const [id, v] of Object.entries(applyScenario(live, rules)))
    if (kinds[id] === 'flood_zone') live[id] = v;
  return live;
}

const client = mqtt.connect(url, opts);
const fail = msg => { console.error(`[online] ${msg}`); process.exit(1); };
setTimeout(() => fail('timed out'), 30_000);
client.on('error', err => fail(`MQTT error: ${err.message}`));

client.on('connect', () => {
  console.log(`[online] connected to ${url}`);
  client.subscribe(`${ROOT}/park`, { qos: 1 });
  setTimeout(() => fail(`no retained ${ROOT}/park message`), 10_000);
});

client.once('message', async (topic, payload) => {
  let park;
  try { park = JSON.parse(payload.toString()); } catch { fail('park message is not JSON'); }
  const live = stateFrom(park);
  const time = new Date(park.t * 1000).toISOString();
  const out = [];
  const send = (t, body) => out.push(client.publishAsync(t, JSON.stringify(body), { qos: 1, retain: true }));

  for (const f of features) {
    const { id, kind } = f.properties;
    if (!ROOT_OF[kind]) continue;
    const body = { status: live[id], feature_id: id, synthetic: true, time, src: 'park_sim' };
    if (kind === 'event_closure_zone') body.event = park.events?.name ?? null;
    send(`${ROOT}/conditions/${ROOT_OF[kind]}/${id}_01`, body);
  }

  send(`${ROOT}/parklifts`, { t: park.t, src: 'park_sim',
    lifts: (park.lifts ?? []).map(l => ({ ...l, twinId: TWIN_LIFT_IDS[l.id] })) });

  for (const [from, to] of JOURNEYS) {
    const c = compare(G, kinds, live, from, to);
    send(`${ROOT}/route/${from}/${to}`, c);
    send(`${ROOT}/gauge/${from}/${to}`, gaugePayload(c));
  }

  await Promise.all(out);
  const active = Object.keys(live).filter(k => isActive(live[k]));
  console.log(`[online] park ${time} scenario=${park.scenario}: published ${out.length} messages; ` +
    `${active.length} active: ${active.slice(0, 6).join(', ')}${active.length > 6 ? ' ...' : ''}`);
  client.end(false, () => process.exit(0));
});
