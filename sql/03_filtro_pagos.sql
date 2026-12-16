-- ============================================================
--  03_filtro_pagos.sql
--  Filtra la publicidad de Yape antes de que entre a `pagos`.
--
--  Problema: las notificaciones promocionales de Yape ("S/200 mil
--  en premios", "tienes hasta S/600 preaprobado") se guardaban como
--  pagos reales. Como el cruce con la captura es automatico y por
--  monto, una promo de S/600 es un pago fantasma que puede validar
--  una captura editada.
--
--  Solucion: un trigger BEFORE INSERT. Lo que no es un pago real se
--  descarta en silencio (sin error, el celular recibe su 200 OK) y
--  queda anotado en `pagos_descartados` para poder revisarlo.
--
--  Idempotente: se puede volver a correr sin romper nada.
-- ============================================================


-- ------------------------------------------------------------
-- PASO 0 — Confirma los nombres de las columnas
-- ------------------------------------------------------------
-- Corre esto PRIMERO y revisa que existan: texto, monto,
-- nombre_remitente, ocurrido_en, estado.
-- Si alguna se llama distinto, cambiala abajo antes de seguir.
--
--   select column_name, data_type
--   from information_schema.columns
--   where table_schema = 'public' and table_name = 'pagos'
--   order by ordinal_position;


-- ------------------------------------------------------------
-- PASO 1 — Bitacora de descartados
-- ------------------------------------------------------------
create table if not exists public.pagos_descartados (
  id               bigserial primary key,
  texto            text,
  monto            numeric,
  nombre_remitente text,
  ocurrido_en      timestamptz,
  motivo           text         not null,
  descartado_en    timestamptz  not null default now()
);

comment on table public.pagos_descartados is
  'Notificaciones que llegaron del lector pero no son pagos reales.';

alter table public.pagos_descartados enable row level security;

-- Que solo la gente con sesion pueda mirarla (igual que el resto).
drop policy if exists "descartados visibles con sesion" on public.pagos_descartados;
create policy "descartados visibles con sesion"
  on public.pagos_descartados
  for select
  to authenticated
  using (true);


-- ------------------------------------------------------------
-- PASO 2 — La funcion del filtro
-- ------------------------------------------------------------
-- Tres condiciones para aceptar una fila como pago real:
--   a) el texto dice "te envio un pago por"  <- la frase que Yape
--      usa SIEMPRE en una confirmacion y NUNCA en una promo
--   b) hay remitente  <- las promos llegan sin remitente
--   c) el monto es mayor a cero
create or replace function public.filtra_pago_real()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_texto  text := coalesce(new.texto, '');
  v_motivo text;
begin
  if v_texto !~* 'te envi(ó|o) un pago por' then
    v_motivo := 'no es una confirmacion de pago';

  elsif coalesce(btrim(new.nombre_remitente), '') = '' then
    v_motivo := 'sin remitente';

  elsif coalesce(new.monto, 0) <= 0 then
    v_motivo := 'monto invalido';
  end if;

  if v_motivo is not null then
    insert into public.pagos_descartados
           (texto, monto, nombre_remitente, ocurrido_en, motivo)
    values (new.texto, new.monto, new.nombre_remitente, new.ocurrido_en, v_motivo);

    return null;  -- descarta la fila SIN lanzar error
  end if;

  return new;
end;
$$;


-- ------------------------------------------------------------
-- PASO 3 — Engancha el trigger
-- ------------------------------------------------------------
drop trigger if exists trg_filtra_pago_real on public.pagos;

create trigger trg_filtra_pago_real
  before insert on public.pagos
  for each row
  execute function public.filtra_pago_real();


-- ------------------------------------------------------------
-- PASO 4 — Limpia las filas basura que YA estan guardadas
-- ------------------------------------------------------------
-- 4.a  MIRA primero que vas a borrar. No borra nada, solo lista.
--      Deberian salir las dos promos (S/200 Bonle y S/600 preaprobado).
--
--   select id, ocurrido_en, monto, nombre_remitente, left(texto, 70) as texto
--   from public.pagos
--   where texto !~* 'te envi(ó|o) un pago por'
--      or coalesce(btrim(nombre_remitente), '') = '';

-- 4.b  Si la lista es la correcta, corre esto. Mueve esas filas a la
--      bitacora y las saca de `pagos`.
--      Protegido: NO toca ninguna fila ya aplicada a una matricula.
--
--   with basura as (
--     delete from public.pagos
--     where (texto !~* 'te envi(ó|o) un pago por'
--            or coalesce(btrim(nombre_remitente), '') = '')
--       and estado = 'libre'
--     returning texto, monto, nombre_remitente, ocurrido_en
--   )
--   insert into public.pagos_descartados
--          (texto, monto, nombre_remitente, ocurrido_en, motivo)
--   select texto, monto, nombre_remitente, ocurrido_en, 'limpieza inicial'
--   from basura;


-- ------------------------------------------------------------
-- PASO 5 — Verifica
-- ------------------------------------------------------------
-- Cuantos pagos quedaron y cuantos se descartaron:
--
--   select 'pagos' as tabla, count(*) from public.pagos
--   union all
--   select 'descartados', count(*) from public.pagos_descartados;
--
-- Prueba del filtro sin tocar el celular: inserta una promo falsa.
-- No debe aparecer en `pagos`, debe aparecer en `pagos_descartados`.
--
--   insert into public.pagos (canal, monto, texto, ocurrido_en)
--   values ('yape', 999, 'Promo de prueba S/999 preaprobado', now());
--
--   select * from public.pagos_descartados order by descartado_en desc limit 1;
