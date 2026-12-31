# Privacidad: base técnica para la asesoría

Borrador de trabajo. No es asesoramiento jurídico. **La clínica debe aprobar esta arquitectura con asesoramiento especializado antes de producción.**

## Datos tratados

| Dato | Para qué | Quién lo ve |
|---|---|---|
| Nombre, apellidos, correo, número | Identificar la cuenta | Paciente y equipo |
| Tratamiento, ejercicios, indicaciones | Terapia (**dato de salud**) | Paciente, quien lo atiende y administración |
| Observaciones internas | Trabajo clínico (**dato de salud**) | Quien lo atiende y administración |
| Fecha y hora de cada ejercicio | Seguimiento (**dato de salud**) | Paciente, quien lo atiende y administración |
| Respuestas a cuestionarios de signos | Orientar la evaluación (**dato de salud**) | Paciente, quien lo atiende y administración |
| Peticiones de cita: motivo, franja, teléfono y comentario | Dar cita (**el motivo y el comentario pueden ser dato de salud**) | Paciente y todo el equipo |
| Preferencias: hora del recordatorio y premios de la mascota | Avisar a la hora elegida y animar a practicar | Paciente y equipo |
| Identificador push del móvil | Avisar de cambios | Solo el sistema |
| Auditoría | Responsabilidad proactiva | Administración |

El teléfono solo se recoge al pedir una cita. No se recogen dirección, fecha de nacimiento, ubicación ni analítica de uso.

## Resuelto en el código

- Consentimiento explícito, sin casilla premarcada, con fecha y versión del texto.
- Derechos desde la app: acceso, rectificación, supresión, limitación, portabilidad y oposición. La clínica los responde en la PWA.
- Al cerrar una cuenta se borra lo que no hay que conservar y se bloquea lo que sí (art. 32 LOPDGDD).
- Una cuenta puede llevar hasta seis personas a cargo de quien la crea. Cada una tiene su ficha, su número, su propio consentimiento con fecha y su declaración de representación, y se puede cerrar por separado.
- Avisos sin información clínica. El recordatorio diario solo dice «Te estoy esperando»: ni nombre, ni ejercicio, ni a quién le toca.
- Desarrollo y pruebas solo con personas ficticias.
- El juego «Misión Visión» usa pacientes inventados, no lee datos de la cuenta, no se conecta a internet y no guarda nada. Muestra a las cuatro profesionales como personajes dibujados y con su nombre: hace falta su consentimiento de imagen.

La respuesta a una solicitud de acceso o portabilidad se prepara a mano: **no hay exportación automática**.

## Decisiones para la asesoría

1. **Base jurídica.** ¿Consentimiento (art. 9.2.a RGPD) o asistencia sanitaria (art. 9.2.h)? Si es la segunda, hay que cambiar el texto y la casilla del registro.
2. **Conservación.** La Ley 41/2002 fija al menos 5 años desde el alta de cada proceso, y algunas comunidades autónomas exigen más. ¿Es esta plataforma parte de la historia clínica? El borrado definitivo al acabar el plazo no está automatizado.
3. **Menores.** Hoy la cuenta la crea un adulto que declara ser representante; nadie lo comprueba, tampoco al añadir a otra persona a la misma cuenta. Falta decidir cómo se verifica, qué ocurre al cumplir la edad para decidir por sí mismo (hoy no se puede pasar una ficha a otra cuenta) y qué se hace si los dos progenitores quieren acceso: con dos cuentas serían dos fichas distintas.
   Los premios de la mascota dependen de completar los días. Conviene valorar si ese incentivo es adecuado para menores.
4. **EIPD** (art. 35): previsiblemente necesaria por tratar datos de salud de forma sistemática.
5. **Delegado de protección de datos** y registro de actividades.
6. **Encargados** (art. 28): contrato con Supabase, Cloudflare (vídeos y, si se enciende, protección contra robots: recibe la IP y datos técnicos del navegador al entrar o registrarse), alojamiento de la PWA, correo, Expo, Apple y Google, y con quien desarrolla y mantiene la app. Revisar región (UE) y transferencias internacionales.
7. **Textos**: `apps/pacientes/src/app/aviso-privacidad.tsx` está en borrador y la app lo avisa. Al aprobarlo, cambiar `VERSION_PRIVACIDAD` en `packages/core/src/esquemas.ts`.
8. **Quién ve qué**: ¿es correcto que administración vea lo clínico? ¿Y que todo el equipo vea el motivo y el comentario de cada petición de cita?
9. **Imagen del equipo**: consentimiento para usar nombres, currículos y fotografías en la app, y qué hacer cuando alguien deje la clínica.
