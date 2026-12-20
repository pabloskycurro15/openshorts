-- Concede acceso de administrador a un usuario YA creado en Supabase Auth.
-- Ejecutar en el SQL Editor del proyecto (rol postgres), sustituyendo el email.
-- Es la única forma de obtener acceso: no hay registro público.
insert into public.app_admins (user_id)
select id from auth.users where email = 'TU_EMAIL_AQUI'
on conflict do nothing
returning user_id;
