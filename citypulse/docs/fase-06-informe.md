# Fase 6 — City Comparator: informe

Fecha: 2026-12-20. Estado: **completada en lo técnico**. Comparativas con gráficos, tablas y mapa; cada valor enlaza a su observación o ejecución y a su fuente. Método en [08-comparador.md](08-comparador.md).

## 1. Hecho

| Pieza | Detalle |
|---|---|
| `packages/domain/src/comparator.ts` | 13 métricas y la comparación sectorial. Son puras y deterministas, con referencias, fórmula y naturaleza. Si falta algo devuelven `missing` con lo que falta. |
| Migración `20261226000000_comparator` | `cities.boundary_run_id`: procedencia del límite, que fija `ingest_city_boundary` también cuando el polígono no cambia, y se rellenó para los límites existentes. RPC `city_comparison()`: admin, `SECURITY INVOKER`, `null` para quien no es admin y sin permiso para `anon`. Devuelve últimas observaciones, serie del padrón, recuentos por fuente con su ejecución, cobertura, superficie, límites simplificados, fuentes y definiciones (marcando cuáles no tienen datos). |
| Web `/comparar` | Selección de municipios (mínimo dos). Tabla agrupada, mapa coroplético SVG por indicador, evolución del padrón y sectores de OSM (recuento o ajustado). Todos los valores son botones que abren la ficha de procedencia. |

## 2. Comprobado

| Prueba | Resultado |
|---|---|
| Datos reales | Nerja 21.693 hab., 85,1 km² (límite OSM), 255 hab./km²; Torrox 22.523 hab., 50,5 km², 446 hab./km². Variación del padrón a 5 años: Nerja +3,2 %, Torrox +18,9 %; a 10 años: +2,3 % y +49,2 %. Plazas por 1.000 residentes: 1.221 y 562. Peso de la vivienda turística: 78,8 % y 72,6 %. Cobertura OSM estimada: 55 % y 44 %. |
| Vista con esos datos | Revisada en Chromium, escritorio (1100 px) y móvil (390 px), con los valores reales del payload (identificadores acortados). Se corrigieron el tamaño del mapa, el desbordamiento en móvil y el tamaño de las etiquetas. Sin errores de consola. |
| Pruebas | `npm run check` en verde: dominio 29, conectores 25, web 63, más tipos, lint y build. `npm run db:test` en verde, con 13a–13d: procedencia del límite, contenido con identificadores resolubles, no admin → `null`, `anon` sin permiso. |
| Asesores | Seguridad: sólo los avisos informativos esperados (tablas de integración). |

## 3. Pendiente y decisiones

1. **Sin verificación con sesión real del administrador** (pasos manuales de la Fase 3). La vista se comprobó con el payload real servido por un harness local.
2. **Superficie desde OSM.** Es una estimación; cuando haya un conector del IGN/CNIG (opcional) se podrá sustituir por la cifra oficial.
3. **El padrón no tiene 1997** (el INE no publicó cifra ese año). Las variaciones exigen el año exacto y no interpolan.
4. **Solo dos municipios.** El comparador es multiciudad, pero con Nerja y Torrox el mapa y el ranking dicen poco. Añadir municipios vecinos sirve también al radar (Fase 5).
5. **Indicadores sin fuente:** renta (ADRH), paro (SEPE), afiliación (SS), pernoctaciones (EOH) y directorio de establecimientos (IECA). Aparecen listados como pendientes.
