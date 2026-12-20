# 7. Métodos de puntuación y reglas del radar (v1)

Código: `packages/domain/src/radar.ts` (métodos y reglas) y `packages/domain/src/scoring.ts` (`runScoreMethod`, `categorize`). La IA **no** calcula puntuaciones: los métodos son deterministas, están versionados y cada resultado guarda sus entradas con referencia al registro de origen.

## 7.1 Principios

- Las puntuaciones son **índices ordinales 0–100**, no probabilidades de éxito ni previsiones de facturación.
- Si falta una entrada obligatoria, el método devuelve `insufficient_data` con la lista `missingInputs`. **Nunca se sustituye por un cero.**
- Resultado redondeado y acotado a 0–100.
- Cada cambio de fórmula obliga a subir la versión (`demand-v2`…). Las puntuaciones antiguas se conservan en `scores` con su versión.
- Categoría (`categorize`): si la calidad de la evidencia no está calculada o es menor de **40**, la oportunidad queda como «evidencia insuficiente», sea cual sea su potencial. Si no, potencial ≥ 70 es «alto», ≥ 40 «medio» y menos «bajo».

## 7.2 Métodos

| Método | Entradas obligatorias (opcionales) | Fórmula |
|---|---|---|
| `demand-v1` | `population` (`tourist_places`) | base = residentes + plazas registradas (sólo en sectores orientados al visitante). `0` si base ≤ 1.000; si no, `50·log10(base/1.000)`: 10.000 → 50, 100.000 → 100. Las plazas son **capacidad**, no ocupación. |
| `competition-v1` | `osm_count`, `demand_base`, `coverage_ratio`, `peer_median_density` | densidad ajustada d = elementos / cobertura / (base/1.000). m = mediana de las densidades de los municipios de referencia. `50·d/m` (igual a la mediana → 50; el doble o más → 100). Si m = 0: 100 si d > 0, si no 50. |
| `potential-v1` | `demand`, `competition` | `0,5·demanda + 0,5·(100 − competencia)` |
| `evidence-v1` | `independent_sources`, `oldest_input_age_days` (`coverage_ratio`, `coverage_sample`, `peer_count`) | `(30·min(n,3)/3 + 30·frescura + 40·min(r/0,9,1)·min(muestra/50,1)) · min(referencias,3)/3`. La frescura vale 1 hasta 90 días y baja linealmente hasta 0 a los 1.095 días (3 años). r es la **peor** cobertura entre los municipios comparados y muestra el menor número de alojamientos oficiales usados para estimarla. |

### Cobertura OSM

OSM es voluntario: un sector sin elementos en OSM no implica que no haya negocios. La cobertura se estima así: fracción de alojamientos reglados del Registro de Turismo de Andalucía con un alojamiento de OSM a menos de 60 m (`radar_context()`). Se aplica a todos los sectores. **Es una hipótesis de trabajo**: la cobertura del alojamiento puede no parecerse a la de otros sectores. Por eso la ficha la muestra como estimación y la anota como riesgo.

### Por qué el número de referencias multiplica la calidad

Comparar con un solo municipio es una anécdota, no un patrón. Con una referencia, la calidad máxima es 33, que queda por debajo del umbral de 40. Así ninguna oportunidad puede salir «alta» o «media» hasta que haya al menos dos referencias con buenos datos. Con tres o más, la calidad depende sólo de las fuentes, la frescura y la cobertura.

## 7.3 Regla R1 — hueco de servicio (`radar-rules-v1`)

Se evalúa cada par municipio × sector. Son 12 sectores: restauración, alimentación, comercio, salud, educación, servicios personales, profesionales, ocio y cultura, deporte, transporte, finanzas y automoción. El alojamiento queda fuera porque es la referencia de cobertura; los servicios públicos, «otros» y «sin clasificar» también.

Un par **no se evalúa**, y queda listado con su motivo, cuando:

1. falta la población;
2. no hay datos de OSM;
3. la cobertura es desconocida o cero;
4. faltan las plazas turísticas en un sector orientado al visitante;
5. no hay municipios de referencia con datos comparables;
6. hay menos de **10** elementos sumando el municipio y sus referencias.

Si se evalúa, se genera una candidata cuando la competencia es **≤ 35**, es decir, cuando la densidad ajustada es ≤ 70 % de la mediana de referencia.

Cada candidata lleva:

- **Hechos con referencia:** población, elementos en OSM y plazas.
- **Estimaciones:** cobertura y densidades.
- **Riesgos:**
  - siempre, la cobertura OSM y la estacionalidad;
  - si procede, una muestra < 30, menos de 3 referencias o cero elementos.
- **Hipótesis:**
  - la necesidad detectada;
  - las barreras de entrada genéricas;
  - tres recomendaciones de verificación sobre el terreno.
- **Aviso:** `hypothesis_for_study`.

Clave estable: `R1:<ciudad>:<sector>`. Recalcular actualiza la misma fila y sólo inserta puntuaciones nuevas si cambian. Si un par evaluado deja de cumplir la regla, la oportunidad se marca «ya no detectada» (`stale_since`), no se borra. El estado que fije el administrador (descartada o archivada) se respeta.

## 7.4 Limitaciones conocidas

- Con dos municipios (Nerja y Torrox), cada uno tiene **una sola referencia**: toda candidata sale con evidencia insuficiente. Es correcto y deliberado. Para salir de ahí hacen falta más municipios de referencia (p. ej. Frigiliana, Vélez-Málaga, Algarrobo, Almuñécar) o una referencia externa documentada.
- Los municipios de referencia son vecinos y turísticos, así que su mediana no es una «norma» objetiva.
- R1 sólo mira la oferta frente a la población. No tiene en cuenta renta, empleo, alquileres ni flujos de visitantes, porque esos datos aún no están conectados.
