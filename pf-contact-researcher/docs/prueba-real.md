# Prueba real · 21-12-2026

La prueba se ejecutó contra CITYPULSE en producción, con una clave temporal de solo lectura (`places:read`) que se revocó al terminar.

Fuentes activas: **OpenStreetMap** y **web oficial**. Google Places quedó desactivada: no hay clave ni gasto autorizado.

Este documento solo recoge **recuentos**. Las fichas con los datos de contacto se quedan en la base local del agente y no se suben al repositorio, porque es público.

## A. Los 20 primeros prospectos de CITYPULSE (Nerja y Torrox)

- Importación: 20 de 733 candidatos, sin errores. La siguiente página empieza en la posición 20.
- Tarea: **completado** (20 de 20, sin fallos).

| Dato | Confirmado | Pendiente | No encontrado |
|---|---|---|---|
| Teléfono | 0 | 7 | 13 |
| Correo | 0 | 2 | 18 |
| Web | 0 | 0 | 20 |
| Formulario | 0 | 0 | 20 |
| Redes | 0 | 3 | 17 |

Identidad: 20 pendientes. Cada negocio coincide con su elemento de OSM, pero no hay una segunda fuente que lo corrobore.

Correos descartados por parecer personales: 1.

**Lectura honesta:** los prospectos son, por definición, negocios **sin web anotada**. Con las fuentes gratuitas solo queda lo que haya en OSM, que es una sola fuente, así que todo queda como «pendiente». Para confirmar datos de estos negocios hace falta una segunda fuente independiente, como Google Places (de pago, pendiente de autorizar).

## B. 8 negocios de Nerja que sí tienen web anotada

| Dato | Confirmado | Pendiente | No encontrado |
|---|---|---|---|
| Teléfono | 4 | 1 | 3 |
| Correo | 4 | 2 | 2 |
| Web | 6 | 2 | 0 |
| Formulario | 5 | 0 | 3 |
| Redes | 5 | 0 | 3 |

Identidad: 6 confirmadas (OSM y web oficial) y 2 pendientes. Correos descartados por parecer personales: 4.

Lo que se observó:
- **Una web compartida entre dos negocios.** La web de «Redondo Fish» y «Redondo Tapería» es la misma y solo menciona «Redondo». Para la Tapería no se tomó ningún dato de esa web: sus datos se quedaron como «pendiente», con OSM como única fuente.
- **Un restaurante dentro de un hotel.** La web del hotel cuenta como oficial, porque menciona el restaurante. El correo que se extrae es el del hotel.
- **Una web que no respondió a tiempo.** Agotó el tiempo, se reintentó automáticamente 2 veces y después con «Reintentar fallidos». Sigue «parcial», porque el sitio no responde desde este entorno. Solo se repitió ese negocio: los otros 7 no se volvieron a consultar.
