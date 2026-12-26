#!/bin/sh
# Todas las pruebas en paralelo. Uso: tests/all.sh [nombre...]
cd "$(dirname "$0")/.." || exit 1
out=$(mktemp -d)
[ $# -eq 0 ] && set -- $(ls tests/*.spec.luau | sed 's|tests/||; s|\.spec\.luau||')
rojo build default.project.json -o .build/base.rbxl >/dev/null || exit 1
pids=""
for t in "$@"; do
	(PIZZA_PREBUILT=1 timeout 110 lune run tests/run.luau "$t" >"$out/$t" 2>&1; echo $? >"$out/$t.code") &
done
wait
fail=0
for t in "$@"; do
	cat "$out/$t"
	[ "$(cat "$out/$t.code")" = 0 ] || { fail=1; echo ">>> FALLA $t"; }
done
exit $fail
