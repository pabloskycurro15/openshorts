-- Claves de la API v1 (JARVIS u otras integraciones). Desde 20261230 la web no las gestiona:
-- se ejecutan en el SQL Editor de Supabase (rol postgres) o con service_role.
--
-- Crear (la clave completa se muestra UNA sola vez; sólo se guarda su SHA-256):
--   select public.api_client_create('JARVIS', array['stats:read', 'opportunities:read', 'compare:read', 'data_status:read', 'reports:read', 'places:read', 'prospects:write']);
-- Permisos posibles: stats:read, opportunities:read, compare:read, data_status:read, reports:read, places:read, prospects:write, analysis:request
--
-- Revocar (efecto inmediato):
--   select public.api_client_revoke('<id del cliente>');
--
-- Ver clientes y uso en las últimas 24 h:
select c.id, c.name, 'cp_' || c.key_prefix || '_…' as clave, c.scopes, c.active, c.created_at, c.revoked_at,
       (select count(*) from public.integration_audit_log a where a.client_id = c.id and a.created_at > now() - interval '24 hours') as llamadas_24h
  from public.integration_clients c
 order by c.created_at desc;
