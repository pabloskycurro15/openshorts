# Fase 4c — Conectores oficiales: informe

Fecha: 2026-12-21. Estado: **hecho para INE ADRH, INE EOH, SEPE e IECA**. La Seguridad Social queda **sin conector a propósito** (§4).

## 1. Hecho

| Fuente | Conector | Indicador | Publicación → comprobación |
|---|---|---|---|
| INE, Atlas de Distribución de Renta (ADRH) | `ine-adrh.ts` | `economy.household_income_mean` (renta neta media por hogar, por año de renta) | Anual, ~2 años de desfase → día 4 de cada mes |
| INE, Encuesta de Ocupación Hotelera (EOH) | `ine-eoh.ts` | `tourism.hotel_overnight_stays` (mensual) | Mensual, ~día 23 → día 26 |
| SEPE, paro registrado por municipio | `sepe.ts` | `employment.registered_unemployed` (mensual) | Mensual → día 7 |
| IECA, Directorio de establecimientos | `ieca.ts` | `business.establishments_total` (a 1 de enero) | Anual → día 5 |

Decisiones:

- **Municipio por código INE, nunca por nombre.** En el INE, el código Tempus3 del municipio se toma de la tabla del Padrón; la lista completa de municipios tarda más de 150 s. En el IECA se toma de su jerarquía territorial. Si no aparece exactamente una coincidencia, la ejecución falla.
- **Series exactas.** ADRH sólo acepta la serie con las variables Municipio, «Dato base» y la medida pedida, sin desgloses. En la EOH se casa el punto turístico por el mismo identificador del INE.
- **Pernoctaciones.** El INE publica por separado las de residentes en España y en el extranjero. Se guarda la suma exacta de las dos para el mismo mes. Si falta una de ellas, ese mes no se guarda.
- **Torrox no es punto turístico.** Su ingesta de la EOH termina bien, sin observaciones y con la nota «no hay dato municipal publicado». No se estima nada. Se sigue comprobando cada mes por si el INE lo incorpora.
- **SEPE.** Se leen el año en curso y el anterior; en enero, el fichero del año aún no existe y se acepta el 404. Las columnas se buscan por nombre. Los valores `<5` son secreto estadístico y no se guardan. En la instantánea sólo se guardan las filas del municipio.
- **IECA.** Se carga el último año publicado y los anteriores comparables desde 2021, cuando la serie incorpora las secciones A y O. Los sectores deben sumar el total o la ejecución falla. Un año sin publicar llega vacío: es `null`, no cero. El desglose por sector queda en la instantánea.
- **Robustez.** Las peticiones pueden llevar un tiempo máximo propio, y un GET que lo agota se reintenta una vez. Para el IECA el tope es de 40 s por petición y 90 s de presupuesto para años anteriores.
- **Despliegue reproducible.** La Edge Function desplegada importa el `index.ts` del commit fijado en `raw.githubusercontent.com`. El código en producción es exactamente el del repositorio, y su sha256 está anotado en el punto de entrada.

## 2. Comprobado con datos reales (Supabase `citypulse`)

| Ejecución | Resultado |
|---|---|
| `ine.adrh` Nerja / Torrox | 10 años cada una (2015–2024). Renta neta media por hogar en 2024: **32.434 €** en Nerja y **27.875 €** en Torrox. |
| `ine.eoh` Nerja | 249 meses (2005-01 a 2026-10). Octubre de 2026: 10.580 + 76.978 = **87.558** pernoctaciones (provisional). En 13 meses el INE no publica dato y no se rellenan. |
| `ine.eoh` Torrox | `succeeded`, `published: false`, sin observaciones. |
| `sepe.paro` Nerja / Torrox | 23 meses (2025-01 a 2026-11). Noviembre de 2026: **1.024** en Nerja y **1.076** en Torrox. |
| `ieca.establecimientos` | 2021–2025. A 1 de enero de 2025: **2.603** en Nerja y **1.913** en Torrox. |
| Reejecución | Nerja con ADRH, EOH y SEPE: todo `unchanged` (idempotente). |
| Incidencia | La primera ejecución del IECA para Nerja falló porque una consulta superó 120 s. Quedó registrada como fallida sin escribir nada. Se corrigió con tiempo máximo, reintento y presupuesto, y después cargó en 79 s. |

## 3. En la aplicación

- **Dashboard:** las tarjetas de renta, paro y pernoctaciones ya tienen fuente.
- **Comparador** (`comparator-v1`, ahora con 19 métricas):
  - nuevo grupo «Renta y empleo»: renta, paro y parados por 1.000 residentes;
  - pernoctaciones del último mes y establecimientos del directorio oficial, en número absoluto y por 1.000 residentes;
  - la fecha de referencia aparece junto al valor;
  - «Parados por 1.000» **no es la tasa de paro**, porque no hay población activa municipal publicada, y se marca como estimación.
- **Data Center:** las fuentes aparecen activas, con licencia y notas.

## 4. No hecho, y por qué

1. **Afiliación a la Seguridad Social.** El fichero municipal mensual (XLSX) publica el total como cota mínima cuando algún régimen tiene menos de 5 afiliados. En noviembre de 2026 da `>=7.694` para Nerja y `>=5.156` para Torrox. Guardar 7.694 como hecho sería falso, y no hay campo para intervalos. Además, los enlaces de descarga tienen nombres irregulares y habría que extraerlos de la página. Alternativas:
   - guardar el Régimen General y el de Autónomos por separado, que sí son exactos;
   - añadir a las observaciones soporte para cotas o intervalos.

   Las dos requieren una decisión.
2. **IECA por sector como indicadores.** El desglose se guarda en la instantánea, pero no como indicadores. Sus 10 sectores no coinciden con la taxonomía de CITYPULSE. Servirá para medir la cobertura de OSM por sector cuando se defina la correspondencia.
3. **Histórico del SEPE.** Sólo se cargan 2 años por ejecución: cada fichero anual pesa ~10 MB. Se puede cargar más histórico una sola vez si hace falta.
4. **Condiciones de uso.** Las revisó el asistente. El administrador debe confirmarlas, sobre todo las del SEPE, del que no se localizó un aviso legal específico.
