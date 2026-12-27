#!/bin/sh
# Todas las pruebas en paralelo. Uso: tests/all.sh [nombre...]
cd "$(dirname "$0")/.." || exit 1
out=$(mktemp -d)
[ $# -eq 0 ] && set -- $(ls tests/*.spec.luau | sed 's|tests/||; s|\.spec\.luau||')
rojo build default.project.json -o .build/base.rbxl >/dev/null || exit 1
# Una por núcleo: con más, las largas se quedan sin tiempo
printf '%s\n' "$@" | PIZZA_PREBUILT=1 xargs -P "$(nproc)" -I{} sh -c 'timeout 170 lune run tests/run.luau "{}" >"$0/{}" 2>&1; echo $? >"$0/{}.code"' "$out"
fail=0
for t in "$@"; do
	cat "$out/$t"
	[ "$(cat "$out/$t.code")" = 0 ] || { fail=1; echo ">>> FALLA $t"; }
done
exit $fail
