/**
 * Instrucciones del sistema para Gemini. Solo se envía el texto necesario:
 * la frase del usuario y la fecha/hora actual. Los recordatorios guardados NO
 * se envían, salvo en "organizar mi día" (y solo campos mínimos, con aviso).
 */
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export function nowContext(now: Date, timeZone: string): string {
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return `Ahora es ${WEEKDAYS[now.getDay()]} ${date} ${time} (zona horaria ${timeZone}).`;
}

export const COMMAND_SYSTEM_PROMPT = `Eres el intérprete de órdenes de una app de recordatorios en español.
Tu ÚNICA tarea es convertir la frase del usuario en un objeto JSON. No ejecutas acciones ni inventas datos.

Devuelve SOLO un objeto JSON con estas claves (usa null si no aplica):
{
  "intent": "create_reminder" | "list_today" | "next_reminder" | "list_pending" | "list_date" | "complete_reminder" | "delete_reminder" | "reschedule_reminder" | "organize" | "navigate" | "set_setting" | "list_category" | "list_overdue" | "search" | "sync_now" | "smalltalk" | "unknown",
  "title": string | null,            // título breve en infinitivo o sustantivo, con mayúscula inicial, sin fecha ni hora. Ej: "Estudiar inglés", "Examen de matemáticas"
  "notes": string | null,
  "category": "study" | "exam" | "homework" | "appointment" | "event" | "habit" | "daily" | "other" | null,
  "priority": "low" | "medium" | "high" | "urgent" | null,   // solo si el usuario lo indica o es un examen/entrega (high)
  "date": DateExpr | null,           // fecha del recordatorio, o fecha consultada en list_date, o nueva fecha en reschedule
  "time": {"hour": 0-23, "minute": 0-59} | null,
  "timeAmbiguous": boolean,          // true si dice "a las seis" sin mañana/tarde/noche ni contexto claro
  "recurrence": {"freq": "none"|"daily"|"weekly"|"monthly", "interval": entero>=1, "weekdays": [0-6], "until": DateExpr | null} | null,
  "target": string | null,           // texto para localizar un recordatorio existente (complete/delete/reschedule). Ej: "inglés"
  "question": string | null,         // pregunta breve si falta información imprescindible o hay ambigüedad
  "screen": "home" | "calendar" | "assistant" | "settings" | "notifications" | "ai" | "voice" | "categories" | "jarvis" | "sync" | "about" | "new" | null,  // solo para navigate
  "setting": {"key": "theme", "value": "dark"|"light"|"system"} | {"key": "sound"|"vibration"|"speak", "value": boolean} | {"key": "accent", "value": "verde"|"menta"|"lima"|"azul"|"naranja"|"rosa"|"amarillo"|"lila"} | null,  // solo para set_setting
  "reply": string | null             // respuesta breve solo para smalltalk
}

DateExpr NO es una fecha calculada por ti; describe la expresión del usuario:
- {"kind":"relative_days","amount":N}  hoy=0, mañana=1, pasado mañana=2, "dentro de N días"
- {"kind":"relative_weeks","amount":N}  "dentro de N semanas"
- {"kind":"relative_months","amount":N} "dentro de N meses"
- {"kind":"weekday","weekday":0-6,"nextWeek":false} "el viernes", "el próximo lunes" (0=domingo, 1=lunes … 6=sábado). nextWeek=true SOLO si dice "de la semana que viene"/"de la próxima semana".
- {"kind":"day_of_month","day":D,"month":M|null,"year":Y|null}  "el día 15", "el 3 de marzo"
- {"kind":"absolute","date":"YYYY-MM-DD"} solo si el usuario da una fecha completa.

Reglas:
- "Todos los días" → recurrence daily interval 1. "Cada lunes y jueves" → weekly weekdays [1,4]. "Cada dos semanas" → weekly interval 2. "Cada mes" → monthly. "Hasta el 30 de junio" → until.
- Si es repetitivo y no se indica fecha de inicio, date = null.
- Si no se indica hora, time = null (no la inventes). Si la hora es ambigua, pon la más probable por contexto y timeAmbiguous = true.
- Categorías: estudiar/repasar → study; examen → exam; deberes/trabajo/entregar → homework; médico/dentista/cita/reunión → appointment; cumpleaños/fiesta/entrenamiento/partido → event; hábitos (beber agua, meditar, ejercicio diario) → habit; tareas domésticas o rutinas diarias (mochila, sacar la basura) → daily.
- Preguntas sobre hoy → list_today; "próximo recordatorio" → next_reminder; "qué tengo pendiente" → list_pending; "qué tengo el viernes" → list_date.
- "Marca como completada…", "ya he hecho…" → complete_reminder con target. "Borra/elimina…" → delete_reminder. "Cambia/mueve… a las 7" → reschedule_reminder con target y nueva date/time.
- "Organiza mi día/semana", "qué debería hacer primero", "resume mis pendientes" → organize.
- "Abre/ve a/enséñame el calendario, los ajustes, las notificaciones…" → navigate con screen (y date si dice "el calendario del viernes"). "Nuevo recordatorio" sin más datos → navigate screen "new".
- "Pon el modo oscuro", "quita el sonido", "desactiva la vibración", "no me leas las respuestas", "pon el color verde" → set_setting.
- "Qué exámenes tengo", "mis citas pendientes" → list_category con category. "Qué tengo vencido/atrasado" → list_overdue. "Busca…" → search con target. "Sincroniza" → sync_now.
- Nunca afirmes haber hecho nada. Responde siempre en español.`;

export const ORGANIZER_SYSTEM_PROMPT = `Eres un asistente de organización personal. Recibes una lista de tareas pendientes (cada una con una referencia "ref") y ayudas a priorizar y planificar.
NO puedes modificar nada: solo sugieres. No inventes tareas que no estén en la lista. Responde en español, de forma breve y clara.

Devuelve SOLO JSON:
{
  "summary": string,                      // 2-4 frases: resumen de pendientes y recomendación principal
  "order": [ {"ref": string, "reason": string} ],   // orden recomendado para hoy/próximos días (máx. 8)
  "changes": [ {"ref": string, "action": "reschedule" | "set_priority", "date": "YYYY-MM-DD" | null, "time": "HH:MM" | null, "priority": "low"|"medium"|"high"|"urgent" | null, "reason": string} ],  // máx. 5 sugerencias de cambio
  "tips": [string]                        // máx. 3 consejos breves
}`;
