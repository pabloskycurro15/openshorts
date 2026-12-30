-- Vídeos en Cloudflare R2, detrás de un interruptor. Sin él, todo sigue en Supabase Storage.
-- Interruptor: el secreto `av_r2` de Vault, {"url":"https://CUENTA.eu.r2.cloudflarestorage.com/CUBO","id":"…","clave":"…","activo":true}.
-- Con "activo": false los vídeos nuevos vuelven a Supabase y los que ya están en R2 se siguen viendo.

-- Las claves no salen de aquí: ninguna función devuelve este valor a quien llama.
create function privado.r2() returns jsonb
language plpgsql stable security definer set search_path = '' as $$ begin return (
  select s.decrypted_secret::jsonb from vault.decrypted_secrets s where s.name = 'av_r2'); end $$;
revoke execute on function privado.r2() from public, anon, authenticated;

create function privado.almacen_nuevo() returns text
language plpgsql stable security definer set search_path = '' as $$ begin
  return case when (privado.r2() ->> 'activo')::boolean then 'r2' else 'supabase' end; end $$;
revoke execute on function privado.almacen_nuevo() from public, anon;
grant execute on function privado.almacen_nuevo() to authenticated;

-- Dónde está cada vídeo. Lo decide el servidor: `authenticated` no tiene permiso para escribir esta columna.
alter table public.videos add column almacen text not null default 'supabase' check (almacen in ('supabase', 'r2'));
alter table public.videos alter column almacen set default privado.almacen_nuevo();

-- Enlace firmado (AWS Signature V4): sirve para un solo archivo, una sola operación y un tiempo.
create function privado.firmar_r2(p_metodo text, p_ruta text, p_segundos int, p_cabeceras jsonb default '{}') returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  c jsonb := privado.r2();
  url text[] := regexp_match(c ->> 'url', '^(https?://([^/]+))(/.*[^/])/?$');
  hora text := to_char(now() at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"');
  ambito text[] := array[left(hora, 8), 'auto', 's3', 'aws4_request'];
  firmadas text; cabeceras text; consulta text; firma bytea; parte text;
begin
  if url is null then raise exception 'El almacén de vídeos no está configurado'; end if;
  select string_agg(x.k, ';' order by x.k collate "C"), string_agg(x.k || ':' || x.v || E'\n', '' order by x.k collate "C")
    into firmadas, cabeceras from jsonb_each_text(p_cabeceras || jsonb_build_object('host', url[2])) x (k, v);
  consulta := 'X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=' || (c ->> 'id') || '%2F' || array_to_string(ambito, '%2F')
    || '&X-Amz-Date=' || hora || '&X-Amz-Expires=' || p_segundos || '&X-Amz-SignedHeaders=' || replace(firmadas, ';', '%3B');
  firma := convert_to('AWS4' || (c ->> 'clave'), 'UTF8');
  foreach parte in array ambito loop firma := extensions.hmac(convert_to(parte, 'UTF8'), firma, 'sha256'); end loop;
  firma := extensions.hmac(convert_to(concat_ws(E'\n', 'AWS4-HMAC-SHA256', hora, array_to_string(ambito, '/'),
    encode(sha256(convert_to(concat_ws(E'\n', p_metodo, url[3] || '/' || p_ruta, consulta, cabeceras, firmadas, 'UNSIGNED-PAYLOAD'), 'UTF8')), 'hex')), 'UTF8'), firma, 'sha256');
  return url[1] || url[3] || '/' || p_ruta || '?' || consulta || '&X-Amz-Signature=' || encode(firma, 'hex');
end $$;
revoke execute on function privado.firmar_r2(text, text, int, jsonb) from public, anon, authenticated;

-- Ver: la misma regla que protege Storage. Nulo si no hay permiso o si el vídeo no está en R2.
create function public.enlace_video(p_ruta text) returns text
language plpgsql stable security definer set search_path = '' as $$ begin
  if not exists (select 1 from public.videos v where v.ruta = p_ruta and v.almacen = 'r2') or not privado.puede_ver_archivo(p_ruta) then return null; end if;
  return privado.firmar_r2('GET', p_ruta, 1800);
end $$;

-- Subir: solo quien reservó la ruta y mientras siga pendiente. `if-none-match` impide cambiar el archivo después de validarlo.
create function public.enlace_subir_video(p_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v public.videos;
begin
  if not privado.es_personal() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into v from public.videos where id = p_id and almacen = 'r2' and estado = 'pendiente' and subido_por = auth.uid();
  if v.id is null then return null; end if;
  return privado.firmar_r2('PUT', v.ruta, 3600, jsonb_build_object('content-type', v.tipo_mime, 'if-none-match', '*'));
end $$;

-- Borrar: solo archivos rechazados o que ya no están en la biblioteca.
create function public.enlace_borrar_video(p_ruta text) returns text
language plpgsql stable security definer set search_path = '' as $$ begin
  if not privado.es_personal() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if privado.r2() is null or p_ruta !~ '^[0-9a-f-]{36}\.(mp4|webm|mov)$'
    or exists (select 1 from public.videos v where v.ruta = p_ruta and v.estado <> 'rechazado') then return null; end if;
  return privado.firmar_r2('DELETE', p_ruta, 60);
end $$;

revoke execute on function public.enlace_video(text), public.enlace_subir_video(uuid), public.enlace_borrar_video(text) from public, anon;
grant execute on function public.enlace_video(text), public.enlace_subir_video(uuid), public.enlace_borrar_video(text) to authenticated;
