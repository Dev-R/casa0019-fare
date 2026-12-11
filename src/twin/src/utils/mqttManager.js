// Copied from the CASA0019 module materials (UCL CASA), workshop 7 example code (src/utils/mqttManager.js).
// One change, marked below, so the same file runs in Node and the browser.
import mqtt from "mqtt";
/**
* Creates an MQTT manager.
* onConnect() Called when the broker connection opens.
* onDisconnect() Called when the broker connection closes.
* onError(error) Called when an MQTT error occurs.
*/

export function createMQTTManager(
    brokerAddress,
    username,
    password,
    {
        onConnect,
        onDisconnect,
        onError
    } = {}
) {

// Select the WebSocket protocol that matches the page protocol.
// FARE / FAIR change: Node has no page, so it uses secure wss.
const WS_PROTOCOL = typeof location === "undefined" || location.protocol === "https:" ? "wss" : "ws";

// Use the authenticated broker ports only when
// username and password have been provided.
const authenticated = Boolean(username && password);

const PORT = authenticated ? (WS_PROTOCOL === "wss" ? "8091" : "8090") : (WS_PROTOCOL === "wss" ? "8081" : "8080");

// Build the complete MQTT broker URL using the address
// received from the mqttController.
// FARE / FAIR change: a local test broker (src/routing/router/broker.js) speaks plain ws on 8080;
// browsers allow ws://localhost from an https page.
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(brokerAddress);
const BROKER_URL = LOCAL ? `ws://${brokerAddress}:8080` : `${WS_PROTOCOL}://${brokerAddress}:${PORT}`;

const OPTIONS = {
    keepalive: 60,
    reconnectPeriod: 2000,
    connectTimeout: 30_000,
    clean: true,
    username,
    password
};

// Create the MQTT client and connect it to the broker.
const client = mqtt.connect(
    BROKER_URL,
    OPTIONS
);

// When the connection is established...
client.on("connect", () => {
    onConnect?.();
    console.log(
        `[MQTT] connected to ${BROKER_URL}`
    );
});

client.on("reconnect", () => {
    console.log("[MQTT] reconnecting...");
});

client.on("error", error => {
    onError?.(error);
    console.error("[MQTT] error", error);
});

client.on("close", () => {
    console.log("[MQTT] disconnected");
    onDisconnect?.();
});

/**
 * Subscribe to one or more MQTT topic filters.
 *
 * Example filter:
 * TOPIC/TO/SUBSCRIBE/../SENSOR
 *
 * The # wildcard subscribes to every child topic:
 * TOPIC/TO/SUBSCRIBE/../DEVICE/#
 *
 * When a message arrives, the callback receives:
 * onMessage(topic, payload)
 *
 * topic   -> The full MQTT topic that published the message
 * payload -> The message content converted to text
 **/
function subscribe(topicFilters, onMessage) {
    // Allow the function to receive either one topic filter
    // or an array.
    if (!Array.isArray(topicFilters)) {
        topicFilters = [topicFilters];
    }

    // Subscribe to each supplied topic filter
    topicFilters.forEach(filter => {
        const wildcard = `${filter}/#`;

        client.subscribe(wildcard, error => {
            if (error) {
                console.error("[MQTT] subscribe error", error);
            } else {
                console.log(`[MQTT] subscribed to ${wildcard}`);
            }
        });
    });

    // Handle every message received by the MQTT client
    const messageHandler = (
        topic,
        payload
    ) => {
        // Pass the full MQTT topic and payload
        // to the supplied callback
        onMessage(
            topic,
            payload.toString()
        );
    };

    // Register the message handler with the MQTT client
    client.on("message", messageHandler);

    // Return a function that stops receiving messages
    // from these topic filters
    return function unsubscribeController() {
        client.off("message", messageHandler);

        topicFilters.forEach(filter => {
            client.unsubscribe(`${filter}/#`);
        });
    };
}

function publish(topic, payload, options = {}) {
    if (!client.connected) {
        console.warn("[MQTT] publish failed - not connected");
        return;
    }

    client.publish(
        topic,
        typeof payload === "string"
            ? payload
            : JSON.stringify(payload),
        options,
        error => {
            if (error) {
                console.error("[MQTT] publish error", error);
            }
        }
    );
}

function disconnect() {
    if (client) {
        client.end(true);

        console.log("[MQTT] disconnected");
    }
}

    // Make the subscribe function available to the controller.
    return {
        subscribe,
        publish,
        disconnect
    };
}