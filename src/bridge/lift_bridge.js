/**
 * lift_bridge.js
 *
 * Purpose:
 * Fetches TfL's live lift faults every 2 minutes, keeps only the stations
 * around the Olympic Park, and publishes the result to the CE lab MQTT broker.
 * The FARE / FAIR machine and the digital twin both subscribe to the same
 * topic, so one live message drives both.
 *
 * Functionality:
 * - GET https://api.tfl.gov.uk/Disruptions/Lifts/v2 (TFL_APP_KEY from .env).
 * - Keeps entries whose stationUniqueId is in WATCH, or whose message names
 *   a park station (backup, because TfL mixes HUB and NaPTAN ids).
 * - Publishes a small retained JSON message, so a board that connects later
 *   gets the latest state at once.
 * - --fault ID fakes a fault at that station (showcase / REPLAY demo).
 * - --once publishes one message and exits (for testing).
 *
 * Notes:
 * MQTT goes through the workshop utils (utils/mqttController.js), over
 * WebSocket (wss, port 8091 when logged in), the same way the twin connects.
 * Secrets: copy .env.example to .env in this folder and fill it in.
 * .env is git-ignored. Needs Node 18+ (built-in fetch) and: npm install
 * Payload stays under 256 bytes: PubSubClient's default buffer on the ESP32.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createMQTTController } from "./utils/mqttController.js";

const TFL_URL = "https://api.tfl.gov.uk/Disruptions/Lifts/v2";
const BROKER_ADDRESS = "mqtt.cetools.org";
const TOPIC = "student/CASA0019/fare-fair/lifts";
const EVERY_MS = 120_000;

// Station ids near the park. Check these against TfL StopPoint search
// before the showcase; the name match below covers any we missed.
const WATCH = {
    HUBSRA: "Stratford",
    "940GZZLUSTD": "Stratford",
    "940GZZDLSTD": "Stratford DLR",
    "940GZZDLSIT": "Stratford International",
    "940GZZDLPUD": "Pudding Mill Lane",
    "910GHACKNYW": "Hackney Wick",
    // Park lift on the step-free routes to the Aquatics Centre and the
    // Stadium. Not in TfL's feed: only --fault (or a future park feed) sets it.
    "osm:7756218340": "park lift near the London Stadium"
};
const NAMES = ["Stratford", "Pudding Mill", "Hackney Wick"];

/**
 * Minimal .env reader: KEY=value lines, # for comments.
 */
function loadEnv(file) {
    if (!fs.existsSync(file)) {
        return;
    }
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
        const match = line.match(/^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$/);
        if (match && !line.trim().startsWith("#") && !(match[1] in process.env)) {
            process.env[match[1]] = match[2];
        }
    }
}

/**
 * Fetch every lift fault in London and keep the ones near the park.
 */
async function fetchFaults() {
    // TfL refuses some unkeyed requests with 403; a free app key fixes it
    const key = process.env.TFL_APP_KEY;
    const url = key ? `${TFL_URL}?app_key=${encodeURIComponent(key)}` : TFL_URL;
    // An honest name for this script, so TfL can see what is calling
    const response = await fetch(url, {
        headers: { "User-Agent": "FareFairBridge/1.0 (UCL CASA0019 student project)" }
    });
    if (!response.ok) {
        // Say whether the key was sent and what TfL said, to tell a bad key
        // (TfL's own JSON error) from a block in front of TfL (an HTML page)
        const body = (await response.text()).replace(/\s+/g, " ").slice(0, 160);
        throw new Error(`TfL answered ${response.status} (key ${key ? "sent" : "missing"}): ${body}`);
    }
    const entries = await response.json();
    const nearby = entries
        .filter(entry =>
            entry.stationUniqueId in WATCH ||
            NAMES.some(name => (entry.message || "").includes(name))
        )
        .map(entry => ({ id: entry.stationUniqueId, msg: entry.message || "" }));

    return { total: entries.length, nearby };
}

/**
 * Build the small JSON message the ESP32 and the twin read.
 */
function buildPayload(source, nearby, total) {
    const payload = {
        t: Math.floor(Date.now() / 1000),
        src: source,                               // "tfl", "fake" or "error"
        out: nearby.map(n => n.id).slice(0, 4),    // station ids with a lift down
        n: nearby.length,
        all: total,                                // faults across London (sanity check)
        msg: nearby.length ? nearby[0].msg.slice(0, 100) : ""
    };
    let text = JSON.stringify(payload);
    while (Buffer.byteLength(text) > 250 && payload.msg) {
        payload.msg = payload.msg.slice(0, -10);
        text = JSON.stringify(payload);
    }
    return text;
}

/**
 * Fetch (or fake) the faults and publish one retained message.
 */
async function publishOnce(mqttController, faultAt) {
    let text;
    if (faultAt) {
        const name = WATCH[faultAt] || faultAt;
        text = buildPayload("fake", [{ id: faultAt, msg: `${name}: lift out of service (demo)` }], 0);
    } else {
        try {
            const { total, nearby } = await fetchFaults();
            text = buildPayload("tfl", nearby, total);
        } catch (error) {
            // Keep running; the machine shows OFFLINE
            console.warn("[Bridge] fetch failed:", error.message);
            text = buildPayload("error", [], 0);
        }
    }
    mqttController.publish(TOPIC, text, { qos: 1, retain: true });
}

function main() {
    const args = process.argv.slice(2);
    const once = args.includes("--once");
    const faultAt = args.includes("--fault") ? args[args.indexOf("--fault") + 1] : null;

    const here = path.dirname(fileURLToPath(import.meta.url));
    loadEnv(path.join(here, ".env"));

    const mqttController = createMQTTController({ autoConnect: false });

    mqttController.connect(
        BROKER_ADDRESS,
        process.env.MQTT_USER,
        process.env.MQTT_PASS,
        {
            onConnect: async () => {
                await publishOnce(mqttController, faultAt);
                if (once) {
                    // Give the publish a moment to leave before closing
                    setTimeout(() => {
                        mqttController.disconnect();
                        process.exit(0);
                    }, 1000);
                }
            },
            onError: error => console.error("[Bridge] MQTT error:", error.message)
        }
    );

    if (!once) {
        setInterval(() => publishOnce(mqttController, faultAt), EVERY_MS);
    }
}

main();
