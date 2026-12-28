-- Ejecutar una vez por entorno desde el editor SQL, sustituyendo los dos valores.
-- El secreto debe ser el mismo AVISOS_SECRETO guardado en las Edge Functions (openssl rand -hex 32).
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select vault.create_secret('https://REFERENCIA.supabase.co', 'av_url');
select vault.create_secret('SECRETO_DE_64_CARACTERES', 'av_avisos_secreto');

select cron.schedule('augevision-avisos', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'av_url') || '/functions/v1/enviar-avisos',
    headers := jsonb_build_object('content-type', 'application/json',
      'x-avisos-secreto', (select decrypted_secret from vault.decrypted_secrets where name = 'av_avisos_secreto')),
    body := '{}'::jsonb)
  where exists (select 1 from privado.avisos where enviado_en is null);
$$);
select cron.schedule('augevision-mantenimiento', '40 3 * * *', 'select privado.mantenimiento()');
