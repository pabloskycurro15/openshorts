#!/usr/bin/env python3
"""Genera TheCurroCats.rbxlx (archivo de lugar de Roblox Studio) a partir de src/.

Uso:  python3 build_place.py
Despues abre TheCurroCats.rbxlx con Roblox Studio y pulsa Play.
"""
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "src")

LAYOUT = [
    ("Workspace", []),
    ("Lighting", []),
    ("ReplicatedStorage", [
        ("ModuleScript", "CurroConfig", "ReplicatedStorage/CurroConfig.lua"),
        ("ModuleScript", "CatBuilder", "ReplicatedStorage/CatBuilder.lua"),
        ("ModuleScript", "CarBuilder", "ReplicatedStorage/CarBuilder.lua"),
        ("ModuleScript", "AnimalBuilder", "ReplicatedStorage/AnimalBuilder.lua"),
        ("ModuleScript", "HouseConfig", "ReplicatedStorage/HouseConfig.lua"),
        ("ModuleScript", "StoryConfig", "ReplicatedStorage/StoryConfig.lua"),
        ("ModuleScript", "FurnitureBuilder", "ReplicatedStorage/FurnitureBuilder.lua"),
        ("ModuleScript", "HouseBuilder", "ReplicatedStorage/HouseBuilder.lua"),
    ]),
    ("ServerScriptService", [
        ("ModuleScript", "WorldBuilder", "ServerScriptService/WorldBuilder.lua"),
        ("ModuleScript", "HouseService", "ServerScriptService/HouseService.lua"),
        ("ModuleScript", "StoryService", "ServerScriptService/StoryService.lua"),
        ("ModuleScript", "PetService", "ServerScriptService/PetService.lua"),
        ("Script", "GameServer", "ServerScriptService/GameServer.server.lua"),
    ]),
    ("StarterPlayer", "STARTER"),
]

ref = 0


def next_ref():
    global ref
    ref += 1
    return "RBX%08X" % ref


def cdata(text):
    return "<![CDATA[" + text.replace("]]>", "]]]]><![CDATA[>") + "]]>"


def script_item(cls, name, path, indent):
    with open(os.path.join(SRC, path), encoding="utf-8") as f:
        source = f.read()
    pad = "\t" * indent
    return (
        f'{pad}<Item class="{cls}" referent="{next_ref()}">\n'
        f"{pad}\t<Properties>\n"
        f'{pad}\t\t<string name="Name">{name}</string>\n'
        f'{pad}\t\t<ProtectedString name="Source">{cdata(source)}</ProtectedString>\n'
        f"{pad}\t</Properties>\n"
        f"{pad}</Item>\n"
    )


# Propiedades extra por servicio:
#  - Lighting en modo Future (luces y sombras mas bonitas, estilo cartoon brillante)
#  - Workspace sin streaming (los interiores de las casas estan lejos, en el cielo)
EXTRA_PROPS = {
    "Lighting": '<token name="Technology">4</token>',
    "Workspace": '<bool name="StreamingEnabled">false</bool>',
}


def container(cls, children_xml, indent=1, name=None):
    pad = "\t" * indent
    extra = EXTRA_PROPS.get(cls)
    extra_xml = f"{pad}\t\t{extra}\n" if extra else ""
    return (
        f'{pad}<Item class="{cls}" referent="{next_ref()}">\n'
        f"{pad}\t<Properties>\n"
        f'{pad}\t\t<string name="Name">{name or cls}</string>\n'
        f"{extra_xml}"
        f"{pad}\t</Properties>\n"
        f"{children_xml}"
        f"{pad}</Item>\n"
    )


def main():
    out = [
        '<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" '
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
        'xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">\n',
        "\t<External>null</External>\n\t<External>nil</External>\n",
    ]
    for cls, children in LAYOUT:
        if children == "STARTER":
            inner = script_item("LocalScript", "CurroClient", "StarterPlayerScripts/CurroClient.client.lua", 3)
            inner += script_item("LocalScript", "CurroHouses", "StarterPlayerScripts/CurroHouses.client.lua", 3)
            inner += script_item("LocalScript", "CurroExtra", "StarterPlayerScripts/CurroExtra.client.lua", 3)
            sps = container("StarterPlayerScripts", inner, 2)
            out.append(container("StarterPlayer", sps, 1))
            continue
        inner = "".join(script_item(c, n, p, 2) for c, n, p in children)
        out.append(container(cls, inner, 1))
    out.append("</roblox>\n")
    dest = os.path.join(ROOT, "TheCurroCats.rbxlx")
    with open(dest, "w", encoding="utf-8") as f:
        f.write("".join(out))
    print("Generado:", dest)


if __name__ == "__main__":
    main()
