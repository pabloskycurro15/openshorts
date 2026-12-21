# Fase 9 — PWA y móvil: informe

Fecha: 2026-12-21. Estado: **completada**. Falta la comprobación en un teléfono físico (iOS y Android), que no se puede hacer desde aquí.

## 1. Hecho

| Pieza | Detalle |
|---|---|
| Icono propio | Se ha sustituido el logo por defecto de Vite, que seguía como favicon. Icono SVG con PNG de 192 y 512, versión *maskable* con zona segura y `apple-touch-icon`. |
| `manifest.webmanifest` | `standalone`, `start_url` `/`, español, colores oscuros e iconos `any` y `maskable`. `index.html` incluye `theme-color`, `viewport-fit=cover`, etiquetas para iOS y `noindex` (es una herramienta privada). |
| Service worker (`web/sw.template.js` → `dist/sw.js`) | Se genera en el *build* con la lista real de archivos de entrada y una versión derivada de sus *hash*; cada despliegue invalida la caché anterior. **Política conservadora:** sólo peticiones GET del mismo origen. Supabase, las teselas y cualquier otro origen pasan directamente a la red, así que **los datos privados nunca se guardan en caché** y nunca se muestran datos antiguos como si fueran actuales. Navegación: red primero y, sin conexión, la carcasa de la app. `/assets/*` (inmutables): caché primero. Sólo se registra en producción. |
| Navegación móvil | Barra inferior fija con 4 módulos principales y un botón «Más». El panel «Más» lleva al Comparador, Data Center, Informes, Avisos y Configuración, que **antes no eran accesibles desde el móvil**, y a «Cerrar sesión». Respeta la zona segura (`env(safe-area-inset-bottom)`) y los objetivos táctiles miden al menos 44 px. |
| Avisos sin leer | Insignia en el menú lateral, en «Más» y en Notificaciones. Se refresca al navegar y cada 2 minutos. |
| Correcciones encontradas | (1) **Error real:** un usuario no administrador que iniciaba sesión se quedaba en el formulario sin ninguna explicación; ahora ve «no es administradora» y puede cerrar la sesión. (2) El asistente no tenía título `h1` ni márgenes en móvil. (3) **Error del service worker:** con `Vary: Origin`, los módulos `crossorigin` no coincidían con la caché y sin conexión la app quedaba en blanco; se corrige con `ignoreVary`. |

## 2. Comprobado (Playwright, Chromium preinstalado)

| Prueba | Resultado |
|---|---|
| Instalabilidad | Chromium no devuelve ningún error de instalabilidad (`Page.getInstallabilityErrors` está vacío). El manifest es válido y todos los iconos responden. Nota: Lighthouse 12 eliminó la categoría PWA, así que se usa la comprobación del propio navegador. |
| Sin conexión | El service worker toma el control. Sin red, la app abre su carcasa (pantalla de acceso) y **en la caché sólo hay URL del propio origen**. |
| Móvil (Pixel 7) | Barra fija al borde inferior, 4 enlaces más «Más», el panel lleva a Informes y se cierra al navegar, menú lateral oculto y objetivos táctiles de ≥44 px. |
| Todas las rutas, en escritorio y en móvil | Cada módulo carga con su `h1`, **sin errores de JavaScript** y **sin desbordamiento horizontal**, incluso cuando el backend devuelve errores (la vista lo explica). |
| `npm run check` | En verde: web 74 pruebas. |

## 3. Pendiente

1. Probar la instalación en un iPhone y un Android reales. En iOS no hay aviso automático de instalación: se hace con «Compartir → Añadir a pantalla de inicio».
2. Notificaciones *push*: no implementadas. Necesitarían claves VAPID y un envío desde el servidor. Los avisos siguen visibles dentro de la app.
3. La web todavía no está publicada en ningún alojamiento. Al publicarla hará falta: HTTPS (obligatorio para la PWA), *fallback* SPA a `index.html` y no cachear `sw.js` en el CDN.
