// Offline impact table: every scenario x journey, no broker needed. Writes impact.csv and qa.csv.
//   node table.js          node table.js --qa
import fs from 'node:fs';
import { setup, compare, normalState, applyScenario } from './router.js';
import { JOURNEYS } from './config.js';

const { G, kinds, qa, scenarios } = setup();
if (process.argv.includes('--qa')) console.table(qa.filter(r => !['steps', 'stepped_terrace'].includes(r.kind) || r.matched === 0));

const rows = [];
for (const [name, rules] of Object.entries(scenarios)) {
  if (name.startsWith('_')) continue;
  const live = applyScenario(normalState(kinds), rules);
  for (const [from, to] of JOURNEYS) {
    const c = compare(G, kinds, live, from, to);
    const s = c.routes.standard, f = c.routes.step_free;
    const m = r => r.reachable ? (r.timeS / 60).toFixed(1) : 'no route';
    rows.push({ scenario: name, from, to, standard_min: m(s), step_free_min: m(f),
      access_gap_min: c.accessGapS != null ? (c.accessGapS / 60).toFixed(1) : '',
      step_free_delay_min: f.liveDelayS != null ? (f.liveDelayS / 60).toFixed(1) : '',
      step_free_uses: f.reachable ? f.barriers.join('; ') : 'NO ROUTE' });
  }
}
console.table(rows);
const csv = rows => [Object.keys(rows[0]).join(','), ...rows.map(r => Object.values(r).map(v => `"${v}"`).join(','))].join('\n');
fs.writeFileSync('impact.csv', csv(rows));
fs.writeFileSync('qa.csv', csv(qa));
console.log('wrote impact.csv and qa.csv');
