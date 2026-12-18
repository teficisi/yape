/* ============================================================
   lector.js — Pestaña YAPES AUTOMATE
   Solo muestra. Aquí no se pulsa nada: lo que llega lo escribe
   el lector del celular, y el estado lo cambia la verificación
   del comprobante, no una persona.
   ============================================================ */

import { listarYapes, escucharYapes, soles, fechaHora, esc } from "./datos.js?v=202612181318";

let desconectar = null;
let marcaActual = null;

/* `marca` es la institucion cuya cuenta de Yape se quiere ver
   ("EDUCA", "IPSE"...). Sin marca, muestra todas. */
export function montar(caja, marca) {
  marcaActual = marca || null;
  const lec = (window.CONFIG.LECTORES || []).find(l => l.marca === marcaActual);
  caja.innerHTML = `
    <div class="lcab">
      <div><h2>Notificaciones de Yape${marcaActual ? " · " + esc(marcaActual) : ""}</h2>
        <p class="mini">${lec
          ? "Cuenta " + esc(lec.telefono) + ". Lo que ese celular va leyendo y manda Automate."
          : "Lo que el celular va leyendo y manda Automate."} Esta pantalla solo muestra.</p></div>
      <div class="vivo"><i></i>En vivo</div>
    </div>
    <div class="kpis" id="kpis"></div>
    <section class="panel">
      <div class="phead"><h3>Yapes recibidos</h3><span class="mini" id="contador"></span></div>
      <div id="listaYapes"><p class="mini">Cargando…</p></div>
    </section>`;

  refrescar();
  if (desconectar) desconectar();
  desconectar = escucharYapes(refrescar);
}

export function desmontar() {
  if (desconectar) { desconectar(); desconectar = null; }
  marcaActual = null;
}

async function refrescar() {
  const r = await listarYapes(200, marcaActual);
  const kpis = document.getElementById("kpis");
  const lista = document.getElementById("listaYapes");
  if (!kpis || !lista) return;

  if (r.error) {
    lista.innerHTML = `<div class="aviso r"><b>No se pudo leer el lector</b>
      <div style="margin-top:4px">${esc(r.error)}. Si falta la vista <code>v_yapes</code>,
      Sistemas tiene que correr <code>sql/02_inscripciones.sql</code> en Supabase.</div></div>`;
    kpis.innerHTML = "";
    return;
  }

  const filas = r.filas;
  const n = e => filas.filter(y => y.estado === e).length;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const deHoy = filas.filter(y => new Date(y.ocurrido_en) >= hoy);
  const totalHoy = deHoy.reduce((s, y) => s + Number(y.monto || 0), 0);

  kpis.innerHTML = [
    ["z", filas.length,        "Recibidos"],
    ["a", n("libre"),          "Sin aplicar"],
    ["v", n("aplicado"),       "Aplicados a una matrícula"],
    ["m", soles(totalHoy),     "Entrado hoy"]
  ].map(([c, v, t]) => `<div class="kpi ${c}"><b>${esc(v)}</b><span>${t}</span></div>`).join("");

  document.getElementById("contador").textContent =
    filas.length + (filas.length === 1 ? " notificación" : " notificaciones");

  lista.innerHTML = filas.length ? filas.map(y => `
    <div class="ycard ${esc(y.estado)}">
      <div class="l1">
        <span class="mt">${esc(soles(y.monto))}</span>
        <span>${esc(y.nombre_remitente || "Sin remitente")}</span>
        ${y.cod_seguridad ? `<span class="chip g">cód. ${esc(y.cod_seguridad)}</span>` : ""}
        ${y.cod_operacion ? `<span class="chip g">op. ${esc(y.cod_operacion)}</span>` : ""}
        <span class="et ${esc(y.estado)}">${y.estado === "aplicado" ? "Aplicado" : "Sin aplicar"}</span>
      </div>
      <div class="mini" style="margin-top:4px">${esc(fechaHora(y.ocurrido_en))}${
        y.aplicado_a ? " · aplicado a " + esc(y.aplicado_a) +
                       (y.aplicado_asesor ? " · registrado por " + esc(y.aplicado_asesor) : "") : ""}</div>
      ${y.texto ? `<pre>${esc(y.texto)}</pre>` : ""}
    </div>`).join("")
    : `<div class="vacio">Todavía no ha llegado ninguna notificación${
         marcaActual ? " de " + esc(marcaActual) : ""}.</div>`;
}
