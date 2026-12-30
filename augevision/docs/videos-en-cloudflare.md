# Vídeos en Cloudflare R2

Preparado y apagado: mientras no exista el secreto `av_r2`, los vídeos siguen en Supabase Storage y no cambia nada.

## Cómo funciona

- El cubo es privado, sin dominio público. Solo se entra con un enlace firmado, que vale para un archivo, una operación y un tiempo.
- Los enlaces los firma la base de datos (migración 13), con la misma regla que protege Supabase Storage. Las claves están cifradas en Vault y no llegan a ninguna aplicación.

| Operación | Función | Quién | Duración |
|---|---|---|---|
| Ver | `enlace_video` | Quien tiene el vídeo en un plan activo, y el personal | 30 min |
| Subir | `enlace_subir_video` | Quien reservó la ruta, una sola vez y con el tipo declarado | 1 h |
| Borrar | `enlace_borrar_video` | El personal, solo archivos rechazados o fuera de la biblioteca | 1 min |

- `validar-video` lee el principio del archivo y su tamaño, igual que antes. Lo que no es un vídeo se borra.
- Cada vídeo recuerda dónde está (`videos.almacen`), así que pueden convivir los dos sitios.
- Quien tenga un enlace puede usarlo o reenviarlo hasta que caduque. Pasa lo mismo con Supabase.

## Encenderlo

1. **La clínica** abre su cuenta de Cloudflare y activa R2. Pide tarjeta.
2. Crear el cubo con jurisdicción **UE** y sin acceso público.
3. Crear una clave de R2 con permiso «Object Read & Write» limitada a ese cubo.
4. CORS del cubo, con la dirección real de la app del personal:
   ```json
   [{ "AllowedOrigins": ["https://APP-DEL-PERSONAL"], "AllowedMethods": ["PUT"], "AllowedHeaders": ["content-type", "if-none-match"], "MaxAgeSeconds": 3600 }]
   ```
5. Aplicar la migración 13, desplegar `validar-video` y publicar las dos apps, la del personal con `ORIGEN_VIDEOS=https://CUENTA.eu.r2.cloudflarestorage.com`. Con el interruptor apagado se puede hacer antes.
6. Encender, en el editor SQL de Supabase. No guardar esta orden con los valores puestos:
   ```sql
   select vault.create_secret('{"url":"https://CUENTA.eu.r2.cloudflarestorage.com/CUBO","id":"ID","clave":"CLAVE","activo":true}', 'av_r2');
   ```
7. Subir un vídeo, verlo como paciente y borrarlo. Después, pasar los que ya había.

**Apagarlo:** poner `"activo": false`. Los vídeos nuevos vuelven a Supabase y los de R2 se siguen viendo. No borrar el secreto mientras quede alguno en R2.

## Pruebas

`npm run test:r2` usa el simulador oficial de Cloudflare, que comprueba las firmas. Cubre paciente ajeno, plan finalizado, enlace caducado o manipulado, archivo falso, segunda subida y acceso a las claves.
Los recorridos completos con el interruptor encendido: `node scripts/almacen-local.mjs <orden>`.

**Sin probar** hasta tener una cuenta: el R2 real, su CORS, los móviles reales y muchas personas viendo vídeos a la vez.
