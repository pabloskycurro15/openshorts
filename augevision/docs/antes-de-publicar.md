# Antes de publicar

Ningún paciente real hasta completar los apartados 1 a 4.

## 1. Infraestructura (antes de crear producción)

- [ ] Dominio: titular, registrador con segundo factor, bloqueo de transferencia.
- [ ] DNS: revisar todos los registros y eliminar los que no se reconozcan.
- [ ] Correo de la clínica: contraseñas nuevas, segundo factor, reglas de reenvío y accesos de terceros.
- [ ] Proveedores: lista de cuentas, personas con acceso y bajas pendientes.
- [ ] Equipos del personal: analizados antes de crear las cuentas nuevas.
- [ ] Instalaciones anteriores: revisadas e independientes. No se reutiliza nada de ellas.
- [ ] Secretos nuevos en un gestor de contraseñas.

## 2. Privacidad

- [ ] Decisiones de `privacidad.md` resueltas y textos aprobados.
- [ ] EIPD, registro de actividades y contratos con encargados.

## 3. Seguridad

- [ ] Auditoría independiente de backend y PWA (ASVS 5.0) y de la app (MASVS), con hallazgos corregidos.
- [ ] **Volver a activar el correo** si se probó sin él: «Confirm email» en Supabase y `SIN_CORREO`/`EXPO_PUBLIC_SIN_CORREO` vacías. Sin confirmarlo, cualquiera puede crear una cuenta con el correo de otra persona y nadie puede recuperar su contraseña.
- [ ] Encender la protección contra robots (`captcha.md`): está en el código, apagada. Decidir también si se contrata el plan Team de Supabase para el bloqueo por cuenta.
- [ ] Decidir análisis antivirus de los vídeos.
- [ ] Restauración probada con la configuración de producción.
- [ ] Alertas y contactos de incidente probados con un simulacro.

## 4. Producto

- [ ] Logotipo oficial en formato vectorial (el actual procede de un vídeo de la clínica, 806 px).
- [ ] Licencia de las fotografías de archivo y consentimiento de las personas que aparecen.
- [ ] Revisión clínica de los contenidos y de los dos textos de ortoqueratología en borrador, que se contradicen en los límites de graduación.
- [ ] Vídeos reales y revisión clínica de los textos. Retirar los seis de muestra, cuyo título termina en «(ejemplo)», y los planes que los usan (los genera `scripts/videos-ejemplo.mjs`). Quitar también `EXPO_PUBLIC_EJEMPLOS` y la carpeta `apps/pacientes/public/ejemplos`. Con esa variable, quien no tiene plan ve un tratamiento ficticio (`apps/pacientes/src/lib/ejemplo.ts`) que no llega a la clínica.
   Los números de paciente siguen el orden de registro: borrar las cuentas de prueba y poner `privado.contador_pacientes.ultimo` a 0 para que el primer paciente real sea el AV-0001.
- [ ] Pruebas en móviles reales: registro, vídeo, pantalla completa, avisos con la app cerrada, recordatorio diario (hora exacta, cambio de hora, ya hecho hoy, dos personas en la cuenta), sin conexión, letra grande, VoiceOver y TalkBack.
- [ ] Prueba con pocas personas voluntarias, con seguimiento cercano.

## 5. Tiendas

- [ ] Apple Developer y Google Play Console a nombre de la clínica (cuenta de organización: requiere número D-U-N-S).
- [ ] URL pública de política de privacidad y de soporte.
- [ ] Página web pública para pedir la eliminación de la cuenta (Google la exige además de la opción en la app). **Falta crearla.**
- [ ] Declaraciones de privacidad: nombre, correo, identificador, salud; vinculados a la persona; sin rastreo.
- [ ] Declaración de apps de salud en Google Play y cuenta de prueba para la revisión de Apple.
- [ ] Asesorarse sobre si la app es producto sanitario (Reglamento UE 2017/745): depende de la finalidad que se declare.
- [ ] Capturas con datos ficticios, descripción e icono.
