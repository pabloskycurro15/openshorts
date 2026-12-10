# Recordatorios IA

App móvil de recordatorios (Android e iOS) con creación manual, por voz y en lenguaje natural, notificaciones del sistema que funcionan con la app cerrada, calendario mensual y semanal, organizador con Gemini y una integración preparada para JARVIS. Cada persona **crea una cuenta** (solo nombre y número); las cuentas y la copia de los recordatorios viven en la base de datos de **Netlify**, y la app sigue funcionando sin conexión con SQLite en el dispositivo.

Hecha con **Expo SDK 58**, React Native 0.88, TypeScript estricto, expo-router y SQLite.

## Funciones

- **Recordatorios**: título, notas, fecha, hora, categoría (estudio, examen, deberes, cita, evento, hábito, diario, otra, más categorías propias), prioridad (baja, media, alta, urgente) y repetición (diaria, semanal por días, mensual, cada N, hasta una fecha).
- **Diseño «Órbita»**: fondo espacial con estrellas en paralaje, nebulosas y estrellas fugaces; verde fósforo y ámbar; tipografías Space Grotesk y JetBrains Mono; barra de pestañas flotante con indicador animado; animaciones escalonadas en todas las listas. Respeta «Reducir movimiento».
- **Cuentas**: bienvenida espacial obligatoria; nombre + número (mínimo 6 cifras). Ver [docs/NETLIFY_DATABASE.md](docs/NETLIFY_DATABASE.md).
- **Inicio**: «Buenas tardes, *tu nombre*.», planeta con anillos, próximos 7 días, hoy (con la marca «ahora» y lo que quedó pendiente) y esta semana. Sin estadísticas.
- **PWA**: la web se instala en el móvil, pide permiso de notificaciones al abrirla y recibe avisos push con la app cerrada.
- **Calendario**: vista mensual y semanal, puntos por categoría, deslizar para cambiar de periodo, crear desde un día.
- **Notificaciones**: con sonido y vibración, canales de Android, acciones "Completar" y "Posponer 10 min", alarmas exactas, reprogramación tras reiniciar y diagnóstico. Ver [docs/NOTIFICACIONES.md](docs/NOTIFICACIONES.md).
- **Núcleo** (asistente tipo JARVIS): un átomo de energía en el espacio; **se toca el núcleo para hablar** (o se escribe). Tiene acceso a toda la app: crea, busca, mueve, completa y borra recordatorios (con confirmación), abre cualquier pantalla, cambia tema, color, sonido y vibración, y sincroniza. Su «cerebro» es Gemini si lo configuras; sin Gemini usa un intérprete local. Ver [docs/VOZ.md](docs/VOZ.md).
- **Gemini (opcional)**: lenguaje natural y organizador que **sugiere** sin modificar nada sin tu permiso. Ver [docs/GEMINI.md](docs/GEMINI.md).
- **Copia en tu cuenta**: Netlify Database (Postgres) mediante funciones de Netlify; se puede desactivar.
- **JARVIS (futuro)**: conector HTTP versionado, desactivado por defecto. Ver [docs/JARVIS_API.md](docs/JARVIS_API.md).
- **Funciones avanzadas** (ver [docs/FUNCIONES_AVANZADAS.md](docs/FUNCIONES_AVANZADAS.md)): reorganizar el día con comparación antes/después y aprobación, subtareas (con propuesta de la IA), memoria editable, perfiles (Personal, Trabajo, Estudios, Familia, Viajes) con objetivos y estadísticas, modo viaje, escáner de JPG/PNG/PDF, importador CSV/JSON/ICS con duplicados, paleta de comandos `Ctrl/⌘+K` y atajos configurables, predicción de sobrecarga, «¿qué hago primero?», automatizaciones con historial y copias de seguridad verificadas con SHA-256. Barra lateral en escritorio y Centro de control.
- **Ajustes**: tema claro, oscuro o del sistema, color de acento, sonido, vibración, modo alarma, permisos, Gemini, voz (idioma, velocidad, voz), zona horaria, JARVIS, exportar e importar, y acerca de. En español.

Arquitectura: [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Requisitos

- Node.js 20 o superior (los tests usan `node:sqlite`, que requiere Node 22.5 o superior)
- Para compilar: una cuenta gratuita de Expo/EAS (compilación en la nube), **o** Android Studio (Android) / Xcode en macOS (iOS) para compilar en local.

> ⚠️ **No funciona en Expo Go.** Usa módulos nativos (reconocimiento de voz, alarmas exactas, tareas en segundo plano), así que necesita un *development build* o un APK.

## Instalación

```bash
cd reminders-app
npm install
cp .env.example .env      # opcional; no pongas secretos ahí
```

## Ejecutar

### Opción 1: APK en la nube con EAS (sin Android Studio)

```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview      # genera un APK instalable
```

Descarga el APK desde el enlace que muestra EAS e instálalo en el teléfono. La primera vez, `eas build` te pedirá crear el proyecto en tu cuenta (añade `extra.eas.projectId` a `app.json`).

Para desarrollar con recarga en caliente:

```bash
eas build -p android --profile development  # instala este APK una vez
npm start                                   # y abre la app: se conecta al servidor Metro
```

### Opción 2: compilación local

```bash
npx expo run:android      # requiere Android SDK y un dispositivo o emulador
npx expo run:ios          # requiere macOS + Xcode
```

Las carpetas `android/` e `ios/` se generan automáticamente (Continuous Native Generation) y no se versionan.

### Opción 3: versión web (Netlify), limitada

```bash
npx expo export --platform web --output-dir dist   # genera la web estática en dist/
```

`netlify.toml` ya está preparado (directorio base `reminders-app`, publica `dist`). `public/_headers` añade las cabeceras COOP/COEP que necesita SQLite en el navegador.

Limitaciones de la versión web:

- Avisos con la app cerrada: solo con la web **instalada** y el permiso concedido (push desde Netlify, hasta ~1 minuto de retraso). En iPhone requiere iOS 16.4+ y añadirla a la pantalla de inicio.
- No hay alarmas exactas ni ajustes de batería.
- La clave de Gemini se guarda en el almacenamiento local del navegador, que es menos seguro que el Keychain o el Keystore del móvil. En la web se recomienda el modo Proxy.
- El dictado por voz depende del navegador (funciona en Chrome y Edge).
- Los datos locales viven en ese navegador; la copia en tu cuenta los recupera al volver a entrar.

Para usarla de verdad como app de recordatorios, instala el APK (opciones 1 y 2).

### iOS en un iPhone real

Requiere una cuenta de Apple Developer (para `eas build -p ios`) o Xcode con un equipo de firma personal.

## Calidad

```bash
npm test             # 136 tests (Jest): fechas, recurrencias, servicio, notificaciones, IA, intérprete local, órdenes de la app, cuentas, sincronización, JARVIS, copias
npm run typecheck    # TypeScript estricto
npm run lint         # ESLint (expo lint)
npm run doctor       # expo-doctor
```

Los tests se ejecutan con `TZ=Europe/Madrid` para cubrir los cambios de hora.

## Variables de entorno

| Archivo | Variable | Uso |
|---|---|---|
| `.env` (app) | `EXPO_PUBLIC_GEMINI_PROXY_URL` | URL por defecto del proxy (opcional) |
| | `EXPO_PUBLIC_GEMINI_MODEL` | Modelo por defecto (opcional) |
| | `EXPO_PUBLIC_JARVIS_URL` | URL por defecto de JARVIS (opcional) |
| | `EXPO_PUBLIC_SYNC_URL` | URL del sitio de Netlify para sincronizar (opcional) |
| Netlify (variables del sitio) | `GEMINI_API_KEY` | Clave de Gemini (**secreta**, solo en Netlify) |
| | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Avisos push de la PWA (ya configuradas) |
| | `GEMINI_MODEL`, `AI_HOURLY_LIMIT`, `PROXY_ACCESS_TOKEN`, `VAPID_SUBJECT` | Opcionales |
| | `NETLIFY_DB_URL` | La pone Netlify al crear la base de datos; no se toca |
| `server/.env` (proxy) | `GEMINI_API_KEY` | Clave de Gemini (**secreta**, solo en el servidor) |
| | `PROXY_ACCESS_TOKEN` | Token que la app envía al proxy |
| | `GEMINI_MODEL`, `PORT`, `HOST`, `RATE_LIMIT_PER_MINUTE` | Opcionales |

Las variables `EXPO_PUBLIC_*` **son públicas**: se incrustan en el paquete de la app. Las claves se introducen dentro de la app y se guardan en el almacenamiento seguro (Keychain/Keystore), o se quedan en el servidor proxy. El repositorio no contiene ninguna clave.

## Privacidad

- Cuenta con nombre y número; el número se guarda solo como hash scrypt. Los recordatorios se copian a la base de datos de **tu** sitio de Netlify (desactivable en Ajustes → Cuenta) y puedes borrar la cuenta con todo su contenido.
- La copia de seguridad (JSON) incluye recordatorios, completados y ajustes visuales; **no** incluye claves, tokens ni la URL de JARVIS.
- Gemini solo recibe lo indicado en [docs/GEMINI.md](docs/GEMINI.md). JARVIS solo recibe datos si lo activas.

## Estado del proyecto

### Hecho y verificado aquí

- Toda la app (pantallas, servicio, base de datos, notificaciones, asistente, voz, IA, JARVIS, copias de seguridad).
- 170 tests unitarios en verde (incluida una simulación de dos dispositivos sincronizando), `tsc` sin errores, ESLint sin avisos y `expo-doctor` 20/20.
- Configuración nativa validada con `expo prebuild`: el manifiesto de Android contiene los permisos y el receptor de reinicio.
- Paquetes JavaScript de Android e iOS generados correctamente con `expo export`.
- Proxy de Gemini probado en local: salud, autenticación, validación y llamada real a Google (rechazada con una clave de prueba, como debe ser).

### No verificado (no había dispositivo ni SDK de Android en el entorno)

- Compilación del APK y pruebas en un teléfono real: entrega de notificaciones con la app cerrada, tras reiniciar y en modo Doze; reconocimiento de voz; selector de fecha nativo. **Recomendado**: probar en al menos un Android con la checklist de [docs/NOTIFICACIONES.md](docs/NOTIFICACIONES.md).

### Necesita configuración externa

| Qué | Dónde |
|---|---|
| Clave de Gemini **o** desplegar el proxy | <https://aistudio.google.com/apikey> · [docs/GEMINI.md](docs/GEMINI.md) |
| Cuenta de Expo/EAS para compilar el APK | <https://expo.dev/signup> |
| Cuenta de Apple Developer para iPhone | <https://developer.apple.com> |
| Base de datos de Netlify: se crea al desplegar; requiere plan con créditos y quitar la protección por contraseña del sitio para que la app móvil llegue a la API | [docs/NETLIFY_DATABASE.md](docs/NETLIFY_DATABASE.md) |
| Servidor JARVIS (no existe todavía) | [docs/JARVIS_API.md](docs/JARVIS_API.md) |
| Iconos y pantalla de carga propios (ahora son los de la plantilla de Expo) | `assets/` |

### No implementado (a propósito o como mejora futura)

- Palabra de activación y escucha permanente (ver motivos en [docs/VOZ.md](docs/VOZ.md)); atajos de Siri o Google Assistant.
- Notificaciones push desde un servidor (JARVIS solo se comunica con la app abierta).
- Widgets. Sincronización en tiempo real (la sincronización es por petición: al abrir, tras cada cambio o a mano).
- Otros idiomas de interfaz (todo está en español; el idioma de voz sí es configurable).
