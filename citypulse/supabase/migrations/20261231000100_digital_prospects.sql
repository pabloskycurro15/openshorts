-- Prospectos digitales (método digital-v1): negocios a los que PODRÍA interesar una web,
-- una app o una automatización. Reglas deterministas y explicadas; sin IA.
--
-- Naturaleza de cada parte de la respuesta:
--   - Datos del negocio (nombre, categoría, dirección, horario, web anotada): HECHOS de OpenStreetMap.
--   - «Sin web anotada»: DESCONOCIDO (OSM es incompleto; hay que verificar).
--   - Necesidad sugerida: HIPÓTESIS típica de su categoría, no una necesidad comprobada.
--   - Puntuación: suma fija de reglas; ordena a quién estudiar primero, no mide interés real.
-- Sólo fuentes OSM (puntos de interés de negocios) y negocios independientes (sin brand).
-- Se excluyen servicios públicos. Sin datos de contacto.

create or replace function public.digital_need_rules()
returns table (category text, need_code text, need_label text, tier_points integer)
language sql
immutable
set search_path = ''
as $$
  select * from (values
    -- Citas: agenda online y recordatorios automáticos
    ('hairdresser', 'citas', 'Reserva de citas online y recordatorios automáticos', 30),
    ('beauty', 'citas', 'Reserva de citas online y recordatorios automáticos', 30),
    ('massage', 'citas', 'Reserva de citas online y recordatorios automáticos', 30),
    ('tattoo', 'citas', 'Reserva de citas online y recordatorios automáticos', 30),
    ('dentist', 'citas', 'Reserva de citas online y recordatorios automáticos', 30),
    ('doctors', 'citas', 'Reserva de citas online y recordatorios automáticos', 30),
    ('clinic', 'citas', 'Reserva de citas online y recordatorios automáticos', 30),
    ('physiotherapist', 'citas', 'Reserva de citas online y recordatorios automáticos', 30),
    ('veterinary', 'citas', 'Reserva de citas online y recordatorios automáticos', 30),
    ('optician', 'citas', 'Reserva de citas online y recordatorios automáticos', 30),
    ('fitness_centre', 'socios', 'Reserva de clases y app de socios', 30),
    ('sports_centre', 'socios', 'Reserva de clases y app de socios', 30),
    -- Restauración
    ('restaurant', 'restauracion', 'Web con carta digital, reservas online y gestión de reseñas', 30),
    ('cafe', 'restauracion', 'Web con carta digital, reservas online y gestión de reseñas', 30),
    ('bar', 'restauracion', 'Web con carta digital, reservas online y gestión de reseñas', 30),
    ('pub', 'restauracion', 'Web con carta digital, reservas online y gestión de reseñas', 30),
    ('fast_food', 'pedidos', 'Pedidos online para recoger o a domicilio', 30),
    ('ice_cream', 'pedidos', 'Pedidos online para recoger o a domicilio', 30),
    ('bakery', 'pedidos', 'Pedidos online para recoger o a domicilio', 30),
    -- Alojamiento
    ('hotel', 'alojamiento', 'Web con motor de reservas directas (menos comisión de portales)', 30),
    ('guest_house', 'alojamiento', 'Web con motor de reservas directas (menos comisión de portales)', 30),
    ('apartment', 'alojamiento', 'Web con motor de reservas directas (menos comisión de portales)', 30),
    ('hostel', 'alojamiento', 'Web con motor de reservas directas (menos comisión de portales)', 30),
    ('chalet', 'alojamiento', 'Web con motor de reservas directas (menos comisión de portales)', 30),
    ('camp_site', 'alojamiento', 'Web con motor de reservas directas (menos comisión de portales)', 30),
    -- Servicios profesionales
    ('estate_agent', 'servicios', 'Web con formulario de consulta/presupuesto y gestión de clientes (CRM)', 20),
    ('lawyer', 'servicios', 'Web con formulario de consulta/presupuesto y gestión de clientes (CRM)', 20),
    ('accountant', 'servicios', 'Web con formulario de consulta/presupuesto y gestión de clientes (CRM)', 20),
    ('insurance', 'servicios', 'Web con formulario de consulta/presupuesto y gestión de clientes (CRM)', 20),
    ('travel_agency', 'servicios', 'Web con formulario de consulta/presupuesto y gestión de clientes (CRM)', 20),
    ('car_rental', 'servicios', 'Reservas online y gestión de clientes', 20),
    ('car_repair', 'servicios', 'Cita previa y presupuestos online', 20),
    ('laundry', 'servicios', 'Pedidos de recogida y avisos automáticos', 20),
    -- Comercio
    ('clothes', 'comercio', 'Catálogo o tienda online y fidelización de clientes', 20),
    ('gift', 'comercio', 'Catálogo o tienda online y fidelización de clientes', 20),
    ('jewelry', 'comercio', 'Catálogo o tienda online y fidelización de clientes', 20),
    ('shoes', 'comercio', 'Catálogo o tienda online y fidelización de clientes', 20),
    ('florist', 'comercio', 'Pedidos online y entregas', 20),
    ('sports', 'comercio', 'Catálogo o tienda online y fidelización de clientes', 20),
    ('books', 'comercio', 'Catálogo o tienda online y fidelización de clientes', 20),
    ('perfumery', 'comercio', 'Catálogo o tienda online y fidelización de clientes', 20),
    ('bicycle', 'comercio', 'Alquiler y reservas online', 20),
    ('interior_decoration', 'comercio', 'Catálogo o tienda online y fidelización de clientes', 20),
    ('garden_centre', 'comercio', 'Catálogo o tienda online y fidelización de clientes', 20),
    ('deli', 'comercio', 'Pedidos online y fidelización de clientes', 20),
    ('butcher', 'comercio', 'Pedidos online y fidelización de clientes', 20),
    ('greengrocer', 'comercio', 'Pedidos online y fidelización de clientes', 20)
  ) as r(category, need_code, need_label, tier_points);
$$;

create or replace function public.digital_prospects(
  p_cities   text[]  default null,  -- null: todos los municipios
  p_limit    integer default 20,    -- 1..100, repartido a partes iguales entre municipios
  p_per_need integer default 3      -- máximo por tipo de necesidad y municipio (variedad)
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_cities text[];
  v_limit  integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_cap    integer := least(greatest(coalesce(p_per_need, 3), 1), 100);
  v_quota  integer;
  v_result jsonb;
begin
  if p_cities is not null and exists (select 1 from unnest(p_cities) c where c !~ '^[a-z0-9-]{1,40}$') then
    raise exception 'municipio no válido' using errcode = '22023';
  end if;
  select coalesce(array_agg(c.id order by c.id), '{}') into v_cities
    from public.cities c where p_cities is null or c.id = any (p_cities);
  if cardinality(v_cities) = 0 then
    raise exception 'ningún municipio coincide' using errcode = '22023';
  end if;
  v_quota := ceil(v_limit::numeric / cardinality(v_cities));

  with cand as (
    select e.*, r.need_code, r.need_label, r.tier_points,
           coalesce(e.raw_attributes->>'shop', e.raw_attributes->>'amenity', e.raw_attributes->>'tourism',
                    e.raw_attributes->>'office', e.raw_attributes->>'healthcare', e.raw_attributes->>'craft',
                    e.raw_attributes->>'leisure') as cat,
           (e.raw_attributes ? 'website' or e.raw_attributes ? 'contact:website') as has_web
      from public.establishments e
      join public.digital_need_rules() r
        on r.category = coalesce(e.raw_attributes->>'shop', e.raw_attributes->>'amenity', e.raw_attributes->>'tourism',
                                 e.raw_attributes->>'office', e.raw_attributes->>'healthcare', e.raw_attributes->>'craft',
                                 e.raw_attributes->>'leisure')
     where e.city_id = any (v_cities)
       and e.missing_since is null
       and e.status <> 'closed'
       and e.source_id like 'osm.%'
       and nullif(btrim(e.name), '') is not null
       and not (e.raw_attributes ? 'brand' or e.raw_attributes ? 'brand:wikidata')
  ),
  scored as (
    select c.*,
           (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(array[
             case when not c.has_web then jsonb_build_object('rule', 'sin_web_anotada', 'points', 40, 'nature', 'unknown',
               'evidence', 'OpenStreetMap no tiene anotada una web (sin verificar: puede tenerla)') end,
             jsonb_build_object('rule', 'categoria_' || c.need_code, 'points', c.tier_points, 'nature', 'hypothesis',
               'evidence', 'Categoría «' || c.cat || '»: necesidad digital habitual en su sector'),
             case when c.raw_attributes ? 'opening_hours' then jsonb_build_object('rule', 'horario_publicado', 'points', 10, 'nature', 'fact',
               'evidence', 'Tiene horario publicado en OSM (indicio de actividad)') end,
             case when (c.raw_attributes->>'check_date') >= '2024-01-01' then jsonb_build_object('rule', 'revisado_reciente', 'points', 10, 'nature', 'fact',
               'evidence', 'Revisado en OSM el ' || (c.raw_attributes->>'check_date')) end,
             case when c.raw_attributes ? 'addr:street' then jsonb_build_object('rule', 'direccion', 'points', 5, 'nature', 'fact',
               'evidence', 'Dirección conocida (se puede visitar)') end
           ]) x where x is not null) as breakdown
      from cand c
  ),
  totals as (
    select s.*, (select coalesce(sum((b->>'points')::int), 0) from jsonb_array_elements(s.breakdown) b) as score
      from scored s
  ),
  ranked as (
    select t.*,
           row_number() over (partition by t.city_id, t.need_code
                              order by t.score desc, t.raw_attributes->>'check_date' desc nulls last, t.name, t.id) as rn_need
      from totals t
  ),
  picked as (
    select r.*,
           row_number() over (partition by r.city_id
                              order by r.score desc, r.rn_need, r.raw_attributes->>'check_date' desc nulls last, r.name, r.id) as rn_city
      from ranked r
     where r.rn_need <= v_cap
  ),
  final as (
    select * from picked where rn_city <= v_quota
     order by score desc, city_id, rn_city
     limit v_limit
  )
  select jsonb_build_object(
    'method', jsonb_build_object(
      'version', 'digital-v1',
      'rules', jsonb_build_array(
        'sin_web_anotada +40 (desconocido: OSM no tiene la web anotada)',
        'categoría con necesidad digital habitual +30 (citas, restauración, pedidos, alojamiento, socios) o +20 (servicios, comercio)',
        'horario publicado +10', 'revisado en OSM desde 2024 +10', 'dirección conocida +5'),
      'selection', format('Hasta %s por municipio y %s por tipo de necesidad en cada municipio; empates por revisión más reciente y nombre.', v_quota, v_cap),
      'excluded', 'Cadenas y marcas, servicios públicos, registros sin nombre y fuentes sin datos de web (Registro de Turismo).'),
    'cities', to_jsonb(v_cities),
    'candidates', (select count(*) from totals),
    'notes', jsonb_build_array(
      'Las necesidades son HIPÓTESIS por categoría, no necesidades comprobadas del negocio.',
      '«Sin web anotada» no prueba que no tenga web: verifícalo antes de contactar.',
      'La puntuación ordena a quién estudiar primero; no mide el interés real del negocio.',
      'Sin datos de contacto: CITYPULSE no almacena teléfonos ni emails. En España no se pueden enviar emails comerciales sin consentimiento (LSSI).'),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'ref', 'est:' || f.id,
        'city', f.city_id,
        'name', f.name,
        'sector', f.sector,
        'category', f.cat,
        'address', jsonb_strip_nulls(jsonb_build_object(
                     'street', f.raw_attributes->>'addr:street', 'number', f.raw_attributes->>'addr:housenumber',
                     'postcode', f.raw_attributes->>'addr:postcode')),
        'web', jsonb_strip_nulls(jsonb_build_object(
                 'status', case when f.has_web then 'listed' else 'not_listed' end,
                 'nature', case when f.has_web then 'fact' else 'unknown' end,
                 'url', case when f.has_web and coalesce(f.raw_attributes->>'website', f.raw_attributes->>'contact:website') ~* '^https?://'
                             then coalesce(f.raw_attributes->>'website', f.raw_attributes->>'contact:website') end)),
        'need', jsonb_build_object('code', f.need_code, 'label',
                  case when f.has_web then f.need_label || ' (ya tiene web anotada: ofrecer la automatización, no una web nueva)'
                       else f.need_label end,
                  'nature', 'hypothesis'),
        'score', f.score,
        'scoreBreakdown', f.breakdown,
        'lon', round(extensions.st_x(f.location)::numeric, 5),
        'lat', round(extensions.st_y(f.location)::numeric, 5),
        'sourceRef', 'src:' || f.source_id,
        'originalId', f.original_id)
      order by f.score desc, f.city_id, f.rn_city) from final f), '[]'::jsonb)
  ) into v_result;
  return v_result;
end
$$;

comment on function public.digital_prospects is
  'Prospectos digitales (digital-v1): negocios independientes ordenados por reglas fijas; necesidades = hipótesis por categoría.';

revoke all on function public.digital_need_rules() from public;
grant execute on function public.digital_need_rules() to anon, authenticated, service_role;
revoke all on function public.digital_prospects(text[], integer, integer) from public;
grant execute on function public.digital_prospects(text[], integer, integer) to anon, authenticated, service_role;
