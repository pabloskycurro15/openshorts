/** Documento OpenAPI 3.1 de la API v1 (servido sin autenticación en GET /v1/openapi.json). */
const err = (description: string) => ({ description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } });
const ok = (description: string) => ({ description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Envelope' } } } });
const common = { 401: err('Clave ausente, no válida o revocada'), 403: err('La clave no tiene el permiso necesario'), 429: err('Más de 60 llamadas por minuto (cabecera Retry-After)'), 500: err('Error interno (sin detalles)') };
const city = { name: 'city', in: 'query', schema: { type: 'string', pattern: '^[a-z0-9-]{1,40}$' }, example: 'nerja' };

export const OPENAPI = {
  openapi: '3.1.0',
  info: {
    title: 'CITYPULSE API',
    version: '1.0.0',
    description: [
      'API privada de lectura para integraciones (p. ej. JARVIS).',
      'Autenticación: `Authorization: Bearer cp_<prefijo>_<secreto>`; la clave la crea el administrador en CITYPULSE (Ajustes) y sólo se muestra una vez.',
      'Cada valor lleva su naturaleza (`fact`, `estimate`, `hypothesis`), periodo y referencia (`obs:<uuid>`, `src:<id>`…). Las oportunidades son hipótesis de estudio.',
      'La ausencia de datos no implica ausencia de negocios. Ninguna respuesta incluye claves de Supabase ni acceso a la base de datos.',
    ].join('\n\n'),
  },
  servers: [{ url: '/functions/v1/api-v1', description: 'Edge Function en el proyecto Supabase de CITYPULSE' }],
  security: [{ apiKey: [] }],
  components: {
    securitySchemes: { apiKey: { type: 'http', scheme: 'bearer', bearerFormat: 'cp_<8 hex>_<64 hex>' } },
    schemas: {
      Error: { type: 'object', required: ['error'], properties: { error: { type: 'object', required: ['code', 'message'], properties: { code: { type: 'string' }, message: { type: 'string' } } } } },
      Envelope: {
        type: 'object', required: ['data', 'meta'],
        properties: {
          data: { description: 'Contenido del recurso' },
          meta: { type: 'object', properties: { apiVersion: { const: '1' }, generatedAt: { type: 'string', format: 'date-time' }, notice: { type: 'string' } } },
        },
      },
    },
  },
  paths: {
    '/v1/cities': { get: { summary: 'Municipios disponibles', 'x-scope': 'stats:read', responses: { 200: ok('Lista de municipios'), ...common } } },
    '/v1/stats': { get: { summary: 'Últimos indicadores y oferta registrada por sector de un municipio', 'x-scope': 'stats:read',
      parameters: [{ ...city, required: true }, { name: 'topic', in: 'query', schema: { type: 'string', enum: ['population', 'economy', 'employment', 'tourism', 'accommodation', 'business', 'transport', 'services'] } }],
      responses: { 200: ok('Indicadores con procedencia'), 400: err('Parámetros no válidos'), ...common } } },
    '/v1/opportunities': { get: { summary: 'Oportunidades del radar (hipótesis con puntuaciones versionadas)', 'x-scope': 'opportunities:read',
      parameters: [city, { name: 'sector', in: 'query', schema: { type: 'string' } }, { name: 'category', in: 'query', schema: { type: 'string' } }],
      responses: { 200: ok('Oportunidades'), 400: err('Parámetros no válidos'), ...common } } },
    '/v1/opportunities/{id}': { get: { summary: 'Ficha completa de una oportunidad', 'x-scope': 'opportunities:read',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      responses: { 200: ok('Ficha'), 400: err('id no válido'), 404: err('Inexistente'), ...common } } },
    '/v1/analysis': { post: { summary: 'Solicitar un análisis (NO DISPONIBLE todavía)', 'x-scope': 'analysis:request', responses: { 501: err('Pendiente de implementar'), ...common } } },
    '/v1/analysis/{run_id}': { get: { summary: 'Estado de un análisis (NO DISPONIBLE todavía)', 'x-scope': 'analysis:request',
      parameters: [{ name: 'run_id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 501: err('Pendiente de implementar'), ...common } } },
    '/v1/compare': { get: { summary: 'Comparar 2–6 municipios', 'x-scope': 'compare:read',
      parameters: [{ name: 'cities', in: 'query', schema: { type: 'string' }, example: 'nerja,torrox' }, { name: 'a', in: 'query', schema: { type: 'string' } }, { name: 'b', in: 'query', schema: { type: 'string' } }, { name: 'topic', in: 'query', schema: { type: 'string' } }],
      responses: { 200: ok('Indicadores por municipio'), 400: err('Parámetros no válidos'), ...common } } },
    '/v1/data-status': { get: { summary: 'Estado de las fuentes de datos', 'x-scope': 'data_status:read', responses: { 200: ok('Fuentes y última ejecución'), ...common } } },
    '/v1/reports/{id}': { get: { summary: 'Metadatos y URL firmada (5 min) de un informe PDF', 'x-scope': 'reports:read',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      responses: { 200: ok('Informe'), 400: err('id no válido'), 404: err('Inexistente'), ...common } } },
    '/v1/places': { get: { summary: 'Negocios/locales registrados con estado de web, dirección y ubicación (sin datos de contacto)', 'x-scope': 'places:read',
      description: 'Ejemplo: negocios de Nerja sin web anotada, sin cadenas: ?city=nerja&web=not_listed&chains=exclude. La ausencia de web anotada NO prueba que el negocio no tenga web: hay que verificarlo.',
      parameters: [
        { ...city, required: true },
        { name: 'sector', in: 'query', schema: { type: 'string' }, description: 'Sector normalizado (accommodation, food_drink, retail_other…)' },
        { name: 'web', in: 'query', schema: { type: 'string', enum: ['listed', 'not_listed', 'not_tracked'] },
          description: 'listed: la fuente registra web (hecho). not_listed: la fuente no la tiene anotada (no implica que no exista). not_tracked: la fuente no registra webs.' },
        { name: 'chains', in: 'query', schema: { type: 'string', enum: ['exclude', 'only'] }, description: 'Excluir o mostrar sólo cadenas/marcas (etiqueta brand en OSM)' },
        { name: 'q', in: 'query', schema: { type: 'string', maxLength: 80 }, description: 'Texto en el nombre' },
        { name: 'street', in: 'query', schema: { type: 'string', maxLength: 120 }, description: 'Texto en la calle (addr:street)' },
        { name: 'postcode', in: 'query', schema: { type: 'string', pattern: '^[0-9]{5}$' }, description: 'Código postal' },
        { name: 'zone', in: 'query', schema: { type: 'string', format: 'uuid' }, description: 'Zona de /v1/zones' },
        { name: 'lat', in: 'query', schema: { type: 'number' }, description: 'Centro de búsqueda (con lon)' },
        { name: 'lon', in: 'query', schema: { type: 'number' }, description: 'Centro de búsqueda (con lat)' },
        { name: 'radius', in: 'query', schema: { type: 'integer', minimum: 50, maximum: 5000, default: 500 }, description: 'Radio en metros' },
        { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 500, default: 50 } },
        { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, default: 0 } },
      ],
      responses: { 200: ok('Negocios, recuentos por estado de web y notas'), 400: err('Parámetros no válidos'), ...common } } },
    '/v1/zones': { get: { summary: 'Zonas cargadas (barrios, núcleos, secciones) para filtrar /v1/places', 'x-scope': 'places:read',
      parameters: [{ ...city, required: true }], responses: { 200: ok('Zonas'), 400: err('Parámetros no válidos'), ...common } } },
    '/v1/prospects': { get: { summary: 'Prospectos digitales: negocios independientes a los que podría interesar una web, app o automatización (método digital-v1)', 'x-scope': 'places:read',
      description: 'Puntuación determinista con desglose por regla. La necesidad es una HIPÓTESIS por categoría y «sin web anotada» no prueba que no tenga web. Ejemplo: ?cities=nerja,torrox&limit=20',
      parameters: [
        { name: 'cities', in: 'query', schema: { type: 'string' }, example: 'nerja,torrox', description: 'Municipios separados por comas (por defecto todos)' },
        { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 }, description: 'Total, repartido a partes iguales entre municipios' },
        { name: 'per_need', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 3 }, description: 'Máximo por tipo de necesidad y municipio (variedad)' },
      ],
      responses: { 200: ok('Prospectos con puntuación explicada'), 400: err('Parámetros no válidos'), ...common } } },
  },
} as const;
