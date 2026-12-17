-- ============================================================
--  03_filtro_pagos.sql
--  Filtra la publicidad de Yape antes de que entre a `pagos`.
--
--  Problema: las notificaciones promocionales de Yape ("S/200 mil
--  en premios", "tienes hasta S/600 preaprobado") se guardaban como
--  pagos reales. Como el cruce con la captura es automatico y por
--  monto, una promo de S/600 es un pago fantasma capaz de validar
--  una captura editada. Y el curso mas caro cuesta S/480.
--
--  Solucion: un trigger BEFORE INSERT. Lo que no es un pago real se
--  descarta en silencio (sin error, el lector recibe su 200 OK) y
--  queda anotado en `notificaciones_descartadas`.
--
--  OJO con los nombres de columna de `pagos`: el texto NO esta en
--  una columna `texto`, sino en `texto_crudo` y `texto_original`.
--  La vista v_yapes las une con un coalesce.
--
--  Idempotente: se puede volver a correr sin romper nada.
-- ============================================================


-- ------------------------------------------------------------
-- PASO 1 — La funcion del filtro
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
as $fn$
declare
  v_texto  text := coalesce(new.texto_crudo, new.texto_original, '');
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
    insert into public.notificaciones_descartadas (texto_crudo, motivo)
    values (v_texto, v_motivo);

    return null;  -- descarta la fila SIN lanzar error
  end if;

  return new;
end;
$fn$;


-- ------------------------------------------------------------
-- PASO 2 — Engancha el trigger
-- ------------------------------------------------------------
drop trigger if exists trg_filtra_pago_real on public.pagos;

create trigger trg_filtra_pago_real
  before insert on public.pagos
  for each row
  execute function public.filtra_pago_real();


-- ------------------------------------------------------------
-- PASO 3 — Limpia las promos que YA estan guardadas
-- ------------------------------------------------------------
-- 3.a  MIRA primero. No borra nada, solo lista.
--      Deberian salir las dos promos (S/200 Bonle y S/600 preaprobado).
--
--   select id, ocurrido_en, monto, nombre_remitente,
--          left(coalesce(texto_crudo, texto_original), 70) as texto
--   from public.pagos
--   where coalesce(texto_crudo, texto_original, '') !~* 'te envi(ó|o) un pago por'
--      or coalesce(btrim(nombre_remitente), '') = '';

-- 3.b  Si la lista es la correcta, corre esto. Mueve esas filas a
--      la bitacora y las saca de `pagos`.
--      Protegido: NO toca ninguna fila con comprobante verificado.
--
--   with basura as (
--     delete from public.pagos p
--     where (coalesce(p.texto_crudo, p.texto_original, '') !~* 'te envi(ó|o) un pago por'
--            or coalesce(btrim(p.nombre_remitente), '') = '')
--       and not exists (select 1 from public.comprobantes c
--                       where c.pago_id = p.id and c.resultado = 'verificado')
--     returning coalesce(p.texto_crudo, p.texto_original) as texto
--   )
--   insert into public.notificaciones_descartadas (texto_crudo, motivo)
--   select texto, 'limpieza inicial' from basura;


-- ------------------------------------------------------------
-- PASO 4 — Verifica
-- ------------------------------------------------------------
--   select 'pagos' as tabla, count(*) from public.pagos
--   union all
--   select 'descartadas', count(*) from public.notificaciones_descartadas;
--
-- Prueba del filtro sin tocar el celular: inserta una promo falsa.
-- No debe aparecer en `pagos`, debe aparecer en descartadas.
--
--   insert into public.pagos (canal, monto, texto_crudo, ocurrido_en)
--   values ('yape', 999, 'Promo de prueba S/999 preaprobado', now());
--
--   select * from public.notificaciones_descartadas
--   order by recibido_en desc limit 1;
