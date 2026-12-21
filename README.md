# Copias de seguridad de CITYPULSE
Generadas a diario por `.github/workflows/citypulse-backup.yml` (rama main). El historial
de esta rama guarda todas las versiones: `git log -- backup/meta.json`.
Restaurar en una base de datos con todas las migraciones aplicadas:
`TARGET_DB_URL='postgresql://…' bash restore-json.sh backup`
