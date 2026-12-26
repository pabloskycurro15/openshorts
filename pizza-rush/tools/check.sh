#!/usr/bin/env bash
# Análisis estático con las definiciones reales de la API de Roblox.
set -e
cd "$(dirname "$0")/.."
mkdir -p .build
[ -f .build/globalTypes.d.luau ] || curl -sfL -o .build/globalTypes.d.luau https://raw.githubusercontent.com/JohnnyMorganz/luau-lsp/main/scripts/globalTypes.d.luau
rojo sourcemap default.project.json -o .build/sourcemap.json --include-non-scripts >/dev/null
luau-lsp analyze --definitions=.build/globalTypes.d.luau --sourcemap=.build/sourcemap.json --base-luaurc=.luaurc src
