# Informe — Fase 2: sistema visual y dashboard

Fecha: 2026-12-20

## Hecho

**Datos del centro de control (conectado de verdad, no maqueta)**
- Función SQL `public.dashboard_snapshot()` (`supabase/migrations/20261220000000_dashboard_snapshot.sql`): una sola lectura con `SECURITY INVOKER` (respeta RLS) que devuelve indicadores vigentes con procedencia, registros de establecimientos **por fuente y sector**, oportunidades abiertas, series históricas, estado de cada fuente y su última ejecución, actividad reciente y avisos sin leer. Sin datos ⇒ listas vacías, nunca ceros inventados.
- Contrato Zod en el frontend (`web/src/data/dashboard.ts`): una respuesta que no cumple el contrato se muestra como error, no se "arregla".
- Reglas de salud de fuentes (`sourceHealth`): distinguen "pendiente de revisar condiciones" de "error", y "desactualizada" según la frecuencia **real** de publicación (una fuente anual de hace 6 meses está al día).

**Sistema visual**
- Tokens (negro/gris, acento naranja), fondo con halo, paneles con profundidad, entrada escalonada, elevación al pasar el ratón, pulsación en botones, *shimmer* de carga; `prefers-reduced-motion` respetado.
- Componentes: `Panel`, `StatTile` (por tipo sólo acepta un indicador completo con naturaleza + procedencia, o nada), `NatureBadge` (Hecho / Estimación / Hipótesis con glifo + texto), `ProvenanceLine`, `StatusBadge` (paleta de estado reservada, icono + texto), `EmptyState`, `Skeleton`, `QuickAction`.
- Gráficos Recharts: `Sparkline`, `SectorBars` (una serie, color de la ciudad, agrupa en "Resto" a partir de 7), `IndicatorTrend` (un único eje, leyenda + etiqueta directa, tooltip con naturaleza del dato, **vista de tabla** accesible). Colores de ciudad validados con el validador de paleta (CVD ΔE 27.5, contraste ≥ 3:1 en las superficies oscuras).

**Dashboard** (`web/src/features/dashboard/`)
- Resumen por ciudad: 6 indicadores clave (población, paro, afiliación, renta, plazas turísticas, pernoctaciones), distribución sectorial, oportunidades abiertas; evolución con selector de indicador; estado de los datos; actividad reciente; accesos rápidos a mapa, radar y asistente.
- Sin Supabase configurado: aviso explícito y estructura con estados vacíos que explican qué conector aportará cada dato.
- Carga diferida de la ruta (Recharts sólo se descarga al abrir el dashboard).

## Comprobado

| Comprobación | Resultado |
|---|---|
| `npm run check` (tipos, lint, pruebas, build) | ✅ sin avisos de lint |
| Pruebas web | ✅ 29 (antes 13): contrato de la RPC (sin cliente, error, payload inválido, válido), salud de fuentes por frecuencia, transformaciones de gráficos, render sin conexión **sin ninguna cifra**, render con datos (valor, naturaleza, procedencia, método de estimaciones), tabla accesible, estado vacío de series, error con reintento |
| `npm run db:test` | ✅ esquema + 3 pruebas nuevas de la RPC: el admin recibe datos con procedencia y revisiones vigentes; un no admin recibe todo vacío; `anon` no puede ejecutarla |
| Revisión visual | ✅ escritorio y móvil, sin conexión y con datos de prueba **inyectados interceptando la petición en el navegador** (ningún dato de prueba en el código de la app); 0 errores de consola |

## Pendiente / limitaciones

- El dashboard no mostrará cifras reales hasta Fase 3 (conexión) y Fase 4 (conectores). Es lo esperado.
- La RPC se ha probado en PostgreSQL local; falta probarla contra Supabase real (Fase 3).
- El fragmento del dashboard pesa ~700 kB (≈190 kB gzip), sobre todo Recharts; Vite avisa del tamaño. Aceptable para una herramienta privada; revisable en Fase 9 (PWA).
- Gráficos y mapas del comparador, radar, etc. se construyen en sus fases.
