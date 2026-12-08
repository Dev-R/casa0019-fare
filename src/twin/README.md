# FARE / FAIR digital twin

A 3D map of Queen Elizabeth Olympic Park that mirrors the ticket machine:
the shortest and the step-free route from Pudding Mill Lane to each venue,
turn-by-turn directions, a What If switch for the park lift, and the
machine's live state over MQTT.

Built like the CASA0019 workshops: Vite, plain JavaScript modules and
Babylon.js, with helpers in `src/utils/`.

## Run

    npm install
    npm run dev          # local page with live reload
    npm run build        # writes the page to ../../docs/twin for GitHub Pages
    npm run fetch-data   # rebuilds public/data/routes.json from OpenStreetMap

## Files

- `index.html`, `src/index.js`, `src/style.css`: the page and the scene.
- `src/utils/mapManager.js`: ground map, venue buildings, machine pin, lift.
- `src/utils/routeManager.js`: draws the two routes and the current step.
- `src/utils/guideManager.js`: directions, the walking dot, reading aloud.
- `src/utils/locationManager.js`: the visitor's own position (stays in the browser).
- `src/utils/panelManager.js`: the HTML panel.
- `src/utils/mqttController.js`, `mqttManager.js`: copied from workshop 07.
- `scripts/fetchRoutes.js`: gets routes (Valhalla) and outlines (OpenStreetMap).

## MQTT

The twin only listens, without a login, to `student/CASA0019/fare-fair/#`
on `mqtt.cetools.org`: `machine` (venue and result), `lifts` (lift bridge),
`online` and `ticket`. No password is stored in this page.

## Links

`?v=stadium` opens the twin at a venue (aquatics, stadium, orbit, velopark,
copperbox). The QR code on a ticket uses this.

Map data © OpenStreetMap contributors (ODbL). Base map © CARTO.
