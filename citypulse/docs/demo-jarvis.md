# Demostración: JARVIS consulta al agente CITYPULSE

Fecha: 2026-12-21T17:10:42.381Z · API: `/functions/v1/api-v1`

> Simulación de las peticiones de JARVIS con llamadas reales a la API v1 de CITYPULSE (datos de producción).
> Las frases entre comillas son ejemplos de lo que el usuario le pediría a JARVIS; JARVIS las traduce a estas llamadas.

## 1. «¿Qué sabes hacer?»

JARVIS → CITYPULSE: `GET /v1/openapi.json`

_HTTP 200 · 355 ms_

| Operación | Para qué sirve | Permiso |
|---|---|---|
| GET /v1/cities | Municipios disponibles | stats:read |
| GET /v1/stats | Últimos indicadores y oferta registrada por sector de un municipio | stats:read |
| GET /v1/opportunities | Oportunidades del radar (hipótesis con puntuaciones versionadas) | opportunities:read |
| GET /v1/opportunities/{id} | Ficha completa de una oportunidad | opportunities:read |
| POST /v1/analysis | Solicitar un análisis (NO DISPONIBLE todavía) | analysis:request |
| GET /v1/analysis/{run_id} | Estado de un análisis (NO DISPONIBLE todavía) | analysis:request |
| GET /v1/compare | Comparar 2–6 municipios | compare:read |
| GET /v1/data-status | Estado de las fuentes de datos | data_status:read |
| GET /v1/reports/{id} | Metadatos y URL firmada (5 min) de un informe PDF | reports:read |
| GET /v1/places | Negocios/locales registrados con estado de web, dirección y ubicación (sin datos de contacto) | places:read |
| GET /v1/zones | Zonas cargadas (barrios, núcleos, secciones) para filtrar /v1/places | places:read |
| GET /v1/prospects | Prospectos digitales: negocios independientes a los que podría interesar una web, app o automatización (método digital-v1) | places:read |
| POST /v1/prospects/{id}/status | Marcar un prospecto: contacted, discarded, client, has_website o none (deshacer). Queda historial con el nombre de la clave. | prospects:write |

## 2. «¿Qué municipios cubres?»

JARVIS → CITYPULSE: `GET /v1/cities`

_HTTP 200 · 2775 ms_

| Id | Municipio | Código INE | Provincia |
|---|---|---|---|
| nerja | Nerja | 29075 | Málaga |
| torrox | Torrox | 29091 | Málaga |

## 3. «Dame los datos principales de Torrox»

JARVIS → CITYPULSE: `GET /v1/stats?city=torrox`

_HTTP 200 · 1749 ms_

| Indicador | Valor | Periodo | Naturaleza | Fuente |
|---|---|---|---|---|
| Establecimientos de alojamiento reglado (no viviendas) | 19 establecimientos | 2026-12-20 | fact | Registro de Turismo de Andalucía (OpenRTA) |
| Plazas en establecimientos turísticos registrados | 12.649 plazas | 2026-12-20 | fact | Registro de Turismo de Andalucía (OpenRTA) |
| Plazas en viviendas de uso turístico | 9185 plazas | 2026-12-20 | fact | Registro de Turismo de Andalucía (OpenRTA) |
| Viviendas de uso turístico registradas | 2002 viviendas | 2026-12-20 | fact | Registro de Turismo de Andalucía (OpenRTA) |
| Establecimientos con actividad económica | 1913 establecimientos | 2025-01-01 | fact | Directorio de establecimientos con actividad económica en Andalucía (agregados municipales) |
| POIs comerciales en OSM | 414 elementos | 2026-12-21 | fact | OpenStreetMap (extracto de Geofabrik) |
| Renta neta media por hogar | 27.875 EUR | 2024-12-31 | fact | Atlas de Distribución de Renta de los Hogares |
| Paro registrado | 1076 personas | 2026-11-30 | fact | Paro registrado por municipio |

Negocios registrados por sector (fuentes cargadas, no el censo real): food_drink 153, accommodation 58, retail_other 51, retail_food 31, professional 31…

## 4. «Compara Nerja y Torrox»

JARVIS → CITYPULSE: `GET /v1/compare?cities=nerja,torrox`

_HTTP 200 · 1959 ms_

| Municipio | Población | Paro registrado | Renta media por hogar (€) |
|---|---|---|---|
| Nerja | 21.693 (2026-01-01) | 1024 (2026-11-30) | 32.434 (2024-12-31) |
| Torrox | 22.523 (2026-01-01) | 1076 (2026-11-30) | 27.875 (2024-12-31) |

Nota de CITYPULSE: Valores tal como los publica cada fuente; comprobar periodos antes de comparar.

## 5. «Hazme un listado de 20 locales de Nerja y Torrox que puedan necesitar una web, una app o una automatización»

JARVIS → CITYPULSE: `GET /v1/prospects?cities=nerja,torrox&limit=20`

_HTTP 200 · 2718 ms_ · 733 candidatos · método digital-v2

| # | Municipio | Local | Categoría | Posible necesidad (hipótesis) | Puntos |
|---|---|---|---|---|---|
| 1 | Nerja | Bamboo | restaurant | Web con carta digital, reservas online y gestión de reseñas | 95 |
| 2 | Torrox | Clínica veterinaria Laguna | veterinary | Reserva de citas online y recordatorios automáticos | 90 |
| 3 | Nerja | Maxwell's Bar | pub | Web con carta digital, reservas online y gestión de reseñas | 95 |
| 4 | Torrox | 3 Monkeys | pub | Web con carta digital, reservas online y gestión de reseñas | 85 |
| 5 | Nerja | Jose Cruz | restaurant | Web con carta digital, reservas online y gestión de reseñas | 90 |
| 6 | Torrox | Centro Shiva Yoga | fitness_centre | Reserva de clases y app de socios | 85 |
| 7 | Nerja | Intermedical | doctors | Reserva de citas online y recordatorios automáticos | 90 |
| 8 | Torrox | Friseursalon Schnee | hairdresser | Reserva de citas online y recordatorios automáticos | 85 |
| 9 | Nerja | La Gelateria | ice_cream | Pedidos online para recoger o a domicilio | 90 |
| 10 | Torrox | Carolina’s Shampoo | hairdresser | Reserva de citas online y recordatorios automáticos | 85 |
| 11 | Nerja | Clinica Veterinaria Nerja | veterinary | Reserva de citas online y recordatorios automáticos | 85 |
| 12 | Torrox | Entre Vientos | restaurant | Web con carta digital, reservas online y gestión de reseñas | 85 |
| 13 | Torrox | Café Bar Cairo | cafe | Web con carta digital, reservas online y gestión de reseñas | 85 |
| 14 | Nerja | Lavanderia Autoservicio | laundry | Pedidos de recogida y avisos automáticos | 80 |
| 15 | Torrox | Heladería Buenavista II | ice_cream | Pedidos online para recoger o a domicilio | 85 |
| 16 | Nerja | Toboso | hotel | Web con motor de reservas directas (menos comisión de portales) | 80 |
| 17 | Torrox | El Kiosko las Papas | fast_food | Pedidos online para recoger o a domicilio | 85 |
| 18 | Nerja | Verano azul | travel_agency | Web con formulario de consulta/presupuesto y gestión de clientes (CRM) | 80 |
| 19 | Torrox | JV Gym Torrox Centro de Entranamiento | fitness_centre | Reserva de clases y app de socios | 85 |
| 20 | Nerja | Hostal Marissalis | hotel | Web con motor de reservas directas (menos comisión de portales) | 80 |

Por qué «Bamboo» tiene 95 puntos:
- +40 · OpenStreetMap no tiene anotada una web (sin verificar: puede tenerla) (unknown)
- +30 · Categoría «restaurant»: necesidad digital habitual en su sector (hypothesis)
- +10 · Tiene horario publicado en OSM (indicio de actividad) (fact)
- +10 · Revisado en OSM el 2025-10-10 (fact)
- +5 · Dirección conocida (se puede visitar) (fact)

Avisos que CITYPULSE devuelve con la lista (JARVIS debe transmitirlos):
- Las necesidades son HIPÓTESIS por categoría, no necesidades comprobadas del negocio.
- «Sin web anotada» no prueba que no tenga web: verifícalo antes de contactar.
- La puntuación ordena a quién estudiar primero; no mide el interés real del negocio.
- Sin datos de contacto: CITYPULSE no almacena teléfonos ni emails. En España no se pueden enviar emails comerciales sin consentimiento (LSSI).

## 6. «Dame los siguientes 20»

JARVIS → CITYPULSE: `GET /v1/prospects?cities=nerja,torrox&limit=20&offset=20`

_HTTP 200 · 1090 ms_ · repetidos respecto a la página anterior: 0

| # | Municipio | Local | Categoría | Posible necesidad (hipótesis) | Puntos |
|---|---|---|---|---|---|
| 21 | Torrox | Pepe El Caminero Café Chocolate Churros | fast_food | Pedidos online para recoger o a domicilio | 85 |
| 22 | Nerja | Marko's | hairdresser | Reserva de citas online y recordatorios automáticos | 80 |
| 23 | Nerja | Salvador | bakery | Pedidos online para recoger o a domicilio | 80 |
| 24 | Torrox | Hotel Los Caracoles | hotel | Web con motor de reservas directas (menos comisión de portales) | 80 |
| 25 | Nerja | Time Sport | fitness_centre | Reserva de clases y app de socios | 80 |
| 26 | Torrox | Urban Beach Torrox Costa | hotel | Web con motor de reservas directas (menos comisión de portales) | 80 |
| 27 | Nerja | Sabor a Espana | deli | Pedidos online y fidelización de clientes | 75 |
| 28 | Torrox | Lavandería Cristian | laundry | Pedidos de recogida y avisos automáticos | 75 |
| 29 | Nerja | Pastelería Ramírez | bakery | Pedidos online para recoger o a domicilio | 75 |
| 30 | Torrox | Mar Y Sol | car_rental | Reservas online y gestión de clientes | 75 |
| 31 | Nerja | Sol y Mar | hostel | Web con motor de reservas directas (menos comisión de portales) | 75 |
| 32 | Torrox | Talleres Garmilla | car_repair | Cita previa y presupuestos online | 75 |
| 33 | Nerja | El Jardin Exotico Floristeria | florist | Pedidos online y entregas | 75 |
| 34 | Torrox | Yoga Vidya / Ayurveda Oasis | fitness_centre | Reserva de clases y app de socios | 75 |
| 35 | Nerja | Taller Miguel | car_repair | Cita previa y presupuestos online | 75 |
| 36 | Torrox | myStyle | clothes | Catálogo o tienda online y fidelización de clientes | 75 |
| 37 | Torrox | Al Andalus | hotel | Web con motor de reservas directas (menos comisión de portales) | 75 |
| 38 | Nerja | Diaby Noche | shoes | Catálogo o tienda online y fidelización de clientes | 70 |
| 39 | Torrox | Carnicería Charcutería Ester | butcher | Pedidos online y fidelización de clientes | 75 |
| 40 | Nerja | Club de Petanca Nerja | sports_centre | Reserva de clases y app de socios | 70 |

## 7. «Solo los que puedan necesitar reserva de citas, los 5 mejores de Torrox»

JARVIS → CITYPULSE: `GET /v1/prospects?cities=torrox&need=citas&limit=5`

_HTTP 200 · 1390 ms_ · 34 candidatos con esa necesidad en Torrox

| # | Local | Categoría | Dirección | Puntos |
|---|---|---|---|---|
| 1 | Clínica veterinaria Laguna | veterinary | sin dirección en la fuente | 90 |
| 2 | Friseursalon Schnee | hairdresser | Avenida Europa | 85 |
| 3 | Carolina’s Shampoo | hairdresser | Avenida García Peñalver | 85 |
| 4 | Anaceli Alancón | hairdresser | Avenida de Andalucía | 85 |
| 5 | Barbershop | hairdresser | Avenida Esperanto 21 | 85 |

## 8. «Ya he hablado con Bamboo: márcalo como contactado»

JARVIS → CITYPULSE: `POST /v1/prospects/est:8342f441-727d-4b14-abe9-e1f256db534e/status  {"status":"contacted"}`

_HTTP 200 · 666 ms_

Respuesta: estado `contacted`, anterior `ninguno`, firmado por `api:DEMO JARVIS (temporal)`.

## 9. «Vuelve a darme los 20»

JARVIS → CITYPULSE: `GET /v1/prospects?cities=nerja,torrox&limit=20`

_HTTP 200 · 882 ms_ · candidatos: 732 (antes 733) · marcados: 1

- «Bamboo» ya no aparece.
- Entra en la lista: Montemar.

## 10. «Dame los que necesiten «vender más»»

JARVIS → CITYPULSE: `GET /v1/prospects?need=vender`

_HTTP 400 · 599 ms_

CITYPULSE no inventa una categoría; responde: «need no válido; valores: citas, restauracion, pedidos, alojamiento, socios, servicios, comercio». JARVIS puede reformular con una necesidad válida.

## 11. «¿Cómo de actualizados están los datos?»

JARVIS → CITYPULSE: `GET /v1/data-status`

_HTTP 200 · 1217 ms_

| Fuente | Última ejecución correcta |
|---|---|
| Directorio de establecimientos con actividad económica en Andalucía (agregados municipales) | 2026-12-21 10:20 |
| SIMA — Sistema de Información Multiterritorial de Andalucía | sin ejecuciones |
| Atlas de Distribución de Renta de los Hogares | 2026-12-21 10:05 |
| Encuesta de Ocupación Hotelera (puntos turísticos) | 2026-12-21 10:05 |
| Padrón continuo — cifras oficiales de población | 2026-12-21 15:43 |
| Registro de Turismo de Andalucía (OpenRTA) | 2026-12-20 19:52 |
| OpenStreetMap (extracto de Geofabrik) | 2026-12-21 16:05 |
| OpenStreetMap (Overpass API) | sin ejecuciones |
| Paro registrado por municipio | 2026-12-21 10:05 |
| Afiliación a la Seguridad Social por municipio | sin ejecuciones |

---

Limpieza de la demostración: «Bamboo» desmarcado (HTTP 200). El historial conserva ambas marcas.

Total: 12 llamadas a la API.
