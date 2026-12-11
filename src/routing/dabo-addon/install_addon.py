"""
Install the Fair Fares add-on into Dabo (safe to run twice).

    python install_addon.py ..\\dabo\\dabo

1. copies fairfares_generators.py next to Dabo's data_generator.py
2. adds two small hooks to data_generator.py (keeps a .bak copy)
3. builds device_template.json from ..\\data\\park.geojson (keeps a .bak copy)
"""
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
dabo = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "dabo", "dabo"))
gen = os.path.join(dabo, "data_generator.py")
if not os.path.exists(gen):
    sys.exit(f"data_generator.py not found in {dabo}. Pass the folder that contains main.py.")

shutil.copy(os.path.join(HERE, "fairfares_generators.py"), dabo)
print("copied fairfares_generators.py")

src = open(gen, encoding="utf-8").read()
if "fairfares_generators" in src:
    print("data_generator.py already hooked")
else:
    shutil.copy(gen, gen + ".bak")
    src = src.replace("import time\n", "import time\n\nimport fairfares_generators  # Fair Fares add-on\n", 1)
    hook = ("        elif sensor_type in fairfares_generators.TYPES:  # Fair Fares add-on\n"
            "            value = fairfares_generators.TYPES[sensor_type](hour, minute, device_id, sensor_info)\n\n"
            "        elif func:\n")
    if "        elif func:\n" not in src:
        sys.exit("Could not find 'elif func:' in data_generator.py; add the hook by hand (see README).")
    src = src.replace("        elif func:\n", hook, 1)
    open(gen, "w", encoding="utf-8").write(src)
    print("hooked data_generator.py (backup: data_generator.py.bak)")

tpl = os.path.join(dabo, "device_template.json")
if os.path.exists(tpl) and not os.path.exists(tpl + ".bak"):
    shutil.copy(tpl, tpl + ".bak")
park = os.path.join(HERE, "..", "data", "park.geojson")
subprocess.run([sys.executable, os.path.join(HERE, "make_dabo_template.py"), park, tpl], check=True)
print("done. Set MQTT_TOPIC=student/CASA0019/fare-fair/conditions in Dabo's .env, then run python main.py")
