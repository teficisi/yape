/* ============================================================
   06 · El asesor queda grabado en cada comprobante Yape
   ------------------------------------------------------------
   Antes, cuando una captura de Yape ya estaba usada, el aviso
   decia el nombre del ALUMNO de la inscripcion anterior. Eso no
   sirve para resolverlo: lo que hace falta saber es QUE ASESOR
   registro ese pago la primera vez.

   Esto hace tres cosas, sin borrar nada de lo que ya existe:
     1. `comprobantes` gana una columna `asesor` y se rellena
        hacia atras con el asesor de su inscripcion.
     2. `asesor_legible()` resuelve el nombre a mostrar: el asesor
        de la venta; si quedo "sin asesor", quien la registro.
     3. `asociar_comprobante()` graba el asesor y, en los dos
        casos de duplicado, nombra al asesor en vez del alumno.

   El historial de pagos no se toca: no se borra ni se reescribe
   ninguna fila de `pagos` ni de `comprobantes`.
   ============================================================ */

/* ---------- 1. la columna ---------- */
alter table public.comprobantes add column if not exists asesor text;

comment on column public.comprobantes.asesor is
  'Asesor duenno de la venta cuando se subio esta captura. Se copia de inscripciones.asesor.';

/* Relleno hacia atras: cada comprobante hereda el asesor de su
   inscripcion. Solo toca los que estan en null. */
update public.comprobantes c
   set asesor = i.asesor
  from public.inscripciones i
 where c.inscripcion_id = i.id
   and c.asesor is null;

/* ---------- 2. el nombre a mostrar ---------- */
/* El asistente guarda el texto "— Sin asesor (queda a mi nombre) —"
   cuando no se eligio a nadie. Eso no es un nombre, asi que se
   descarta y se cae al perfil que registro la inscripcion. */
create or replace function public.asesor_legible(
  p_inscripcion uuid,
  p_asesor text default null)
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    nullif(btrim(regexp_replace(coalesce(p_asesor, ''), '.*Sin asesor.*', '')), ''),
    (select nullif(btrim(regexp_replace(coalesce(i.asesor, ''), '.*Sin asesor.*', '')), '')
       from public.inscripciones i
      where i.id = p_inscripcion),
    (select nullif(btrim(pf.nombres || ' ' || coalesce(pf.apellidos, '')), '')
       from public.inscripciones i
       join public.perfiles pf on pf.id = i.registrado_por
      where i.id = p_inscripcion),
    'sin asesor asignado');
$$;

grant execute on function public.asesor_legible(uuid, text) to authenticated, anon;

/* ---------- 3. el duplicado nombra al asesor ---------- */
create or replace function public.asociar_comprobante(
  p_inscripcion uuid,
  p_huella text,
  p_monto numeric default null::numeric)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ins public.inscripciones;
  previo public.comprobantes;
  calce public.pagos;
  v_result text;
  v_motivo text;
  v_monto numeric;
  v_otra text;
  v_asesor text;
  elegido uuid := null;
  marca_def text;
begin
  select * into ins from public.inscripciones where id = p_inscripcion;
  if ins.id is null then raise exception 'NO_EXISTE_INSCRIPCION'; end if;
  if coalesce(btrim(p_huella), '') = '' then raise exception 'FALTA_HUELLA'; end if;

  v_monto := coalesce(p_monto, ins.total);
  select marca into marca_def from public.cuentas where por_defecto limit 1;

  select * into previo
    from public.comprobantes
   where huella = p_huella and resultado = 'verificado'
   limit 1;

  if previo.id is not null then
    /* Captura repetida. Se nombra al asesor que la uso primero,
       nunca al alumno. */
    v_result := 'duplicado';
    v_asesor := public.asesor_legible(previo.inscripcion_id, previo.asesor);
    v_motivo := format(
      'Este comprobante Yape ya fue registrado anteriormente por el asesor %s, el %s (curso %s).',
      v_asesor,
      to_char(previo.creado_en at time zone 'America/Lima', 'DD/MM/YYYY HH24:MI'),
      coalesce(previo.curso_nombre, 'sin curso'));
  else
    select p.* into calce
      from public.pagos p
      left join public.cuentas cu on cu.id = p.cuenta_id
     where p.monto = v_monto
       and p.ocurrido_en >= now() - interval '30 days'
       and coalesce(cu.marca, marca_def) = ins.marca
       and not exists (select 1 from public.comprobantes c
                        where c.pago_id = p.id and c.resultado = 'verificado')
     order by p.ocurrido_en desc
     limit 1;

    if calce.id is null then
      select coalesce(cu.marca, marca_def) into v_otra
        from public.pagos p
        left join public.cuentas cu on cu.id = p.cuenta_id
       where p.monto = v_monto
         and p.ocurrido_en >= now() - interval '30 days'
         and coalesce(cu.marca, marca_def) <> ins.marca
         and not exists (select 1 from public.comprobantes c
                          where c.pago_id = p.id and c.resultado = 'verificado')
       order by p.ocurrido_en desc
       limit 1;

      v_result := 'sin_calce';
      if v_otra is not null then
        v_motivo := format('Hay un pago de S/ %s, pero entro a la cuenta de %s y esta inscripcion se emite con %s.',
          to_char(v_monto, 'FM999999990.00'), v_otra, ins.marca);
      elsif not exists (select 1 from public.cuentas where marca = ins.marca and activo) then
        v_motivo := format('%s todavia no tiene una cuenta de cobro registrada.', ins.marca);
      else
        v_motivo := format('No hay ninguna notificacion de S/ %s sin usar en la cuenta de %s en los ultimos 30 dias.',
          to_char(v_monto, 'FM999999990.00'), ins.marca);
      end if;

    elsif calce.monto <> ins.total then
      v_result := 'monto_distinto';
      elegido := calce.id;
      v_motivo := format('Llego S/ %s y la inscripcion es de S/ %s.',
        to_char(calce.monto, 'FM999999990.00'), to_char(ins.total, 'FM999999990.00'));

    else
      v_result := 'verificado';
      elegido := calce.id;
      v_motivo := format('Calza con el Yape de %s recibido el %s en la cuenta de %s.',
        coalesce(calce.nombre_remitente, 'sin remitente'),
        to_char(calce.ocurrido_en at time zone 'America/Lima', 'DD/MM/YYYY HH24:MI'),
        ins.marca);
    end if;
  end if;

  begin
    insert into public.comprobantes
      (inscripcion_id, pago_id, huella, monto_leido, resultado, motivo,
       curso_nombre, sede, alumno, dni, subido_por, asesor)
    values
      (ins.id, elegido, p_huella, p_monto, v_result, v_motivo,
       ins.curso_nombre, ins.sede, ins.alumno, ins.dni, auth.uid(), ins.asesor);
  exception when unique_violation then
    /* Carrera: la captura o el pago se acaban de usar en otra
       inscripcion. Tambien aqui se nombra al asesor. */
    v_result := 'duplicado';
    v_asesor := coalesce(
      (select public.asesor_legible(c.inscripcion_id, c.asesor)
         from public.comprobantes c
        where (c.huella = p_huella or (elegido is not null and c.pago_id = elegido))
          and c.resultado = 'verificado'
        limit 1),
      'otro asesor');
    v_motivo := format(
      'Este comprobante Yape ya fue registrado anteriormente por el asesor %s.', v_asesor);

    insert into public.comprobantes
      (inscripcion_id, pago_id, huella, monto_leido, resultado, motivo,
       curso_nombre, sede, alumno, dni, subido_por, asesor)
    values
      (ins.id, null, p_huella, p_monto, v_result, v_motivo,
       ins.curso_nombre, ins.sede, ins.alumno, ins.dni, auth.uid(), ins.asesor);
  end;

  update public.inscripciones
     set estado = case v_result
                    when 'verificado' then 'verificada'
                    when 'monto_distinto' then 'revision'
                    when 'sin_calce' then 'revision'
                    else 'rechazada' end,
         motivo = v_motivo
   where id = ins.id;

  return jsonb_build_object('resultado', v_result, 'motivo', v_motivo, 'pago_id', elegido);
end;
$function$;

/* ---------- 4. el lector muestra al asesor ---------- */
/* Se agrega `aplicado_asesor` al final. `aplicado_alumno` se deja
   intacta para no romper nada que la lea. */
create or replace view public.v_yapes as
SELECT p.id, p.canal, p.monto, p.nombre_remitente, p.cod_seguridad, p.cod_operacion,
       p.ocurrido_en, p.recibido_en,
       COALESCE(p.texto_crudo, p.texto_original) AS texto,
       COALESCE(cu.marca, (SELECT cuentas.marca FROM cuentas WHERE cuentas.por_defecto LIMIT 1)) AS marca,
       COALESCE(cu.titular, 'Yape personal (demo)'::text) AS cuenta,
       CASE WHEN c.id IS NOT NULL THEN 'aplicado'::text ELSE 'libre'::text END AS estado,
       c.curso_nombre AS aplicado_a,
       c.alumno AS aplicado_alumno,
       CASE WHEN c.id IS NOT NULL
            THEN public.asesor_legible(c.inscripcion_id, c.asesor)
            ELSE NULL::text END AS aplicado_asesor
  FROM pagos p
  LEFT JOIN cuentas cu ON cu.id = p.cuenta_id
  LEFT JOIN comprobantes c ON c.pago_id = p.id AND c.resultado = 'verificado'::text;
