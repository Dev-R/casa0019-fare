// Local MQTT broker, for when mosquitto isn't installed.
//   TCP on 1883 (Dabo, live.js) and WebSocket on 8080 (the twin in a browser).
//   node broker.js          (add -v to log every publish)
import { createServer } from 'node:net';
import aedesModule from 'aedes';
import { WebSocketServer, createWebSocketStream } from 'ws';

const aedes = (aedesModule.default ?? aedesModule)();
const verbose = process.argv.includes('-v');
const PORT = Number(process.env.BROKER_PORT ?? 1883);
const WS_PORT = Number(process.env.BROKER_WS_PORT ?? 8080);

aedes.on('client', c => console.log('client connected:', c.id));
aedes.on('clientDisconnect', c => console.log('client left:', c.id));
if (verbose) aedes.on('publish', (p, c) => c && console.log(p.topic, p.payload.toString().slice(0, 120)));

createServer(aedes.handle).listen(PORT, () => console.log(`MQTT broker listening on localhost:${PORT}`));

new WebSocketServer({ port: WS_PORT }).on('connection', ws => aedes.handle(createWebSocketStream(ws)));
console.log(`MQTT over WebSocket on ws://localhost:${WS_PORT}`);
