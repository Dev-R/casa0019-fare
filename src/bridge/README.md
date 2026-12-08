# Lift bridge

Fetches TfL lift faults every 2 minutes and publishes them to `student/CASA0019/fare-fair/lifts` for the machine and the twin.

## Setup

1. Copy `.env.example` to `.env` and fill it in (git-ignored).
2. `npm install`

## Run

| Command | Does |
|---------|------|
| `npm start` | Runs every 2 minutes |
| `npm run once` | Sends one message and stops |
| `npm run fault` | Fakes the park lift near the Stadium being out |
| `npm run station` | Fakes the Pudding Mill Lane DLR lift being out |
| `npm run closure` | Fakes a park closure notice |

Closure notices come from `closures.json` (edit by hand).

Run it on a network TfL accepts, such as a phone hotspot. TfL blocks the UCL network.
