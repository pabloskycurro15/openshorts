# JARVIS

Asistente personal inteligente multimodal: núcleo local seguro, voz, memoria, agentes,
conectores, automatizaciones y control autorizado del ordenador, con clientes de
escritorio (Windows 11), iOS y PWA.

> **Estado actual: versión 1.0.0 — las 12 fases completadas.** Núcleo seguro, interfaz holográfica, varios
> cerebros con repartidor, voz local con «Jarvis», control del equipo, app de escritorio, memoria, multiagente,
> conectores (Google con YouTube, Spotify, WhatsApp, Telegram, GitHub, Netlify, OpenShorts, Vinted, Adobe Express),
> estudio de vídeo, automatizaciones, iPhone/PWA, copias cifradas y vigilancia. Qué está verificado y qué falta
> por conectar con tus cuentas: [VALIDATION.md](VALIDATION.md). Uso: [MANUAL.md](MANUAL.md). Mac: [MAC.md](MAC.md).
> Este documento solo describe lo que existe y está probado.

## Qué funciona hoy

- Núcleo `@jarvis/core` (Node 22 + TypeScript) con:
  - Registro de módulos con dependencias, orden topológico y aislamiento de fallos.
  - Bus de eventos tipado.
  - Motor de permisos de mínimo privilegio (concesiones por ámbito, confirmaciones, sin escalada).
  - Registro de herramientas: validación de argumentos, permisos, cola de aprobaciones y auditoría.
  - Auditoría de solo inserción con cadena de hashes verificable.
  - Modo emergencia (bloquea toda operación con efectos).
  - API REST + WebSocket de eventos, protegida por token local.
  - Herramienta real `system.info` (SO, CPU, memoria).
- Contratos compartidos `@jarvis/shared` (zod) para todos los clientes.
- Interfaz `@jarvis/web` (React 19 + Vite + Tailwind 4), naranja y azul oscuro:
  - Núcleo visual animado (Canvas) con 8 estados, conectado en tiempo real al núcleo.
  - Navegación con las 15 secciones. Operativas con datos reales: Inicio, Monitor, Seguridad
    (confirmaciones, permisos, emergencia, verificación), Historial, Notificaciones, Laboratorio,
    Centro de comandos y Configuración (apariencia). El resto indica claramente su fase.
  - Diseño adaptable (escritorio y móvil), respeta «reducir movimiento», pausa animaciones en segundo plano.
- Cerebro IA (Fase 3):
  - Conversación con Claude Opus 5.5 (Sonnet 5.5 y Haiku 5.5 seleccionables) con respuestas en streaming.
  - Uso de herramientas a través del sistema de permisos: JARVIS pide confirmación en el propio chat
    (Aprobar / Aprobar siempre / Denegar).
  - Clave API guardada cifrada (AES-256-GCM); ninguna ruta de la API la devuelve.
  - Control de gasto: coste por respuesta, gasto del mes, aviso al 80 % y bloqueo al 100 % del límite (5 $ por defecto).
  - Conversaciones persistentes; cancelación; el modo emergencia corta cualquier respuesta en curso.
- Voz (Fase 4):
  - Micrófono al pulsar (indicador rojo, quién procesa el audio, cada activación auditada).
  - Respuestas habladas frase a frase mientras se generan, en español de España (voz grave por defecto).
  - Interrupción (micrófono, Detener o Esc), manos libres, modo discreto, lectura de avisos importantes.
  - Ajustes de voz, velocidad, tono y volumen. ElevenLabs preparado (de pago, desactivado por defecto).
- Control del equipo (Fase 5A), siempre dentro de listas blancas que defines tú:
  - Archivos en carpetas autorizadas (leer, crear, modificar con copia, mover, borrar a la papelera de JARVIS).
  - Aplicaciones autorizadas (abrir/cerrar), navegador (abrir webs), comandos predefinidos sin shell.
  - Procesos y uso real de CPU; ventanas (listar, traer al frente, minimizar — solo Windows).
- App de escritorio (Electron): núcleo integrado, conexión automática, clave maestra protegida con DPAPI,
  bandeja del sistema, Ctrl+Alt+J, inicio con Windows, ventana aislada.
- Sin módulos nativos: SQLite integrado de Node (se instala en Windows sin herramientas de compilación).
- Voz 100 % local (Fase 5B): Whisper en tu equipo (el audio no sale) y palabra de activación «Jarvis».
- Varios cerebros con repartidor automático (0.7): Gemini gratis para lo sencillo, GPT-6.1 Terra para lo
  intermedio, Claude Opus para lo complejo y Claude para las acciones; respaldo automático si uno falla.
- Memoria (Fase 6): 8 categorías, origen, fecha, confianza, relaciones; búsqueda híbrida (palabras, fragmentos con
  errores y significado con un modelo local); sugerencias que confirmas tú; recuerdos personales solo si lo pides.
- Multiagente (Fase 7): un coordinador reparte objetivos entre 8 agentes especializados, cada uno con sus
  herramientas e identidad de permisos; Centro de tareas en directo y panel de Agentes.
- Búsqueda web con Claude preparada y **desactivada** hasta que el usuario la active (tiene coste).
- **JARVIS 2.0** (diciembre de 2026):
  - Mi cerebro: perfil, empresa, proyectos, clientes, cuentas y objetivos, con historial, búsqueda, mapa y chat sin gastar IA.
  - Bloqueo con PIN, huella o cara; la palmada solo despierta la pantalla de desbloqueo.
  - Ocho agentes nuevos (Monitor, Recuperación, Planificación, Finanzas, Informes, Constructor, Visión y Conocimiento) y
    cinco niveles de permiso por agente.
- Más de 500 pruebas automatizadas (ver [TESTING.md](TESTING.md)).

## Instalar la app de escritorio en Windows 11

1. Instala **Node.js 22.13 o superior** (https://nodejs.org, versión LTS) y **Git** (https://git-scm.com).
2. En PowerShell:
   ```powershell
   git clone https://github.com/pabloskycurro15/openshorts.git
   cd openshorts
   git checkout claude/busy-ride-kbyp5a
   cd jarvis
   npm install
   npm run dist:win
   ```
3. Ejecuta `jarvis\apps\desktop\release\JARVIS-Setup-2.0.0.exe`. Windows SmartScreen avisará de que el
   instalador no está firmado: «Más información» → «Ejecutar de todas formas» (firmarlo requiere un certificado de pago).

Para probar sin instalar: `npm run desktop` (desde `jarvis/`).

## Activar el cerebro

En **Configuración → Cerebro IA** pega las claves que tengas (basta con una; cada una se verifica sola, sin coste):

| Proveedor | Dónde | Coste |
|---|---|---|
| Google Gemini | https://aistudio.google.com/apikey | Gratis con límite diario (Google puede usar esos datos) |
| OpenAI (GPT-6.1 Terra) | https://platform.openai.com/api-keys | Prepago; 1 $ / 5 $ por millón de tokens |
| Anthropic (Claude) | https://platform.claude.com/settings/keys | Prepago; Haiku 0,10 $ / 0,50 $ · Sonnet 2 $ / 10 $ · Opus 4 $ / 20 $ |

Desactiva siempre la recarga automática. Con «Automático», JARVIS reparte las tareas según su dificultad.

## Inicio rápido

```bash
cd jarvis
npm install
cp .env.example .env        # opcional
npm run dev                 # núcleo en http://127.0.0.1:7777
npm run dev:web             # interfaz en http://127.0.0.1:5180 (en otra terminal)
npm run desktop             # o bien: la app de escritorio (incluye núcleo e interfaz)
npm run check               # tipos + lint + pruebas
```

El token de acceso se genera en `.data/auth-token` en el primer arranque. La interfaz lo pide
la primera vez (pégalo en la pantalla de vinculación). También sirve para la API:

```bash
curl -H "Authorization: Bearer $(cat .data/auth-token)" http://127.0.0.1:7777/api/health
```

## Documentación

| Documento | Contenido |
|---|---|
| [MANUAL.md](MANUAL.md) | Cómo usar JARVIS |
| [SERVIDOR.md](SERVIDOR.md) | Tener JARVIS encendido 24 horas en un servidor |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Arquitectura, módulos, API y modelo de datos |
| [DECISIONS.md](DECISIONS.md) | Decisiones técnicas justificadas (ADR) |
| [REQUIREMENTS.md](REQUIREMENTS.md) | Requisitos, limitaciones de plataforma y costes |
| [SECURITY.md](SECURITY.md) | Modelo de seguridad y permisos |
| [ROADMAP.md](ROADMAP.md) | Fases y criterios de aceptación |
| [PROGRESS.md](PROGRESS.md) | Registro de tareas y progreso |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Convenciones y cómo crear módulos/herramientas |
| [TESTING.md](TESTING.md) | Estrategia y resultados reales de pruebas |
| [CHANGELOG.md](CHANGELOG.md) | Historial de cambios |
