# JARVIS 2.0 — Plan maestro

El usuario pidió saltarse el análisis largo. Esto resume de dónde se partía, qué se ha hecho y qué falta. El detalle de lo
anterior está en [AUDITORIA-2.0.md](AUDITORIA-2.0.md).

## Punto de partida (1.9.0) y resultado (2.0.0)
| Parte del encargo | Antes | Ahora |
|---|---|---|
| Supervisor central | Hecho | Igual, con autoevaluación al terminar |
| Varias IAs, respaldo y presupuesto | Hecho | Igual |
| Memoria | Hecha | Ampliada como Mi cerebro |
| Agentes | Supervisor, Home, 8 internos y 14 PF | Se suman 8 |
| Trabajos en segundo plano | Hechos | Se suman reintentos de fallos pasajeros |
| Rutinas | Automatizaciones y Piloto | Se suman 5 plantillas con datos reales |
| Palmada, bloqueo y estados | No existían | Hechos |
| Permisos | Por agente | Se suman 5 niveles |
| Avisos | Hechos | Agrupación configurable |

## Orden seguido
1. Estados y bloqueo. 2. Mi cerebro. 3. Agentes y niveles. 4. Vigilancia, recuperación e informes. 5. Interfaz. 6. Pruebas y app de Mac.

## Dependencias
Ninguna nueva.

## Riesgos y límites
- La palmada no funciona con la app cerrada del todo, ni en el iPhone con la app en segundo plano.
- Con el equipo apagado o suspendido, JARVIS no trabaja. Para eso haría falta un servidor ([SERVIDOR.md](SERVIDOR.md)).
- Una passkey vale para la dirección en la que se crea; al entrar por otra hay que registrarla de nuevo.
- Las reglas de Mi cerebro entienden frases habituales, no cualquier frase. Para el resto hace falta una clave de IA.

## Comprobado y sin comprobar
Ver [TESTING.md](TESTING.md). Queda pendiente lo que exige un Mac, un micrófono o una IA de verdad.
