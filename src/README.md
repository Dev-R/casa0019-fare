# Source

| Folder | What it is |
|--------|------------|
| `fare_machine/` | ESP32-S3 firmware for the ticket machine |
| `bridge/` | Node script that sends TfL lift faults to MQTT |
| `twin/` | Digital twin and AR view (Vite + Babylon.js) |
| `sim/` | Park simulator: synthetic park lifts, Blue Badge bays, buggy and event closures, published to MQTT |
| `routing/` | Park routing engine (Node), park GeoJSON, and the DaBo add-on (Python) it was built with |

All of them meet on the MQTT broker `mqtt.cetools.org`, under `student/CASA0019/fare-fair/`.
