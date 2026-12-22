// EJEMPLOS FICTICIOS DE DEMOSTRACIÓN. Ningún negocio, persona ni resultado es real.
// «Villaficticia» no existe. Los resultados de pruebas son inventados para ilustrar el circuito.
// Cada ejemplo es una lista de versiones: la primera abre el trabajo y las siguientes son correcciones.

const WEB_REQ = {
  text: 'Crea una web para la peluquería [DEMO] Rizos de Villaficticia con: inicio, servicios, galería y contacto. Debe tener diseño adaptable a móviles y un botón de reservar cita. Sin precios.',
  demo: true,
}
const webV1 = `<!doctype html>
<html><head><meta charset="utf-8"><title>Rizos</title></head>
<body>
<nav><a href="#inicio">Inicio</a> <a href="#servicios">Servicios</a> <a href="#contacto">Contacto</a></nav>
<section id="inicio"><h1>[DEMO] Peluquería Rizos</h1><p>Lorem ipsum dolor sit amet.</p><img src="local.jpg"></section>
<section id="servicios"><h2>Servicios</h2><ul><li>Corte de pelo: 25 €</li><li>Tinte</li></ul></section>
<a href="#" class="btn">Reservar cita</a>
<section id="contacto"><h2>Contacto</h2><p>Calle Ficticia 1, Villaficticia</p></section>
</body></html>`
const webV2 = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>[DEMO] Peluquería Rizos · Villaficticia</title><meta name="description" content="Peluquería de ejemplo (ficticia)">
<link rel="stylesheet" href="styles.css"></head>
<body>
<nav><a href="#inicio">Inicio</a> <a href="#servicios">Servicios</a> <a href="#galeria">Galería</a> <a href="#contacto">Contacto</a></nav>
<section id="inicio"><h1>[DEMO] Peluquería Rizos</h1><p>Cortes, color y peinados en el centro de Villaficticia.</p><img src="local.jpg" alt="Interior del salón"></section>
<section id="servicios"><h2>Servicios</h2><ul><li>Corte de pelo</li><li>Tinte y mechas</li><li>Peinados para eventos</li></ul></section>
<section id="galeria"><h2>Galería</h2><img src="trabajo1.jpg" alt="Corte bob"><img src="trabajo2.jpg" alt="Mechas balayage"></section>
<section id="contacto"><h2>Contacto</h2><p>Calle Ficticia 1, Villaficticia · <a href="tel:+34600000000">600 000 000</a></p>
<a href="https://reservas.example/rizos" class="btn">Reservar cita</a></section>
<footer><a href="aviso-legal.html">Aviso legal</a> · <a href="privacidad.html">Privacidad</a> · <a href="cookies.html">Cookies</a></footer>
</body></html>`
const css = 'body{font-family:system-ui;margin:0;color:#222;background:#fff}.btn{color:#fff;background:#b4530a;padding:12px 18px}@media (max-width:600px){nav{display:flex;flex-direction:column}}'

const opp = (id, name, phone, extra = {}) => ({ id, name, municipality: 'Villaficticia', score: 70, band: 'alta', service: 'web', serviceName: 'Creación de página web', example: true, phone, source: 'pf-contact-researcher', scoreReasons: ['[hecho] Teléfono confirmado', '[estimación] No se encontró web (no prueba que no tenga)'], ...extra })

const emailReq = { text: 'Escribe un correo comercial para [DEMO] Peluquería Aurora ofreciendo una web. Máximo 150 palabras. En español.', demo: true }

const pwaReq = {
  text: 'App de reservas para la peluquería (PWA)',
  requirements: [
    { text: 'Calendario de citas', essential: true },
    { text: 'Recordatorios por correo' },
    { text: 'Funcionar sin conexión (PWA)', essential: true },
    { text: 'Debe tener pruebas automáticas', essential: true },
  ],
  demo: true,
}
const pwaFiles = (sw, icons) => ({
  'index.html': '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>[DEMO] Reservas Rizos</title><link rel="manifest" href="manifest.json"><style>@media (max-width:600px){main{padding:8px}}</style></head><body><main><h1>Calendario de citas</h1><div id="calendario"></div><button id="reservar">Reservar</button></main><script src="app.js"></script></body></html>',
  'manifest.json': JSON.stringify({ name: '[DEMO] Reservas Rizos', start_url: '/', display: 'standalone', icons: icons ? [{ src: 'icon-192.png', sizes: '192x192' }] : [] }),
  'app.js': `// Calendario de citas y recordatorios por correo (demo)\nexport function citasLibres(dia) { return [] }\nexport function recordatorio(cita) { return { tipo: 'correo', cita } }\n${sw ? "if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js')\n" : ''}`,
  'test/app.test.js': "import { citasLibres } from '../app.js'\n// pruebas de ejemplo",
})

const budget = (iva, total) => ({ cliente: '[DEMO] Peluquería Rizos', items: [{ concepto: 'Diseño de la web', cantidad: 1, precio: 400, total: 400 }, { concepto: 'Reserva online (configuración)', cantidad: 1, precio: 150, total: 150 }, { concepto: 'Mantenimiento mensual', cantidad: 3, precio: 30, total: 90 }], subtotal: 640, taxRate: 21, iva, total, condiciones: 'IVA incluido en el total. Válido 30 días. Forma de pago: 50% al empezar y 50% al entregar.' })

export const DEMO_EXAMPLES = [
  {
    key: 'A', title: '[DEMO] Ejemplo A · Web de peluquería', project: 'Demo Rizos', sourceAgent: 'programming-agent', workType: 'web',
    versions: [
      { request: WEB_REQ, result: webV1 },
      { result: null, files: { 'index.html': webV2, 'styles.css': css, 'aviso-legal.html': '<h1>Aviso legal</h1>', 'privacidad.html': '<h1>Privacidad</h1>', 'cookies.html': '<h1>Cookies</h1>' } },
    ],
  },
  {
    key: 'B', title: '[DEMO] Ejemplo B · Investigación comercial de PF COMMERCE', project: 'Demo Rizos', sourceAgent: 'pf-commerce', workType: 'investigacion',
    versions: [{
      request: { text: 'Busca 20 peluquerías de Villaficticia que puedan necesitar una web', demo: true },
      result: {
        agent: 'pf-commerce', example: true, counts: { received: 6, scored: 5 },
        opportunities: [
          opp('opp_1', '[DEMO] Peluquería Aurora', '+34 600 000 001'),
          opp('opp_2', '[DEMO] Barbería El Puerto', '+34 600 000 002'),
          opp('opp_3', '[DEMO] Aurora Peluquería (sucursal)', '600000001'),
          opp('opp_4', '[DEMO] Estilistas Marina', '+34 600 000 004', { source: undefined }),
          opp('opp_5', '[DEMO] Salón Nácar', '+34 600 000 005', { scoreReasons: [] }),
        ],
      },
    }],
  },
  {
    key: 'C', title: '[DEMO] Ejemplo C · Correo comercial de PF EMAIL WRITER', project: 'Demo Aurora', sourceAgent: 'pf-email-writer', workType: 'email',
    versions: [{
      request: emailReq,
      meta: { businessName: '[DEMO] Peluquería Aurora' },
      result: {
        subject: 'Una web para Peluquería Aurora',
        recipient: '',
        businessName: '[DEMO] Peluquería Aurora',
        body: 'Hola, equipo de Peluquería Aurora:\n\nSomos la mejor agencia de Villaficticia y hemos visto que todavía no tenéis web. Con una web sencilla aumentarás tus clientes un 40% en tres meses, garantizado.\n\nPodemos prepararla en pocos días con vuestros servicios, horario y un botón para pedir cita.\n\n¿Os parece si os lo explicamos en una llamada de diez minutos?\n\nUn saludo,\nEquipo de PF Digital (ejemplo)',
        example: true,
      },
    }],
  },
  {
    key: 'D', title: '[DEMO] Ejemplo D · App de reservas (PWA)', project: 'Demo Rizos', sourceAgent: 'programming-agent', workType: 'app',
    versions: [
      { request: pwaReq, files: pwaFiles(false, false), artifacts: { tests: { passed: 10, failed: 2, command: 'npm test (resultado FICTICIO)', failures: [{ name: 'reserva en día festivo', message: 'se permite reservar' }, { name: 'recordatorio', message: 'no se genera el correo' }] } } },
      { files: pwaFiles(true, false), artifacts: { tests: { passed: 11, failed: 1, command: 'npm test (resultado FICTICIO)', failures: [{ name: 'recordatorio', message: 'no se genera el correo' }] } } },
      { files: pwaFiles(true, true), artifacts: { tests: { passed: 11, failed: 1, command: 'npm test (resultado FICTICIO)', failures: [{ name: 'recordatorio', message: 'no se genera el correo' }] } } },
    ],
  },
  {
    key: 'E', title: '[DEMO] Ejemplo E · Presupuesto', project: 'Demo Rizos', sourceAgent: 'pf-commerce', workType: 'presupuesto',
    versions: [
      { request: { text: 'Prepara el presupuesto de la web con reserva online y tres meses de mantenimiento, con IVA', demo: true }, result: budget(128, 768) },
      { result: budget(134.4, 774.4) },
    ],
  },
]
