# pf-core

Código común de PF RESEARCH, PF ANALYSIS, PF DESIGN y PF DEV: servidor, panel, encargos, versiones, aprobación con clave, conexiones y modelos de IA opcionales. **No es un agente** y no se arranca.

Cada agente lleva su propia copia, para poder desplegarse solo. Los cambios se hacen aquí y se copian:

```bash
node pf-core/sync.mjs           # copia el núcleo a los agentes
node pf-core/sync.mjs --check   # falla si alguna copia es distinta (lo comprueba la CI)
cd pf-core && npm test
```

Otros agentes usan solo una pieza: PF MARKETING la lectura segura de webs (`webread.js`), y PF CONTACT RESEARCHER el lector de HTML (`html.js`) y la búsqueda en CITYPULSE (`citypulse.js`).
