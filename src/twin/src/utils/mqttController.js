// Copied unchanged from the CASA0019 module materials (UCL CASA), workshop 7 example code (src/utils/mqttController.js).
import { createMQTTManager } from "./mqttManager.js";

/**
 * Creates an MQTT controller.
 *
 * @param {Object} config
 * @param {string} [config.brokerAddress]
 * MQTT broker hostname or IP.
 *
 * @param {string} [config.username]
 * MQTT username.
 *
 * @param {string} [config.password]
 * MQTT password.
 *
 * @param {boolean} [config.autoConnect=true]
 * If true, the controller connects immediately.
 * If false, a connection must be established
 * via connect().
 *
 * @example
 * // Auto-connect (current behaviour)
 * const mqttController = createMQTTController({
 *     brokerAddress: "example.broker.org"
 * });
 *
 * @example
 * // Manual connection from UI
 * const mqttController = createMQTTController({
 *     autoConnect: false
 * });
 *
 * @example
 * createMQTTController({
 * brokerAddress: "mqtt.example.com",
 * topics: [
 * "BUILDING/FLOOR1/TEMPERATURE",
 * "BUILDING/FLOOR1/HUMIDITY"
 * ]
 * });
 */
export function createMQTTController({
    brokerAddress,
    username,
    password,
    autoConnect = true
} = {}) {

    let mqttManager = null;
    let unsubscribe = null;

    // Optional automatic connection
    if (autoConnect && brokerAddress) {
        mqttManager = createMQTTManager(
            brokerAddress,
            username,
            password
        )
    }

    /**
     * Create a new MQTT connection.
     */
    function connect(
        brokerAddress,
        username,
        password,
        callbacks={}
    ) {

        if (mqttManager) {
            mqttManager.disconnect();
        }

        mqttManager = createMQTTManager(
            brokerAddress,
            username,
            password,
            callbacks
        );
        console.log(`[MQTT Controller] Connecting to ${brokerAddress}`);
    }

       function isConnected() {
    return mqttManager !== null;
}

    /**
     * Disconnect from the broker.
     */
    function disconnect() {

        if (unsubscribe) {
            unsubscribe();
            unsubscribe = null;
        }
        mqttManager?.disconnect();
        mqttManager = null;

        console.log("[MQTT Controller] Disconnected");
    }

    /**
     * Subscribe to a topic filter.
     */
    function subscribeToTopic(
        topic,
        onMessage
    ) {

        if (!mqttManager) {
            console.warn("[MQTT Controller] Not connected");
            return;
        }

        if (unsubscribe) {
            unsubscribe();
        }

        unsubscribe = mqttManager.subscribe(
            topic,
            (topic, payload) => {

                console.log(`[MQTT MESSAGE] From: ${topic} | Payload: ${payload}`);

                onMessage?.(
                    topic,
                    payload
                );
            }
        );
    }

    /**
     * Publish a message.
     */
    function publish(
        topic,
        payload,
        options = {}
    ) {
        console.log(
            "[MQTT Controller Publisher] Publishing",
            topic,
            payload
            );

        if (!mqttManager) {
            console.warn("[MQTT Controller Publisher] Not connected");
            return;
        }

        mqttManager.publish(
            topic,
            payload,
            options
        );
    }

    /**
     * Remove the current subscription.
     */
    function clearSubscription() {

        if (unsubscribe) {

            unsubscribe();

            unsubscribe = null;

            console.log("[MQTT Controller] Unsubscribed");
        }
    }

    return {
        connect,
        disconnect,
        subscribeToTopic,
        publish,
        clearSubscription,
        isConnected,
        destroy: disconnect
    };
}