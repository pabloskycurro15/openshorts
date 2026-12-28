-- Augevisión · esquema base
-- Reglas del modelo:
--  · Los tratamientos se vinculan a pacientes.id (UUID interno), nunca al correo ni al número de paciente.
--  · `privado` no se expone por la API: contiene la lógica con privilegios.
--  · Nada es accesible salvo lo que se concede de forma explícita en la migración 0003.

create schema if not exists privado;
revoke all on schema privado from public;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
-- El EXECUTE de PUBLIC es un permiso global: revocarlo "in schema" no tiene efecto.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

create type public.rol_personal as enum ('administrador', 'profesional');
create type public.estado_tratamiento as enum ('borrador', 'activo', 'pausado', 'finalizado');
create type public.estado_video as enum ('pendiente', 'listo', 'rechazado');
create type public.tipo_consentimiento as enum ('privacidad', 'tratamiento_datos_salud', 'declaracion_titular');
create type public.tipo_solicitud as enum ('acceso', 'rectificacion', 'supresion', 'limitacion', 'portabilidad', 'oposicion');
create type public.estado_solicitud as enum ('recibida', 'en_curso', 'resuelta', 'denegada');
create type public.tipo_aviso as enum ('tratamiento_nuevo', 'tratamiento_modificado');

-- Personal de la clínica ------------------------------------------------------
create table public.personal (
  id uuid primary key references auth.users (id) on delete restrict,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80),
  apellidos text not null check (char_length(btrim(apellidos)) between 1 and 120),
  correo text not null,
  rol public.rol_personal not null,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

create table privado.invitaciones (
  id uuid primary key default gen_random_uuid(),
  correo text not null check (correo = lower(correo)),
  rol public.rol_personal not null,
  huella_token bytea not null unique,
  creada_por uuid references public.personal (id),
  creada_en timestamptz not null default now(),
  caduca_en timestamptz not null default now() + interval '72 hours',
  usada_en timestamptz,
  anulada_en timestamptz
);

-- Pacientes -------------------------------------------------------------------
create table public.pacientes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid unique references auth.users (id) on delete set null,
  numero text not null unique check (numero ~ '^AV-[0-9]{4}-[0-9]{3}$'),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80),
  apellidos text not null check (char_length(btrim(apellidos)) between 1 and 120),
  correo text not null,
  notificaciones boolean not null default true,
  creado_en timestamptz not null default now(),
  -- Bloqueo del art. 32 LOPDGDD: cuenta cerrada, datos conservados solo por obligación legal.
  bloqueado_en timestamptz
);
create index pacientes_creado_idx on public.pacientes (creado_en desc);

create table public.consentimientos (
  id bigint generated always as identity primary key,
  paciente_id uuid not null references public.pacientes (id) on delete cascade,
  tipo public.tipo_consentimiento not null,
  version text not null check (char_length(version) between 1 and 40),
  valor text check (char_length(valor) <= 60),
  aceptado_en timestamptz not null default now(),
  retirado_en timestamptz
);
create index consentimientos_paciente_idx on public.consentimientos (paciente_id);

-- Qué profesional atiende a qué paciente: es la llave de los datos clínicos.
create table public.equipo_paciente (
  paciente_id uuid not null references public.pacientes (id) on delete cascade,
  personal_id uuid not null references public.personal (id) on delete cascade,
  desde timestamptz not null default now(),
  primary key (paciente_id, personal_id)
);
create index equipo_paciente_personal_idx on public.equipo_paciente (personal_id);

-- Biblioteca de vídeos --------------------------------------------------------
create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique check (char_length(btrim(nombre)) between 1 and 60),
  orden smallint not null default 0
);
insert into public.categorias (nombre, orden) values
  ('Acomodación', 1), ('Vergencias', 2), ('Motricidad ocular', 3),
  ('Percepción visual', 4), ('Visión periférica', 5), ('Coordinación ojo-mano', 6);

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(btrim(titulo)) between 1 and 120),
  descripcion text not null default '' check (char_length(descripcion) <= 2000),
  categoria_id uuid references public.categorias (id) on delete set null,
  ruta text not null unique check (ruta ~ '^[0-9a-f-]{36}\.(mp4|webm|mov)$'),
  tipo_mime text not null check (tipo_mime in ('video/mp4', 'video/webm', 'video/quicktime')),
  tamano_bytes bigint not null check (tamano_bytes between 1 and 524288000),
  duracion_s integer check (duracion_s between 1 and 7200),
  estado public.estado_video not null default 'pendiente',
  subido_por uuid references public.personal (id) default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index videos_categoria_idx on public.videos (categoria_id);

-- Tratamientos ----------------------------------------------------------------
create table public.tratamientos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.pacientes (id) on delete restrict,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 120),
  indicaciones text not null default '' check (char_length(indicaciones) <= 4000),
  estado public.estado_tratamiento not null default 'borrador',
  fecha_inicio date not null default (now() at time zone 'Europe/Madrid')::date,
  fecha_fin date,
  -- [{"desde": fecha, "hasta": fecha|null}] — lo mantiene un disparador; evita contar como incumplidos los días en pausa.
  pausas jsonb not null default '[]',
  creado_por uuid references public.personal (id) default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (fecha_fin is null or fecha_fin >= fecha_inicio),
  unique (id, paciente_id)
);
create index tratamientos_paciente_idx on public.tratamientos (paciente_id, estado);

-- Observaciones internas: tabla aparte porque RLS filtra filas, no columnas.
create table public.observaciones (
  tratamiento_id uuid primary key references public.tratamientos (id) on delete cascade,
  texto text not null check (char_length(texto) <= 8000),
  actualizado_por uuid references public.personal (id) default auth.uid(),
  actualizado_en timestamptz not null default now()
);

create table public.ejercicios (
  id uuid primary key default gen_random_uuid(),
  tratamiento_id uuid not null,
  paciente_id uuid not null,
  video_id uuid references public.videos (id) on delete restrict,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 120),
  descripcion text not null default '' check (char_length(descripcion) <= 2000),
  instrucciones text not null default '' check (char_length(instrucciones) <= 4000),
  indicaciones text not null default '' check (char_length(indicaciones) <= 2000),
  duracion_min smallint not null check (duracion_min between 1 and 120),
  repeticiones smallint not null default 1 check (repeticiones between 1 and 200),
  -- Frecuencia: días ISO (1 = lunes … 7 = domingo) y sesiones por día.
  dias_semana smallint[] not null default '{1,2,3,4,5,6,7}'
    check (cardinality(dias_semana) between 1 and 7 and dias_semana <@ '{1,2,3,4,5,6,7}'::smallint[]),
  veces_dia smallint not null default 1 check (veces_dia between 1 and 6),
  orden smallint not null default 0,
  desde date not null default (now() at time zone 'Europe/Madrid')::date,
  retirado_en timestamptz,
  -- La clave compuesta impide que un ejercicio apunte al tratamiento de otro paciente.
  foreign key (tratamiento_id, paciente_id) references public.tratamientos (id, paciente_id) on delete cascade,
  unique (id, paciente_id)
);
create index ejercicios_tratamiento_idx on public.ejercicios (tratamiento_id);
create index ejercicios_paciente_idx on public.ejercicios (paciente_id);
create index ejercicios_video_idx on public.ejercicios (video_id);

create table public.realizaciones (
  id uuid primary key,
  ejercicio_id uuid not null,
  paciente_id uuid not null,
  fecha date not null,
  completado_en timestamptz not null default now(),
  foreign key (ejercicio_id, paciente_id) references public.ejercicios (id, paciente_id) on delete restrict
);
create index realizaciones_paciente_idx on public.realizaciones (paciente_id, fecha desc);
create index realizaciones_ejercicio_idx on public.realizaciones (ejercicio_id, fecha);

-- Avisos push (bandeja de salida) ---------------------------------------------
create table public.dispositivos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  token text not null unique check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,80}\]$'),
  plataforma text not null check (plataforma in ('ios', 'android')),
  visto_en timestamptz not null default now()
);
create index dispositivos_usuario_idx on public.dispositivos (usuario_id);

create table privado.avisos (
  id bigint generated always as identity primary key,
  paciente_id uuid not null references public.pacientes (id) on delete cascade,
  tipo public.tipo_aviso not null,
  creado_en timestamptz not null default now(),
  enviar_desde timestamptz not null default now(),
  reservado_en timestamptz,
  enviado_en timestamptz,
  intentos smallint not null default 0
);
-- Varias modificaciones seguidas producen un solo aviso.
create unique index avisos_pendiente_unico on privado.avisos (paciente_id, tipo) where enviado_en is null;

-- Derechos RGPD ---------------------------------------------------------------
create table public.solicitudes_privacidad (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.pacientes (id) on delete cascade,
  tipo public.tipo_solicitud not null,
  detalle text not null default '' check (char_length(detalle) <= 2000),
  estado public.estado_solicitud not null default 'recibida',
  respuesta text check (char_length(respuesta) <= 2000),
  creada_en timestamptz not null default now(),
  resuelta_en timestamptz,
  resuelta_por uuid references public.personal (id)
);
create unique index solicitud_abierta_unica on public.solicitudes_privacidad (paciente_id, tipo)
  where estado in ('recibida', 'en_curso');

-- Auditoría (solo inserción) y control de intentos ------------------------------
create table public.auditoria (
  id bigint generated always as identity primary key,
  ocurrido_en timestamptz not null default now(),
  categoria text not null check (categoria in ('datos', 'acceso', 'seguridad')),
  accion text not null,
  entidad text,
  entidad_id text,
  paciente_id uuid,
  actor_id uuid,
  actor text not null,
  detalle jsonb not null default '{}'
);
create index auditoria_fecha_idx on public.auditoria (ocurrido_en desc);
create index auditoria_paciente_idx on public.auditoria (paciente_id, ocurrido_en desc);

create table privado.intentos (
  clave text primary key,
  fallos integer not null default 0,
  desde timestamptz not null default now(),
  bloqueado_hasta timestamptz
);
