# 8. City Comparator (`comparator-v1`)

Código: `packages/domain/src/comparator.ts` (funciones puras) y `public.city_comparison()` (migración `20261226000000`). La página `/comparar` sólo presenta lo que calcula el dominio.

## 8.1 Reglas

- **Cada valor enlaza a su origen.**
  - Las observaciones citan `indicator_observations:<id>`.
  - Los valores que salen de una ingesta (recuentos de OSM, superficie, cobertura) citan `ingestion_runs:<id>`.
  - Al pulsar un valor se ven: la observación (periodo, naturaleza, método), la fuente (editor, licencia, atribución, enlace), la fecha de obtención y, si es un cálculo, su fórmula.
- **Nada se rellena.** Si falta una entrada, la métrica vale `missing` con la lista de lo que falta, y la interfaz dice «sin datos». Nunca muestra un 0.
- **Naturaleza de los derivados:**
  - Una operación entre hechos de **la misma fuente y la misma fecha** (o de la misma serie) es un hecho derivado. Ejemplos: variación del padrón; peso de la vivienda turística en las plazas.
  - Si mezcla fuentes o fechas, o usa una estimación, es una **estimación**. Ejemplos: plazas por 1.000 residentes, densidad sobre el límite de OSM, valores ajustados por cobertura.
- Los indicadores definidos que aún no tienen fuente conectada (renta, paro, afiliación, pernoctaciones, directorio de establecimientos) se listan como tales. No se muestran vacíos ni estimados.

## 8.2 Métricas

| Grupo | Métrica | Naturaleza | Cálculo |
|---|---|---|---|
| Población | Población empadronada | hecho | observación INE |
| | Variación a 5 y 10 años | hecho derivado | (P_t − P_{t−n}) / P_{t−n}. Exige el año exacto t−n de la misma fuente; si falta, «sin datos» (no se interpola). |
| | Superficie | estimación | área geodésica del límite de OSM (`cities.boundary`, con `boundary_run_id`). No es la cifra oficial del IGN. |
| | Densidad | estimación | población / superficie |
| Renta y empleo | Renta neta media por hogar | hecho | observación INE ADRH (año de renta, ~2 años de desfase; la fecha se muestra junto al valor) |
| | Paro registrado | hecho | observación SEPE, último mes publicado |
| | Parados por 1.000 residentes | estimación | parados / población × 1.000. **No es la tasa de paro** (no hay población activa municipal). |
| Alojamiento | Pernoctaciones hoteleras del último mes | hecho | observación INE EOH. Sólo puntos turísticos: «sin datos» en Torrox significa que el INE no lo publica. |
| | Plazas registradas, alojamientos reglados, viviendas turísticas | hecho | observaciones del Registro de Turismo |
| | Plazas por 1.000 residentes | estimación | plazas / población × 1.000. Mide capacidad, no ocupación. |
| | Peso de la vivienda turística | hecho derivado | plazas en viviendas / plazas registradas × 100. Misma fuente y fecha; las plazas registradas incluyen las viviendas. |
| Actividad | Establecimientos (directorio oficial) | hecho | observación IECA a 1 de enero |
| | Establecimientos por 1.000 residentes | estimación | establecimientos IECA / población × 1.000 |
| | Elementos en OSM | hecho **sobre OSM** | observación `business.osm_pois_total` |
| | Cobertura estimada | estimación | alojamientos reglados con elemento OSM a ≤ 60 m / alojamientos reglados (igual que en el radar) |
| | Elementos por 1.000 residentes, ajustados | estimación | elementos / cobertura / población × 1.000 |
| Sectores | Recuento por sector | hecho sobre OSM | elementos activos del sector (0 sólo si hay datos de OSM) |
| | Por 1.000 residentes, ajustado | estimación | recuento / cobertura / población × 1.000. El alojamiento se excluye, porque es la propia referencia de la cobertura. |

## 8.3 Presentación

- **Tabla:** municipios en columnas.
- **Mapa:** coroplético en SVG, un solo tono, con el valor rotulado en cada municipio; se pulsa para ver la procedencia.
- **Evolución del padrón:** gráfico de líneas y tabla anual con enlaces.
- **Sectores:** barras agrupadas, con el color fijo de cada ciudad, y tabla con enlaces.
- **Selección:** dos o más municipios.

Con más de dos ciudades, las que no tienen color asignado en `CITY_COLOR` salen en gris. Hay que asignarles uno validado al darlas de alta.
