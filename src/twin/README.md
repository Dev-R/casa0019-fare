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
    npm run directions   # rewrites the ticket directions, ../fare_machine/directions.h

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
- `scripts/makeDirections.js`: turns the step-free directions into the ticket's `directions.h`.

## AR view

`ar.html` uses image tracking from 8th Wall (the `@8thwall/engine-binary` and
`@8thwall/xrextras` packages, copied into the build by `vite.config.js`),
adapted from the CASA0019 workshop 7 example code (UCL CASA). Point a
phone at the picture printed on the ticket (`public/targets/fare-fair-ticket.jpg`,
the same image as `src/fare_machine/ar_target.h`): a small model of the park
lays a flat map of the walk on it. Opened without `?v=`, it follows the machine's
dial instead.

What it shows:

- the shortest (orange) and step-free (blue) routes, a dark dot for the visitor and a
  green dot at the venue;
- dark red diamonds where the shortest route has stairs or an escalator;
- two runners that leave together at the same pace, so the step-free one arrives later
  by the extra distance;
- walking times in the map key (60 m a minute), a scale bar and a north arrow;
- a street map of just the area on the card, from OpenStreetMap tiles (the Map button,
  or `?map=0`, switches to plain paper with flat venue outlines);
- lift faults and park events live over MQTT (`?event=1` shows a match day).

Buttons: - and + resize, the speaker reads the result aloud (Web Speech API), Map turns
the street map on or off. Gestures: drag sideways to turn the map, up and down to tilt
it, pinch to resize, double-tap to reset; these correct a map that tracking leaves a
little off the paper.

Why it is flat: on a 5 cm picture, 3D buildings and floating labels drifted off the
paper as the phone moved, and the whole-park map turned to blur. A flat map of only the
walk, drawn as sharp as the screen allows, stays readable. The picture itself is a dense
grid of small squares, because the tracker locks on to many sharp corners.

- `src/ar.js`, `src/ar.css`: the page.
- `src/utils/arScene.js`, `arPipeline.js`, `arContent.js`: scene, tracking, the map
  on the card (routes, dots, runners, stairs, scale bar).
- `src/utils/arMapManager.js`: draws the street map tiles for the area on the card.
- `src/utils/imageTargets.js`: loads `public/targets/image-targets.json` (copied
  unchanged from the workshop 7 code).

`PICTURE_FIT` in `arPipeline.js` widens the model if the card does not cover the printed
picture, set by eye.

The camera needs https: `npm run dev` serves https with a self-signed
certificate (accept the browser warning), and GitHub Pages is https already.

To test on a phone without deploying, put the computer and the phone on the same
network (a phone hotspot works; some campus networks block one device reaching
another), run `npx vite --host` in this folder, and scan the QR code it prints. Then
add `ar.html?v=stadium` to the address.

## MQTT

The twin only listens, without a login, to `student/CASA0019/fare-fair/#`
on `mqtt.cetools.org`: `machine` (venue and result), `lifts` (lift bridge),
`online` and `ticket`. No password is stored in this page.

## Links

`?v=stadium` opens the twin at a venue (aquatics, stadium, orbit, velopark,
copperbox), with "Follow the ticket machine" switched off. The QR code on a
ticket uses this link (`TWIN_URL` in the firmware), and the twin's AR button
keeps the venue.

Map data and base map © OpenStreetMap contributors (ODbL).
