# Lift bridge

Fetches TfL lift faults every 2 minutes and publishes them to `student/CASA0019/fare-fair/lifts` for the machine and the twin.

## Setup

Needs Node.js 18 or later (for the built-in `fetch`). Run everything in this folder.

1. Copy `.env.example` to `.env` and fill in the MQTT login (the same one the machine
   uses) and a free TfL app key from https://api-portal.tfl.gov.uk. `.env` is git-ignored.
2. `npm install`

## Run

| Command | Does |
|---------|------|
| `npm start` | Runs every 2 minutes |
| `npm run once` | Sends one message and stops |
| `npm run fault` | Fakes the park lift near the Stadium being out |
| `npm run station` | Fakes the Pudding Mill Lane DLR lift being out |
| `npm run closure` | Fakes a park closure notice |

Closure notices come from `closures.json`: a list of `{ "from", "to", "note" }` with
local times such as `"2026-12-17T09:00"`. TfL has no feed for park closures, so copy
them by hand from the park's visitor information. The file is read on every cycle, so
it can be edited while the bridge runs. The machine shows at most 48 characters.

Each fake (`fault`, `station`, `closure`) is a retained message, so it stays on the
broker until the next real message replaces it: run `npm run once` to clear it.

Run it on a network TfL accepts, such as a phone hotspot. TfL blocks requests from the
UCL network.

To run it on a Raspberry Pi at boot, see [PI_SETUP.md](PI_SETUP.md).

Without a laptop or Pi, the GitHub Action [`lift-bridge.yml`](../../.github/workflows/lift-bridge.yml)
runs `npm run once` every 15 minutes (the same rhythm as the park simulator), with `MQTT_USER`, `MQTT_PASS` and `TFL_APP_KEY` as
repository secrets. The machine and the twin treat lift data older than 3 hours as
OFFLINE.
