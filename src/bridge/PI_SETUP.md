# Run the lift bridge on a Raspberry Pi

The bridge only needs Node and a network TfL accepts, so it can run on a Pi instead
of a laptop. `fare-fair-bridge.service` starts it at boot and restarts it if it stops.
On the Pi:

```sh
sudo apt install -y nodejs npm   # Node 18 or later: check with node -v
git clone https://github.com/Dev-R/casa0019-fare.git
cd casa0019-fare/src/bridge
npm install
cp .env.example .env && nano .env   # same values as on the laptop
npm run once                        # expect "src tfl" in the log
sudo cp fare-fair-bridge.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now fare-fair-bridge
journalctl -u fare-fair-bridge -f   # live log; Ctrl+C to leave
```

If your user is not `pi` or you cloned somewhere else, edit `User` and the two paths
in the service file first. `which node` gives the Node path if it is not `/usr/bin/node`.

The same network rule applies: a Pi on the UCL network gets the same TfL block, so put
it on a home network or a hotspot. Only one bridge should run at a time.
