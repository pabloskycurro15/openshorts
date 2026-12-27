"""Genera tools/lib/Restricted.luau: propiedades que un script del juego no puede escribir.

Uso: python3 tools/restricted.py API-Dump.json
(https://github.com/MaximumADHD/Roblox-Client-Tracker, rama roblox)
"""
import json, sys

# El emulador escribe estas él mismo al simular asientos y sonidos
INTERNAL = {("Humanoid", "SeatPart"), ("Seat", "Occupant"), ("VehicleSeat", "Occupant"), ("Sound", "IsPlaying"), ("Player", "UserId")}
PRIVATE = {"PluginOrOpenCloud", "InternalTest", "AssetManagement"}

out = ["-- Generado por tools/restricted.py a partir de la API oficial. No editar.", "return {"]
for c in json.load(open(sys.argv[1]))["Classes"]:
    names = []
    for m in c["Members"]:
        if m["MemberType"] != "Property" or not m["Name"].isidentifier() or (c["Name"], m["Name"]) in INTERNAL:
            continue
        tags = m.get("Tags") or []
        caps = m.get("Capabilities") or {}
        write = caps.get("Write", []) if isinstance(caps, dict) else caps
        if m["Security"]["Write"] != "None" or "ReadOnly" in tags or "NotScriptable" in tags or PRIVATE & set(write):
            names.append(m["Name"])
    if names and c["Name"].isidentifier():
        out.append(f"\t{c['Name']} = {{ " + ", ".join(f'["{n}"] = true' for n in sorted(names)) + " },")
out.append("}")
open("tools/lib/Restricted.luau", "w").write("\n".join(out) + "\n")
