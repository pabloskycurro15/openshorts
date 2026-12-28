# Copias, recuperación e incidentes

## Copias

| Qué | Cómo | Objetivo propuesto |
|---|---|---|
| Base de datos | PITR de Supabase y volcado diario cifrado con `age`, en otro proveedor y otra cuenta | Perder como mucho 1 h; volver en 4 h |
| Vídeos | Copia semanal del bucket. La copia de la base **no los incluye** | 1 semana |
| Claves | Gestor de contraseñas de la clínica, con dos personas autorizadas | — |

La clave privada de `age` nunca se guarda junto a las copias.
`npm run test:restauracion` cifra una copia, comprueba que con otra clave no se abre, la restaura y compara contenido, políticas y permisos. Está probado con la base local; **hay que repetirlo con producción antes de abrir y cada trimestre**.

## Si ocurre algo

1. **Contener.** Desactiva a la persona afectada (PWA, Equipo). Si es general, pausa la API en Supabase. No borres nada.
2. **Conservar pruebas.** Exporta auditoría y registros de Auth, API y alojamiento. Anota horas y decisiones.
3. **Cortar.** Rota la clave JWT (cierra todas las sesiones), las claves de API, `AVISOS_SECRETO`, SMTP, Expo y la base de datos.
4. **Valorar.** Qué datos, de cuántas personas y con qué riesgo.
5. **Notificar.** A la AEPD, en 72 h desde que se conoce, salvo que sea improbable que haya riesgo (art. 33 RGPD). A los pacientes, sin demora, si el riesgo es alto (art. 34).
6. **Recuperar** en infraestructura limpia desde una copia anterior al incidente y pasar todas las pruebas antes de abrir.
7. **Aprender.** Causa, corrección y prueba automática que la detecte.

Por rellenar: responsable técnico, responsable de la clínica, asesoría o DPD y teléfonos de proveedores.
