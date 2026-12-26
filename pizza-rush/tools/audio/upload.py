#!/usr/bin/env python3
"""Sube audio/*.ogg a tu cuenta de Roblox y rellena los `id` de AssetIds.luau.

  export ROBLOX_API_KEY=...            # Open Cloud, permiso "Assets: Read and Write"
  python3 tools/audio/upload.py --user 123456     (o --group 123456)
  python3 tools/audio/upload.py --user 123456 --dry   # enseña lo que haría, sin subir nada

La clave solo se lee del entorno: no se guarda ni se muestra. Se puede repetir: salta lo ya subido."""
import argparse, json, os, re, sys, time, urllib.error, urllib.request, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
IDS = ROOT / "src/ReplicatedStorage/Modules/Game/AssetIds.luau"
API = os.environ.get("ROBLOX_API", "https://apis.roblox.com") + "/assets/v1/"

def call(path, key, body=None, ctype=None):
    req = urllib.request.Request(API + path, data=body, headers={"x-api-key": key, **({"Content-Type": ctype} if ctype else {})})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=60) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429 or e.code >= 500: time.sleep(2 ** attempt * 2); continue
            sys.exit(f"Roblox respondió {e.code}: {e.read().decode(errors='replace')[:300]}")
    sys.exit("Roblox no responde; prueba más tarde (lo ya subido queda guardado)")

def upload(path, key, creator):
    meta = {"assetType": "Audio", "displayName": f"PizzaRush {path.stem}", "description": "Pizza Rush", "creationContext": {"creator": creator}}
    b = uuid.uuid4().hex
    body = (f'--{b}\r\nContent-Disposition: form-data; name="request"\r\nContent-Type: application/json\r\n\r\n{json.dumps(meta)}\r\n'
            f'--{b}\r\nContent-Disposition: form-data; name="fileContent"; filename="{path.name}"\r\nContent-Type: audio/ogg\r\n\r\n').encode() + path.read_bytes() + f"\r\n--{b}--\r\n".encode()
    op = call("assets", key, body, f"multipart/form-data; boundary={b}")
    for _ in range(40):
        if op.get("done"): break
        time.sleep(1.5); op = call(op["path"], key)
    asset = (op.get("response") or {}).get("assetId")
    if not asset: sys.exit(f"{path.name}: {op.get('error') or 'sin identificador'}")
    return asset

def main():
    ap = argparse.ArgumentParser(); g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--user"); g.add_argument("--group"); ap.add_argument("--dry", action="store_true")
    a = ap.parse_args(); key = os.environ.get("ROBLOX_API_KEY", "")
    if not key and not a.dry: sys.exit("Falta ROBLOX_API_KEY en el entorno")
    for path in sorted((ROOT / "audio").glob("*.ogg")):
        src = IDS.read_text(); row = re.compile(rf'(\n\t{path.stem} = {{ id = )"([^"]*)"'); m = row.search(src)
        if not m: print(f"{path.stem}: no está en AssetIds, se ignora"); continue
        if m[2]: print(f"{path.stem}: ya subido"); continue
        if a.dry: print(f"{path.stem}: se subiría ({path.stat().st_size // 1024} KB)"); continue
        asset = upload(path, key, {"userId": a.user} if a.user else {"groupId": a.group})
        IDS.write_text(row.sub(rf'\g<1>"rbxassetid://{asset}"', src)); print(f"{path.stem}: {asset}")

main()
