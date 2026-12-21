-- Índices redundantes detectados por el asesor de rendimiento:
--  - assistant_messages_run_idx: idéntico a assistant_messages_agent_run_idx.
--  - assistant_messages_conversation_idx: cubierto por assistant_messages_conv_idx (conversation_id, id).
--  - integration_audit_log_client_idx: cubierto por integration_audit_client_idx (client_id, created_at).
-- Las claves ajenas siguen cubiertas por el prefijo de los índices que se conservan.
drop index if exists public.assistant_messages_run_idx;
drop index if exists public.assistant_messages_conversation_idx;
drop index if exists public.integration_audit_log_client_idx;
