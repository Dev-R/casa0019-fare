# FARE / FAIR digital twin

A 3D map of Queen Elizabeth Olympic Park that mirrors the ticket machine:
the shortest and the step-free route from Pudding Mill Lane to each venue,
turn-by-turn directions, a What If switch for the park lift, and the
machine's live state over MQTT.

Built with Vite (dev server and bundler), plain JavaScript modules and
Babylon.js (3D engine), with one helper module per job in `src/utils/`.

## Run

Needs Node.js (the GitHub Action builds with Node 22). Run these in this folder:

    npm install
    npm run dev          # local page with live reload
    npm run build        # writes the page to ../../docs/twin for GitHub Pages
    npm run fetch-data   # rebuilds public/data/routes.json from OpenStreetMap

`fetch-data` asks the public Valhalla and OpenStreetMap servers again, so the
distances can change. The same distances are typed by hand into
`src/fare_machine/fare_machine.ino`, `docs/index.html` and the main README:
update them too.

## Files

- `index.html`, `src/index.js`, `src/style.css`: the page and the scene.
- `src/utils/mapManager.js`: ground map, venue buildings, machine pin, lift.
- `src/utils/routeManager.js`: draws the two routes and the current step.
- `src/utils/guideManager.js`: directions, the walking dot, reading aloud.
- `src/utils/locationManager.js`: the visitor's own position (stays in the browser).
- `src/utils/panelManager.js`: the HTML panel.
- `src/utils/geoManager.js`: latitude and longitude to scene metres, map tiles, route shapes.
- `src/utils/focusManager.js`: smooth camera moves.
- `src/utils/labelManager.js`: text labels that face the camera.
- `src/utils/mqttController.js`, `mqttManager.js`: a small MQTT client wrapper,
  copied from the CASA0019 module materials (UCL CASA), workshop 7.
- `scripts/fetchRoutes.js`: gets routes (Valhalla) and outlines (OpenStreetMap).

## AR view

`ar.html` uses image tracking from 8th Wall (the `@8thwall/engine-binary` and
`@8thwall/xrextras` packages, copied into the build by `vite.config.js`),
adapted from the CASA0019 workshop 7 example code (UCL CASA). Point a
phone at the picture printed on the ticket (`public/targets/fare-fair-ticket.jpg`,
the same image as `src/fare_machine/ar_target.h`): a small model of the park
appears on it with the ticket's route, and lift faults live over MQTT. Opened
without `?v=`, it follows the machine's dial instead. The + and - buttons resize the model.

- `src/ar.js`, `src/ar.css`: the page.
- `src/utils/arScene.js`, `arPipeline.js`, `arContent.js`: scene, tracking, park model.
- `src/utils/imageTargets.js`: loads `public/targets/image-targets.json` (copied
  unchanged from the workshop 7 code).

The AR view has not been tested on a phone yet.

The camera needs https: `npm run dev` serves https with a self-signed
certificate (accept the browser warning), and GitHub Pages is https already.

## MQTT

The twin only listens, without a login, to `student/CASA0019/fare-fair/#`
on `mqtt.cetools.org`: `machine` (venue and result), `lifts` (lift bridge),
`online` and `ticket`. No password is stored in this page.

## Links

`?v=stadium` opens the twin at a venue (aquatics, stadium, orbit, velopark,
copperbox), with "Follow the ticket machine" switched off. The QR code on a
ticket uses the same `?v=` but opens the leaflet page (`docs/index.html`),
not the twin.

Map data and base map © OpenStreetMap contributors (ODbL).
