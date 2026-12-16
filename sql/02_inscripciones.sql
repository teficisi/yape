-- ============================================================
--  Educa · Inscripciones con verificación automática de Yape
--  02_inscripciones.sql
--
--  Se apoya en lo que ya existe: la tabla `pagos`, que llena el
--  lector de Automate desde las notificaciones del celular.
--  NO la modifica. Solo añade lo nuevo.
--
--  Es idempotente: se puede correr más de una vez.
-- ============================================================


-- ============================================================
--  1. CATÁLOGO DE CURSOS
-- ============================================================
create table if not exists public.cursos (
  id          text primary key,
  nombre      text not null,
  precio      numeric(10,2) not null check (precio >= 0),
  modalidad   text not null default 'Presencial',
  sede        smallint,
  modulos     smallint not null default 1 check (modulos > 0),
  inicia      date,
  activo      boolean not null default true,
  creado_en   timestamptz not null default now()
);

alter table public.cursos enable row level security;
revoke all on public.cursos from anon;

drop policy if exists "cursos_leer" on public.cursos;
create policy "cursos_leer" on public.cursos
  for select to authenticated using (true);

drop policy if exists "cursos_admin" on public.cursos;
create policy "cursos_admin" on public.cursos
  for all to authenticated using (public.mi_rol() in ('FIX','MAIN'))
  with check (public.mi_rol() in ('FIX','MAIN'));


-- ============================================================
--  2. INSCRIPCIONES
--     Una fila por matrícula. El estado lo decide la verificación,
--     no la persona que la registra.
-- ============================================================
create table if not exists public.inscripciones (
  id            uuid primary key default gen_random_uuid(),
  dni           text not null,
  alumno        text not null,
  celular       text,
  correo        text,
  direccion     text,
  curso_id      text references public.cursos(id),
  curso_nombre  text not null,
  modalidad     text,
  sede          text,
  modulo_inicio text,
  total         numeric(10,2) not null check (total >= 0),
  asesor        text,
  marca         text not null default 'EDUCA',
  comprobante   text not null default 'Boleta',
  metodo_pago   text not null default 'Yape',
  estado        text not null default 'pendiente'
                check (estado in ('pendiente','verificada','revision','rechazada')),
  motivo        text,
  registrado_por uuid references public.perfiles(id),
  creado_en     timestamptz not null default now()
);

create index if not exists inscripciones_dni_idx    on public.inscripciones (dni);
create index if not exists inscripciones_fecha_idx  on public.inscripciones (creado_en desc);

-- Nadie se matricula dos veces en el mismo curso con la matrícula en pie
create unique index if not exists inscripciones_una_por_curso
  on public.inscripciones (dni, curso_id)
  where estado in ('pendiente','verificada','revision');

alter table public.inscripciones enable row level security;
revoke all on public.inscripciones from anon;

drop policy if exists "inscripciones_leer" on public.inscripciones;
create policy "inscripciones_leer" on public.inscripciones
  for select to authenticated using (true);

drop policy if exists "inscripciones_crear" on public.inscripciones;
create policy "inscripciones_crear" on public.inscripciones
  for insert to authenticated with check (true);

-- Editar y borrar queda para Sistemas y el Dueño
drop policy if exists "inscripciones_editar" on public.inscripciones;
create policy "inscripciones_editar" on public.inscripciones
  for update to authenticated using (public.mi_rol() in ('FIX','MAIN'));


-- ============================================================
--  3. COMPROBANTES
--     Aquí vive el anti-duplicado. Las dos restricciones unique
--     son las que de verdad lo impiden: en la base, no en el
--     navegador, donde cualquiera puede saltárselo con la consola.
-- ============================================================
create table if not exists public.comprobantes (
  id             uuid primary key default gen_random_uuid(),
  inscripcion_id uuid references public.inscripciones(id) on delete cascade,
  pago_id        uuid references public.pagos(id),
  huella         text not null,
  monto_leido    numeric(10,2),
  resultado      text not null
                 check (resultado in ('verificado','duplicado','operacion_repetida','sin_calce','monto_distinto')),
  motivo         text,
  curso_nombre   text,
  sede           text,
  alumno         text,
  dni            text,
  subido_por     uuid references public.perfiles(id),
  creado_en      timestamptz not null default now()
);

-- Una captura solo sirve una vez, en todo el sistema
create unique index if not exists comprobantes_huella_uniq
  on public.comprobantes (huella)
  where resultado = 'verificado';

-- Un mismo Yape no cubre dos inscripciones
create unique index if not exists comprobantes_pago_uniq
  on public.comprobantes (pago_id)
  where pago_id is not null and resultado = 'verificado';

create index if not exists comprobantes_fecha_idx on public.comprobantes (creado_en desc);

alter table public.comprobantes enable row level security;
revoke all on public.comprobantes from anon;

drop policy if exists "comprobantes_leer" on public.comprobantes;
create policy "comprobantes_leer" on public.comprobantes
  for select to authenticated using (true);


-- ============================================================
--  4. LA FUNCIÓN QUE DECIDE
--     Todo el criterio vive aquí, en el servidor. El navegador
--     solo calcula la huella de la imagen y manda el monto leído.
--
--     Devuelve un json con:
--       resultado : verificado | duplicado | operacion_repetida
--                   | sin_calce | monto_distinto
--       motivo    : texto para mostrarle al asesor
--       pago_id   : el Yape que quedó asociado, si lo hubo
-- ============================================================
create or replace function public.asociar_comprobante(
  p_inscripcion uuid,
  p_huella      text,
  p_monto       numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ins        public.inscripciones;
  previo     public.comprobantes;
  calce      public.pagos;
  resultado  text;
  motivo     text;
  elegido    uuid := null;
  tolerancia interval := make_interval(mins => 10);
begin
  select * into ins from public.inscripciones where id = p_inscripcion;
  if ins.id is null then
    raise exception 'NO_EXISTE_INSCRIPCION';
  end if;

  if coalesce(btrim(p_huella), '') = '' then
    raise exception 'FALTA_HUELLA';
  end if;

  -- ---- 1. ¿Esta misma captura ya se usó? --------------------
  select * into previo
    from public.comprobantes
   where huella = p_huella and resultado = 'verificado'
   limit 1;

  if previo.id is not null then
    resultado := 'duplicado';
    motivo := format(
      'Esta captura ya se usó el %s para %s, %s, por %s (DNI %s).',
      to_char(previo.creado_en at time zone 'America/Lima', 'DD/MM/YYYY HH24:MI'),
      previo.curso_nombre, coalesce(previo.sede,'—'), previo.alumno, previo.dni);

  else
    -- ---- 2. Buscar un pago que calce ------------------------
    --  Mismo monto exacto, todavía sin comprobante verificado,
    --  y dentro de la ventana de tolerancia hacia atrás.
    select p.* into calce
      from public.pagos p
     where p.monto = coalesce(p_monto, ins.total)
       and p.ocurrido_en >= now() - interval '30 days'
       and not exists (
             select 1 from public.comprobantes c
              where c.pago_id = p.id and c.resultado = 'verificado')
     order by p.ocurrido_en desc
     limit 1;

    if calce.id is null then
      resultado := 'sin_calce';
      motivo := format(
        'No hay ninguna notificación de %s sin usar en los últimos 30 días.',
        to_char(coalesce(p_monto, ins.total), 'FM999999990.00'));

    elsif calce.monto <> ins.total then
      resultado := 'monto_distinto';
      elegido := calce.id;
      motivo := format('Llegó S/ %s y la inscripción es de S/ %s.',
        to_char(calce.monto, 'FM999999990.00'),
        to_char(ins.total,   'FM999999990.00'));

    else
      resultado := 'verificado';
      elegido := calce.id;
      motivo := format('Calza con el Yape de %s recibido el %s.',
        coalesce(calce.nombre_remitente, 'sin remitente'),
        to_char(calce.ocurrido_en at time zone 'America/Lima', 'DD/MM/YYYY HH24:MI'));
    end if;
  end if;

  -- ---- 3. Guardar el intento, salga como salga --------------
  --  Si dos personas suben la misma captura a la vez, el índice
  --  unique rechaza a la segunda: la atrapamos y la devolvemos
  --  como duplicado, que es lo que de verdad es.
  begin
    insert into public.comprobantes
      (inscripcion_id, pago_id, huella, monto_leido, resultado, motivo,
       curso_nombre, sede, alumno, dni, subido_por)
    values
      (ins.id, elegido, p_huella, p_monto, resultado, motivo,
       ins.curso_nombre, ins.sede, ins.alumno, ins.dni, auth.uid());
  exception when unique_violation then
    resultado := 'duplicado';
    motivo := 'Esa captura o ese pago acaban de usarse en otra inscripción.';
    insert into public.comprobantes
      (inscripcion_id, pago_id, huella, monto_leido, resultado, motivo,
       curso_nombre, sede, alumno, dni, subido_por)
    values (ins.id, null, p_huella, p_monto, resultado, motivo,
            ins.curso_nombre, ins.sede, ins.alumno, ins.dni, auth.uid());
  end;

  -- ---- 4. Mover la inscripción ------------------------------
  update public.inscripciones
     set estado = case resultado
                    when 'verificado'     then 'verificada'
                    when 'monto_distinto' then 'revision'
                    when 'sin_calce'      then 'revision'
                    else 'rechazada' end,
         motivo = motivo
   where id = ins.id;

  return jsonb_build_object(
    'resultado', resultado,
    'motivo',    motivo,
    'pago_id',   elegido);
end;
$$;

revoke all on function public.asociar_comprobante(uuid, text, numeric) from public, anon;
grant execute on function public.asociar_comprobante(uuid, text, numeric) to authenticated;


-- ============================================================
--  5. VISTA DEL LECTOR
--     Lo que ve la pestaña YAPES AUTOMATE: cada notificación con
--     su estado, sin tener que cruzar tablas en el navegador.
-- ============================================================
create or replace view public.v_yapes
with (security_invoker = on) as
select
  p.id,
  p.canal,
  p.monto,
  p.nombre_remitente,
  p.cod_seguridad,
  p.cod_operacion,
  p.ocurrido_en,
  p.recibido_en,
  coalesce(p.texto_crudo, p.texto_original) as texto,
  case
    when c.id is not null then 'aplicado'
    else 'libre'
  end as estado,
  c.curso_nombre as aplicado_a,
  c.alumno       as aplicado_alumno
from public.pagos p
left join public.comprobantes c
       on c.pago_id = p.id and c.resultado = 'verificado';

revoke all on public.v_yapes from anon;
grant select on public.v_yapes to authenticated;


-- ============================================================
--  6. CURSOS DE EJEMPLO
--     Cámbialos por los tuyos. No se vuelven a insertar si ya están.
-- ============================================================
insert into public.cursos (id, nombre, precio, modalidad, sede, modulos, inicia) values
  ('AFP1','AFP1 Auxiliar de Fisioterapia y Rehabilitacion',480,'Presencial',1,6,'2026-12-26'),
  ('AFP2','AFP2 Auxiliar de Fisioterapia y Rehabilitacion',480,'Presencial',1,6,'2026-12-27'),
  ('IP1','IP1 Inyectables',240,'Presencial',1,3,'2026-12-19'),
  ('IP2','IP2 Inyectables',240,'Presencial',1,3,'2027-01-09'),
  ('IP8','IP8 Inyectables',240,'Presencial',0,3,'2026-12-19'),
  ('POD3','POD3 Podología',360,'Presencial',1,4,'2026-12-26'),
  ('EV2','EV2 Auxiliar de Enfermería',300,'Virtual',null,5,'2027-01-14'),
  ('GV2','GV2 Auxiliar de Geriatría',260,'Virtual',null,5,'2026-12-16')
on conflict (id) do nothing;


-- ============================================================
--  7. COMPROBACIÓN
-- ============================================================
select 'cursos' as tabla, count(*) from public.cursos
union all select 'inscripciones', count(*) from public.inscripciones
union all select 'comprobantes',  count(*) from public.comprobantes
union all select 'yapes (vista)', count(*) from public.v_yapes;
