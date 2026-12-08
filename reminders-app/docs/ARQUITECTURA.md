# Arquitectura

```
src/
├── app/                 Pantallas (expo-router: rutas = archivos)
│   ├── (tabs)/          Inicio · Agenda · Núcleo (asistente) · Ajustes
│   ├── reminder/[id]    Editor (crear / editar), modal
│   └── settings/        Subpantallas de ajustes
├── domain/              Lógica pura, sin dependencias de React Native
│   ├── types.ts         Modelo: Reminder, Recurrence, Occurrence…
│   ├── dates.ts         Fechas locales YYYY-MM-DD / HH:mm, aritmética segura ante DST
│   ├── recurrence.ts    Apariciones: diaria / semanal (días) / mensual, intervalo, fin
│   ├── validation.ts    Validación de entradas (también para IA y JARVIS)
│   └── catalog.ts       Categorías y prioridades (etiquetas, colores, iconos)
├── data/                Persistencia local
│   ├── SqlDatabase.ts   Interfaz SQL + migraciones (PRAGMA user_version)
│   ├── ReminderRepository.ts
│   ├── expoSqlite.ts    Adaptador expo-sqlite (en tests: node:sqlite)
│   ├── settings.ts      Ajustes + valores por defecto
│   ├── secrets.ts       expo-secure-store (claves y tokens)
│   └── backup*.ts       Exportar / importar JSON
├── services/
│   ├── ReminderService.ts   API interna única: la usan UI, asistente y JARVIS
│   ├── notifications/       Planificador puro + sincronización + adaptador Expo
│   ├── SyncService.ts       Sincronización opcional con Netlify Database (last-write-wins)
│   └── backgroundSync.ts    Tarea en segundo plano (re-sincroniza avisos)
├── ai/
│   ├── GeminiClient.ts      Transportes: directo (clave en el dispositivo) y proxy
│   ├── prompts.ts           Prompts del sistema
│   ├── dateResolver.ts      Resuelve las expresiones de fecha de la IA en local
│   ├── commands.ts          Valida la salida de la IA + consultas locales sin IA
│   ├── localParser.ts       Crear recordatorios sin IA ("recuérdame mañana a las 9…")
│   ├── organizer.ts         Organizador (datos mínimos, validación de sugerencias)
│   └── AssistantEngine.ts   Conversación: intención → vista previa → confirmación
├── voice/speech.ts          STT (expo-speech-recognition) y TTS (expo-speech)
├── integrations/jarvis/     Protocolo v1, conector HTTP, ejecutor de órdenes
├── state/                   Contenedor de dependencias + contexto React
├── ui/                      Tema «Órbita», animaciones (motion.tsx: Starfield, Reveal…),
│                            Core (núcleo atómico), OrbitTabBar y componentes
└── utils/                   Errores tipados (mensajes en español), formato

netlify/
├── database/migrations/     SQL de Postgres (Netlify los aplica al desplegar)
└── functions/               /api/v1/sync · /api/v1/generate (proxy Gemini) · /api/health
```

## Principios

1. **Una sola API interna.** `ReminderService` expone `getReminders`, `getTodayTasks`, `getNextReminder`, `createReminder`, `updateReminder`, `completeReminder`, `deleteReminder` y más. La interfaz, el asistente de voz y JARVIS usan exactamente estas funciones, así que lo que hace la IA es lo mismo que hace un toque en pantalla.
2. **La IA propone, el usuario decide.** `AssistantEngine` convierte cada intención de modificación en una `PendingAction` que exige confirmación explícita. Gemini no devuelve fechas absolutas sino expresiones (`weekday`, `relative_days`…) que `dateResolver` calcula con el reloj y la zona horaria locales. Toda salida de la IA se valida (`validation.ts`) antes de mostrarse.
3. **Datos mínimos hacia fuera.** Las consultas se responden en local. A Gemini solo va la frase del usuario o, en el organizador, un resumen anonimizado de 7 días (ver `docs/GEMINI.md`).
4. **Notificaciones deterministas.** `planner.ts` es una función pura: recordatorios + fecha actual → lista de avisos deseados con identificadores estables. `reconcile()` calcula qué cancelar y qué programar. Esto se prueba sin dispositivo.
5. **Fechas de pared.** Se guarda `YYYY-MM-DD` + `HH:mm` locales, no instantes UTC. Un recordatorio "a las 9" sigue siendo a las 9 tras un cambio de hora. La aritmética de días usa números de día UTC para evitar errores por DST.
6. **Recurrencias.** Cada recordatorio guarda `startDate` (ancla) y `date` (aparición pendiente actual). Completar una aparición avanza `date` a la siguiente (nunca a una pasada) y registra la aparición en `completions`. Los meses cortos ajustan al último día (31 → 30/28).
7. **Inyección de dependencias.** `state/container.ts` monta todo. Los tests sustituyen SQLite por `node:sqlite`, el reloj por `FakeClock` y las notificaciones por `FakeGateway`.

## Flujo: "Recuérdame el viernes a las 5 llamar a Ana"

1. STT → texto → `AssistantEngine.handle()`.
2. Con Gemini: `COMMAND_SYSTEM_PROMPT` + hora actual → JSON `{intent:"create", date:{kind:"weekday", weekday:5}, time:"05:00", ambiguousTime:true…}`. Sin Gemini: `interpretLocally()`.
3. `interpretCommand()` valida y resuelve la fecha en local. Como "a las 5" es ambiguo, se pregunta "¿05:00 o 17:00?".
4. Se muestra una vista previa con Guardar / Editar / Cancelar.
5. Guardar → `ReminderService.createReminder()` → SQLite → evento → `NotificationSync.sync()` → aviso programado. Si JARVIS está activo, también se envía el evento `reminder.created`.

## Base de datos (SQLite, `recordatorios.db`)

- `reminders(id, title, notes, category, priority, start_date, date, time, recurrence JSON, status, completed_at, created_at, updated_at)`
- `completions(reminder_id, occurrence_date, completed_at)`, con UNIQUE en (reminder_id, occurrence_date)
- `kv(key, value JSON)`: ajustes, cola de JARVIS, id de dispositivo

Las migraciones se encadenan por `PRAGMA user_version`.
