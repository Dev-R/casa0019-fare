# Park simulator

Synthetic live conditions for Queen Elizabeth Olympic Park, published to MQTT as one retained
message, `student/CASA0019/fare-fair/park`. It runs in a GitHub Action every 2 hours
(`.github/workflows/park-sim.yml`), so nothing needs hosting. Each run reads the last message,
steps the conditions on by the minutes since, and publishes the new one: the broker holds the state.

| Part | How it changes |
| --- | --- |
| Park lifts (7) | The Dabo add-on's lift model: 0.4 failures a day, repairs of 45 to 240 minutes, a 2% chance of an "unknown" report (the twin then shows the last confirmed status) |
| Blue badge bays (8 car parks) | Free bays follow the day (busiest around 13:30) and move gradually. On event days the "at risk" car parks close and the rest fill up; the stadium car park only opens for West Ham games |
| Park Mobility buggy | Departs the Information Point at 11:00, 12:00, 14:00 and 15:00 (park data). About one breakdown a week, 1 to 3 hours. No service on event days |
| Event closures | Stadium island and towpaths, and the 12 event road closures, from `events.json` |

The twin shows these conditions, marked simulated, but its routes only change for real lift
data, the machine or the What If switch, so it always agrees with the ticket.

Feature data and scenarios come from `src/routing/data/park.geojson` and `src/routing/data/scenarios.json`.
**`events.json` has example December fixtures: replace them with the real ones.**

## Run

    npm install
    node park_sim.js --broker localhost --once                       # one step on the local broker
    npm run local                                                    # every 15 minutes, local broker
    node park_sim.js --broker localhost --once --scenario liftsdown  # force a scenario for 2 hours
    node park_sim.js --broker localhost --once --scenario auto       # back to simulation

Without `--broker` it publishes to mqtt.cetools.org and needs `MQTT_USER` and `MQTT_PASS`.
In GitHub, Actions > Park simulator > Run workflow picks a scenario and how long it lasts.

The twin reads `park` from mqtt.cetools.org, or from the local broker with `?broker=localhost`.
