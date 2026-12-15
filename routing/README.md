# Fair Fares routing: Dabo + park GeoJSON + JavaScript router

Tested end to end on 10 Dec 2026: Dabo (with this add-on) -> local MQTT broker -> `router/live.js`.
Switching `scenario.txt` to `liftsdown` raised the step-free time and left the standard time unchanged.

## What goes where (copy into `casa0019-fare\routing\`)

```
routing\
  data\        park.geojson, scenarios.json, demo_osm.json (+ osm_park.json once you download it)
  dabo-addon\  fairfares_generators.py, make_dabo_template.py, install_addon.py   (Python, for Dabo)
  router\      config.js, router.js, table.js, live.js, package.json              (JavaScript)
  dabo\        your existing Dabo submodule (do not overwrite)
```

## 1. Install the Dabo add-on (once)

```powershell
cd routing\dabo-addon
python install_addon.py ..\dabo\dabo
```

This copies the add-on into Dabo, adds a two-line hook to `data_generator.py` (backup kept as `.bak`)
and writes a `device_template.json` with 31 devices, one per GeoJSON feature (7 lifts, 1 event zone,
12 road closures, 11 flood zones). Your old template is kept as `device_template.json.bak`.

Then edit `routing\dabo\dabo\.env` so this line reads:

```
MQTT_TOPIC=student/CASA0019/fare-fair/conditions
```

## 2. Install the router (once)

```powershell
cd routing\router
npm install
python -m pip install --user paho-mqtt python-dotenv   # Dabo's own dependencies
```

On OneDrive, right-click `routing` and choose "Always keep on this device" (or run
`attrib +P -U /S /D *` inside it). Otherwise Node can fail with `UNKNOWN: unknown error, read`
on files OneDrive hasn't downloaded yet.

## 3. Check it offline (no broker needed)

```powershell
cd routing\router
node table.js --qa
```

Prints how each GeoJSON feature matched the paths, then the impact table (every scenario x journey),
and writes `impact.csv` and `qa.csv`. Use `impact.csv` for the report chart.

## 4. Run it live (three PowerShell windows)

| Window | Folder | Command |
| --- | --- | --- |
| 1 | `routing\router` | `node broker.js` (or `mosquitto -v` if installed) |
| 2 | `routing\dabo\dabo` | `python main.py` |
| 3 | `routing\router` | `node live.js` |

Watch in MQTT Explorer (`localhost:1883`) under `student/CASA0019/fare-fair/`:

| Topic | Who reads it | Content |
| --- | --- | --- |
| `conditions/lifts/LIFT-WALLIS_01` etc. | router | Dabo status per feature |
| `gauge/STRATFORD/AQUATICS` etc. | ESP32 | `{"std_min","sf_min","gap_min","status","n_active"}` (small, retained) |
| `route/STRATFORD/AQUATICS` etc. | digital twin | both routes, path coordinates, barriers, gap, delay (retained) |
| `request` -> `route` | device/twin | send `{"from":"STRATFORD","to":"AQUATICS"}` |
| `whatif` -> `whatif/result/...` | twin buttons | send `{"LIFT-WALLIS":"in_service"}` |

### With the twin (`src/twin`)

For the twin, prefer the JavaScript park simulator in `src/sim` (lifts, blue badge bays, buggy, event
closures; runs as a GitHub Action, see `src/sim/README.md`). Locally, run `npm run local` in
`src/sim` instead of Python Dabo. Dabo stays for driving the router (`live.js`).

TfL station lifts (the bridge's `lifts` topic) and the machine still come from mqtt.cetools.org.
With `?broker=localhost` the twin also opens a second connection to `broker.js` (WebSocket,
`ws://localhost:8080`) for `parklifts`, which `live.js` publishes once per Dabo report. The panel's
"Lifts" list shows both kinds together: name, location, type, a green/red light and the time of the
last known status. Each park lift also gets a coloured post on the map (the Bridge 4 lift colours the twin's own lift box instead). A Dabo `LIFT-STADIUM` fault
switches the twin's step-free detour.

Dabo runs in real time and reports every 15 minutes (`FREQUENCY=900`, `REALTIME_MULTIPLIER=1` in
`.env`). Writing or deleting `scenario.txt` makes it report at once, so demos don't wait.
`main.py` and `mqtt_publisher.py` in our Dabo fork (`chad-casa/dabo`, branch `fair-fares`) have small marked "Fair Fares" changes for this (early wake-up,
real-time start clock, background network loop so the broker doesn't drop Dabo between reports).

| Window | Folder | Command |
| --- | --- | --- |
| 4 | `src\twin` | `npm install` (once), then `npm run dev` |

Open `https://localhost:5173/?broker=localhost` (accept the certificate warning). Without
`?broker=localhost` the twin still uses mqtt.cetools.org.

## 5. Force a scenario for the demo

In `routing\dabo\dabo`, while Dabo runs:

```powershell
"liftsdown" | Set-Content scenario.txt     # also: matchday, flood, worstcase, liftunknown, normal
Remove-Item scenario.txt                   # back to random simulation
```

## 6. Use real OSM paths (strongly recommended before the showcase)

`data\osm_park.json` holds the real paths (OpenStreetMap highway ways for the park bbox, read
2026-12-10 from the OSM API) and the router uses it; `data\demo_osm.json` is only the fallback.
OSM lift nodes next to a park lift are routed as that lift. To refresh the paths: open https://overpass-turbo.eu/, run

```
[out:json][timeout:60];
way["highway"](51.533,-0.030,51.556,-0.002);
(._;>;);
out body;
```

then Export -> raw OSM data, and save it as `routing\data\osm_park.json`. The router picks it up
automatically. Then run `node table.js --qa` and check:
- lifts: if an OSM elevator is found it is used; otherwise check `LIFT_LINKS` in `config.js`
  (top/bottom points of each virtual lift) against the map
- steps with `matched 0` are reported, not guessed
- `PLACES` in `config.js` are approximate entrances; adjust if a place snaps to the wrong path


## 7. Moving to mqtt.cetools.org

The shared setup needs nothing running locally: the `Park simulator` GitHub Action
(`.github/workflows/park-sim.yml`, runs from `main` only) steps `src/sim/park_sim.js` every
15 minutes and then runs `online.js` once, which publishes `conditions/...`, `parklifts`,
`route/...` and `gauge/...` (all retained) on mqtt.cetools.org from the simulator's `park` message.
Only `request` and `whatif` need a listener that stays up; for those, run `live.js` against
mqtt.cetools.org as below. Test `online.js` locally with `node online.js --broker localhost`.

To run the live listener on the shared broker:

```powershell
$env:MQTT_URL = "mqtt://mqtt.cetools.org:1883"
$env:MQTT_USERNAME = "..."; $env:MQTT_PASSWORD = "..."   # if your broker needs them
node live.js
```

and in Dabo's `.env` set `BROKER_ADDRESS=mqtt.cetools.org`. Set `FREQUENCY=5` there to keep the load
on the shared broker low. Never commit `.env` or passwords.

## Rules the router applies (for the report)

- Same walking speed for both people (1.2 m/s); lift +90 s, steps +20 s per flight (`config.js`).
- Step-free: no steps; a lift only if `in_service`. `unknown` counts as closed (GeoJSON metadata rule).
- Event zone `closed`: closed to everyone without a ticket. Flood `flooded`: riverside paths close,
  bridges stay open. Road closures: vehicles only, no effect on walking routes.
- Access gap = step-free time - standard time (the needle). Live delay = today vs a normal day.
