-- Avatar que elige el paciente. Solo admite los de la app: no se suben imágenes.
alter table public.pacientes add column avatar text not null default 'ojo-azul' check (avatar in
  ('ojo-azul', 'ojo-morado', 'ojo-lila', 'ojo-noche', 'estrella', 'corazon', 'gato', 'buho', 'guino', 'gafas', 'lupa', 'letras'));
grant update (avatar) on public.pacientes to authenticated;
