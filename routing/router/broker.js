// Local MQTT broker, for when mosquitto isn't installed.
//   TCP on 1883 (Dabo, live.js) and WebSocket on 8080 (the twin in a browser).
//   node broker.js          (add -v to log every publish)
import { createServer, connect } from 'node:net';
import aedesModule from 'aedes';
import { WebSocketServer, createWebSocketStream } from 'ws';

const aedes = (aedesModule.default ?? aedesModule)();
const verbose = process.argv.includes('-v');
const PORT = Number(process.env.BROKER_PORT ?? 1883);
const WS_PORT = Number(process.env.BROKER_WS_PORT ?? 8080);

aedes.on('client', c => console.log('client connected:', c.id));
aedes.on('clientDisconnect', c => console.log('client left:', c.id));
if (verbose) aedes.on('publish', (p, c) => c && console.log(p.topic, p.payload.toString().slice(0, 120)));

// Windows lets this broker listen on 0.0.0.0:1883 even when another broker (often the Mosquitto
// service) already holds 127.0.0.1:1883. Then "localhost" clients (simulator, live.js, Dabo) talk to
// that other broker while the twin's WebSocket talks to this one, and the twin gets nothing.
// So refuse to start if anything already answers on localhost.
const taken = host => new Promise(done => {
  const s = connect({ host, port: PORT }, () => { s.destroy(); done(true); });
  s.on('error', () => done(false));
  s.setTimeout(1000, () => { s.destroy(); done(false); });
});
if ((await taken('127.0.0.1')) || (await taken('::1'))) {
  console.error(`Another MQTT broker is already running on localhost:${PORT} (on Windows usually the`);
  console.error('Mosquitto service). Stop it first, in an admin PowerShell:  Stop-Service mosquitto');
  console.error('and  Set-Service mosquitto -StartupType Manual  so it does not start again at boot.');
  process.exit(1);
}

createServer(aedes.handle).listen(PORT, () => console.log(`MQTT broker listening on localhost:${PORT}`));

new WebSocketServer({ port: WS_PORT }).on('connection', ws => aedes.handle(createWebSocketStream(ws)));
console.log(`MQTT over WebSocket on ws://localhost:${WS_PORT}`);
