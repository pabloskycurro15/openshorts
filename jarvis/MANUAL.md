# Manual de JARVIS

## 1. Instalar y abrir
- **Windows:** ejecuta `JARVIS-Setup-x.y.z.exe` (o descomprime la versión portátil y abre `JARVIS.exe`). Al no
  estar firmado, Windows puede avisar: «Más información» → «Ejecutar de todas formas». JARVIS queda en la bandeja
  del sistema; **Ctrl+Alt+J** lo muestra.
- **Mac:** descomprime `JARVIS-x.y.z-Mac-arm64.zip` y arrastra JARVIS a Aplicaciones. Como no está firmado, la primera
  vez abre Terminal y escribe `xattr -cr /Applications/JARVIS.app`. Se muestra con **⌘⌥J**.
- **iPhone:** ver [IPHONE.md](IPHONE.md).

## 2. Primeros pasos
1. **Configuración → Cerebro:** pega una clave de IA. Gemini es gratis (aistudio.google.com/apikey). Deja el modo
   «Automático»: reparte cada tarea al modelo más barato que la resuelva bien. Fija el límite de gasto mensual.
2. **Archivos y proyectos:** autoriza las carpetas con las que JARVIS puede trabajar (solo lectura o escritura).
3. **Configuración → Copias de seguridad:** define una frase y activa la copia diaria.
4. Habla («Jarvis…») o escribe en **Inicio** o **Conversación**.

## 3. Qué puede hacer
| Pídele… | Cómo lo hace |
|---|---|
| «Resúmeme el correo de hoy» / «¿Qué tengo mañana?» | Gmail y Calendar (conector Google) |
| «Pon música para concentrarme» | Spotify |
| «Crea un Short con estas fotos y súbelo a YouTube como privado» | Estudio de vídeo (FFmpeg) + YouTube |
| «Diseña una miniatura» | Conectores → Adobe Express → Abrir editor (lo diseñas tú; se guarda en tu carpeta) |
| «Mira si me han escrito en Vinted» | Vinted (experimental) o avisos por correo |
| «Busca bares en Nerja sin web y prepara una propuesta» | Centro de tareas: varios agentes |
| «Cada mañana a las 8 mándame un resumen por Telegram» | JARVIS lo propone en Automatizaciones; tú lo activas |
| «Abre Spotify», «Cierra el Bloc de notas», «¿Cuánta CPU uso?» | Control del equipo (lista blanca) |
| «Recuerda que mi cliente X prefiere llamadas» | Memoria |
| Llamar al número de JARVIS y hablarle | Conectores → Llamadas (con dirección pública y PIN) → «Recibir mis llamadas» |
| «Llámame a las 7:15 con los buenos días» | Automatizaciones → «Buenos días por teléfono» (conector Llamadas, Twilio) |
| Usar IA sin Internet y sin que tus datos salgan del equipo | Configuración → Cerebro → IA local (Ollama) |
| «¿Qué tiempo hace en Nerja?» | El tiempo (Open-Meteo, gratis) |

### Agentes PF
Pídeselo a JARVIS con tus palabras: «prepara una campaña para…», «busca el contacto de estos negocios», «hazme la maqueta
de una web». Él elige al agente, le da el encargo y te trae el resultado. En **Agentes → Agentes PF** ves a los 14 y,
con «Abrir panel», entras en cada uno para revisar y aprobar.

La primera vez, en esa misma pantalla:
1. Pon tu clave de aprobación (una para todos). La del adulto responsable solo hace falta para enviar correos.
2. Rellena los datos de tu agencia y tus precios.
3. Si quieres negocios de CityPulse, actívalo en Conectores. Para enviar correos de verdad, pon ahí tu clave de Resend;
   mientras tanto los envíos son simulados.

**¿Hay que contratar una IA para cada agente?** No. Cada uno puede usar un modelo distinto, pero basta
una clave por empresa: la misma sirve para JARVIS y para todos.
1. Crea la clave en platform.claude.com, platform.openai.com o aistudio.google.com. Una suscripción de Claude, ChatGPT o
   Gemini no vale: la clave de API va aparte y se paga por uso (la de Google tiene un nivel gratis).
2. Pégala en **Agentes → Agentes PF → IA de los agentes**, o en Configuración → Cerebro IA: es el mismo sitio.
3. Marca «Dejar que los agentes usen IA» y pulsa «Usar el reparto recomendado», o elige tú el modelo de cada uno.
4. Pon el tope al mes y guarda. Si tu Gemini es de pago, marca «Mi Gemini es de pago» para que cuente en el gasto.
Sin IA también trabajan, con reglas y plantillas. Con Gemini gratis, Google puede usar los datos que reciba.

### Casa 3D
Abre **Casa 3D** en el menú. Cada agente tiene su sala. Tócala para ver en qué se basa, qué está haciendo y qué hizo lo
último, y para encargarle algo con un formulario corto. También puedes pedírselo a JARVIS debajo de la casa.
- La sala se enciende mientras el agente trabaja. Si nadie trabaja, nada se mueve.
- Las cartas que cruzan los pasillos son encargos, consultas y avisos reales entre agentes.
- La sala de detrás es CityPulse. Conéctalo en Conectores y podrás buscar negocios desde ella.
- Arrastra para girar; usa los botones para acercar, alejar o ver toda la casa.
- Lo que sale en «Lo que está pasando» empieza de cero cada vez que abres JARVIS.

### Mi cerebro
Ábrelo en el menú. La primera vez, pulsa «Importar» y elige tu archivo. Después, díselo en la conversación o por Telegram:

| Para… | Di… |
|---|---|
| Guardar | «Recuerda que prefiero reuniones por la tarde», «Guarda esta idea para mi empresa: …» |
| Cambiar | «Recuerda que ahora cobro 200 € por una web»: te enseña lo anterior y pregunta |
| Consultar | «¿Cuáles son mis proyectos pendientes?», «¿Qué te dije sobre … hace dos semanas?», «¿Qué sabes sobre mí?» |
| Borrar | «Olvida lo de …»: te enseña qué va a borrar y pregunta |

Exportar, borrar todo y ver quién ha leído tus datos: Mi cerebro → Resumen → Mis datos.

### Bloqueo y palmada
1. Seguridad y permisos → «Crear PIN». Apúntalo: hace falta para cambiarlo.
2. «Registrar este dispositivo» para entrar con Touch ID, huella o cara.
3. Si quieres, activa la palmada y pulsa «Probar». Dos palmadas encienden la pantalla de desbloqueo; después te identificas.

### Piloto automático
1. Abre **Piloto automático**, escribe un objetivo («Conseguir dos clientes nuevos al mes») y pulsa «Encender».
2. JARVIS lo repasa a la hora que elijas y te propone tareas. Tú pulsas «Encargar» o «Descartar».
3. En Ajustes puedes dejar que encargue él algunas. Enviar, publicar, gastar o borrar te lo seguirá preguntando.
4. «Pausar todo» detiene el piloto y las automatizaciones.

### Telegram
1. Crea un bot con @BotFather, pega su token en Conectores → Telegram y actívalo.
2. Escríbele algo y autoriza tu chat en esa misma tarjeta.
3. Háblale o mándale notas de voz (necesita FFmpeg). Órdenes: `/status`, `/agents`, `/models`, `/tasks`, `/schedule`,
   `/report`, `/autopilot`, `/pause`, `/resume` y `/help`.
4. Cuando algo necesita permiso, llega con botones. En lo crítico hay que pulsar dos veces.

### JARVIS siempre encendido
Con el PC apagado, JARVIS no funciona. Para tenerlo 24 horas hace falta un servidor: ver [SERVIDOR.md](SERVIDOR.md).

### Jarvis Home (la casa)
1. Abre **Hogar**, crea el PIN de adulto, revisa los permisos y pulsa «Activar con PIN». Si olvidas el PIN no se puede recuperar.
2. Necesitas una IA local (Ollama) o de pago. Con Gemini gratis, tendrías que permitirlo en Hogar → Ajustes.
3. Añade personas, despensa y recetas. Los menús salen de tus recetas y los precios, de los que tú apuntes.
4. Para luces, clima o cerraduras: Conectores → Home Assistant (dirección, token y dispositivos permitidos).
5. Pide, por ejemplo: «Organiza las compras y comidas de esta semana».

JARVIS no compra ni paga: prepara la lista y apunta los gastos.

## 4. Seguridad: lo que conviene saber
- Todo lo que tenga efectos (enviar, publicar, borrar, instalar) **te pide confirmación**; lo crítico, siempre.
- **Modo emergencia** (Seguridad y permisos): corta todo al instante. Se activa solo ante actividad sospechosa.
- Cada agente, automatización y dispositivo tiene **sus propios permisos**; puedes revocarlos en Seguridad.
- Las claves se guardan **cifradas** en tu PC; nunca salen por la API ni se suben a ningún sitio.
- **Historial:** todo queda en un registro de auditoría que no se puede alterar sin que se note.

## 5. Mantenimiento
- **Configuración → Diagnóstico:** 14 comprobaciones; «Copiar informe» no incluye claves.
- **Restaurar una copia:** Copias → Restaurar → reinicia JARVIS. Para otro PC, copia el `.jarvisbak` a la carpeta
  de copias y usa tu frase.
- **Actualizaciones:** Diagnóstico → «Buscar actualizaciones».

## 6. Costes
JARVIS no contrata nada por su cuenta. Lo único que puede costar dinero: la IA de pago (con tu límite mensual),
ElevenLabs (desactivado), Spotify Premium (tuyo), y opcionalmente Apple Developer o un certificado de firma.
