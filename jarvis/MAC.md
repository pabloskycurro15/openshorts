# JARVIS en Mac (Apple Silicon: M1…M5)

La versión de Mac es la misma app que la de Windows, con lo propio de macOS: claves en el **Llavero**, icono en
la **barra de menús**, atajo **⌘⌥J**, control de ventanas con AppleScript y programas con **Homebrew**.

## 1. Conseguir la app
La fabrica GitHub con cada cambio (gratis, el repositorio es público):
1. En github.com/pabloskycurro15/openshorts → pestaña **Actions** → última ejecución de **JARVIS** → al final, en
   **Artifacts**, descarga **JARVIS-Mac** (hay que haber iniciado sesión en GitHub; dura 30 días).
2. Descomprime hasta ver **JARVIS** y arrástralo a **Aplicaciones**.

## 2. Abrirla la primera vez
La app no está firmada con una cuenta de Apple (cuesta 99 $/año y no se ha contratado), así que macOS la bloquea:
- Abre **Terminal**, pega esto, pulsa Intro y abre JARVIS con normalidad:
  `xattr -cr /Applications/JARVIS.app`
- Alternativa: intenta abrirla y ve a **Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente**.
- Permisos que pedirá (acepta los que vayas a usar): **Micrófono** (hablarle), **Accesibilidad** y
  **Automatización** (Ajustes del Sistema → Privacidad y seguridad), solo si quieres que maneje ventanas y apps.

## 3. Pasar todo desde el PC (5 minutos)
En el **PC**, antes de cambiar:
1. JARVIS → Configuración → Copias de seguridad → marca «Incluir la sesión de WhatsApp» → **Hacer una copia
   ahora**.
2. Copia el archivo `.jarvisbak` (la carpeta aparece en ese panel) a un USB o a tu nube.

En el **Mac**:
1. Abre JARVIS una vez y ciérralo (crea sus carpetas).
2. JARVIS → Configuración → Copias de seguridad: ahí verás la **carpeta de copias**; pon dentro el `.jarvisbak`.
3. Pulsa **Restaurar** en esa copia, escribe tu **frase** y reinicia JARVIS.
   Vuelven conversaciones, memoria, automatizaciones, claves (cifradas), dispositivos y WhatsApp.
4. Vuelve a autorizar las **carpetas** con rutas de Mac (`/Users/tú/...`) en Archivos y proyectos: las de
   Windows (`C:\...`) no existen en el Mac.

## 4. Que funcione siempre (buenos días a las 7:15, WhatsApp…)
- Menú de JARVIS en la barra de menús → **Abrir al iniciar sesión** y **Mantener el equipo despierto** (activado
  por defecto en Mac).
- **Un portátil con la tapa cerrada se duerme** y JARVIS se para. Opciones:
  - Dejarlo enchufado y abierto por la noche (o con monitor externo, en modo «tapa cerrada»).
  - Un servidor pequeño, encendido 24 h (tiene coste): ver [SERVIDOR.md](SERVIDOR.md).

## 5. Lo que cambia respecto a Windows
| | Windows | Mac |
|---|---|---|
| Atajo para mostrarlo | Ctrl+Alt+J | ⌘⌥J |
| Dónde vive | Bandeja junto al reloj | Barra de menús (arriba) |
| Claves cifradas con | DPAPI | Llavero |
| Abrir una app autorizada | `notepad.exe` | comando `open`, argumentos `-a` y `Safari` |
| Cerrar una app | por proceso (`notepad.exe`) | por nombre (`Safari`), cierre ordenado |
| Ventanas | todas | una por aplicación (traer al frente, minimizar) |
| Instalar FFmpeg, VLC, OBS… | winget | Homebrew (brew.sh, gratis) |
| Llamadas (Twilio + Tailscale) | igual | igual (`tailscale funnel` desde Terminal) |

## 6. IA local en el M5
Con Apple Silicon, los modelos locales van rápidos. Instala Ollama (ollama.com/download o
`brew install ollama`), descarga uno (`ollama pull qwen3:14b` si tienes 24 GB de RAM o más; `qwen3:8b` si
tienes 16 GB) y elígelo en Configuración → Cerebro → IA local. Lo sensible irá a él y no saldrá del Mac.

## 7. Bonus: la app nativa de iPhone
Con el Mac ya puedes compilarla (necesitas Xcode, gratis en la App Store):
```bash
cd jarvis && npm install && npm run ios:sync && npm run open -w @jarvis/mobile
```
En Xcode elige tu iPhone y pulsa ▶. Con tu Apple ID gratuito dura 7 días (luego se vuelve a instalar igual).

## Estado
Probado con un macOS **simulado** (AppleScript, Homebrew, rutas de Mac). La app se fabrica y firma en Linux porque GitHub
no suele tener Macs libres; el mismo paquete arranca bien en Linux. **Falta abrirla en un Mac real.** Si algo falla, una
captura y se arregla.
