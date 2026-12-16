# Source

| Folder | What it is |
|--------|------------|
| `fare_machine/` | ESP32-S3 firmware for the ticket machine |
| `bridge/` | Node script that sends TfL lift faults to MQTT |
| `twin/` | Digital twin and AR view (Vite + Babylon.js) |
| `sim/` | Park simulator: synthetic lift, event and access data (GitHub Action) |

All three meet on the MQTT broker `mqtt.cetools.org`, under `student/CASA0019/fare-fair/`.
