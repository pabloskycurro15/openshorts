# Asistente de voz

## Cómo funciona

1. Tocas el **núcleo** (el átomo de la pestaña central). No hay botón de micrófono: el propio núcleo es el botón. También puedes pulsar «Aa» y escribir.
2. El reconocimiento de voz del sistema (`expo-speech-recognition`) transcribe en tiempo real y se detiene solo al dejar de hablar. Puedes cancelar en cualquier momento.
3. El texto pasa al **motor del asistente**, que:
   - interpreta la orden con Gemini (si está configurado) o con el intérprete local;
   - consulta **solo datos reales** de la base de datos local ("¿qué tengo hoy?", "¿cuál es el siguiente?", "¿qué tengo vencido?", "busca dentista", "¿qué exámenes tengo?");
   - controla la app: "abre el calendario", "ve a los ajustes de notificaciones", "pon el modo claro", "quita el sonido", "pon el color rosa", "sincroniza". Los cambios de ajustes son reversibles y se aplican al momento;
   - para **crear**, muestra una vista previa (título, fecha, hora, repetición) con Guardar / Editar / Cancelar;
   - para **completar, borrar, mover o cambiar**, busca el recordatorio y **pide confirmación**. Si hay varios parecidos, te deja elegir;
   - si la hora es ambigua ("a las 5"), pregunta si es mañana o tarde.
4. El núcleo cambia de estado (escuchando: reacciona al volumen; procesando: gira en ámbar; respondiendo). La respuesta se muestra en la transcripción y, si lo activas, se lee en voz alta (`expo-speech`).

El asistente nunca inventa tareas. Si no encuentra algo, lo dice.

Ejemplos:

- "Recuérdame mañana a las 9 llamar al dentista"
- "Examen de matemáticas el viernes a las 10, prioridad alta"
- "Cada lunes y miércoles a las 7 ir al gimnasio"
- "¿Qué tengo hoy?" / "¿Cuál es mi próximo recordatorio?"
- "Marca como hecho comprar pan"
- "Mueve la reunión al jueves a las 12"
- "Organiza mi semana" (requiere Gemini y tu consentimiento)

## Por qué no hay palabra de activación ("Oye…") ni escucha permanente

Es una decisión deliberada:

- **Privacidad**: escuchar siempre implica mantener el micrófono abierto. Solo se escucha cuando pulsas el botón, y el sistema muestra el indicador de micrófono.
- **Restricciones del sistema**: Android exige un servicio en primer plano con notificación persistente para usar el micrófono en segundo plano, y Google Play revisa ese uso. iOS no permite a apps de terceros escuchar en segundo plano para una palabra de activación.
- **Batería**: la detección continua consume batería de forma notable.
- **Atajos del sistema**: integrar "Hey Siri" o Google Assistant (App Intents / App Actions) es posible, pero requiere código nativo adicional. Queda como mejora futura y no está implementado.

## Requisitos y limitaciones

- Necesita un **development build** o un APK. No funciona en Expo Go, porque `expo-speech-recognition` es un módulo nativo.
- Permisos: micrófono y, en iOS, reconocimiento de voz.
- En Android, el reconocimiento usa el servicio de Google del dispositivo. Según el modelo e idioma instalados puede requerir conexión. En iOS usa el reconocimiento de Apple.
- Idioma por defecto `es-ES` (configurable en Ajustes → Voz, junto con la velocidad y la voz de lectura).
