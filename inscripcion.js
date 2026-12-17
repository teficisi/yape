/* ============================================================
   inscripcion.js — Pestaña INSCRIPCIONES
   El asistente de 5 pasos. El comprobante se verifica solo:
   el navegador calcula la huella de la imagen, y quien decide
   es la función asociar_comprobante en Postgres.
   ============================================================ */

import { listarCursos, listarAsesores, crearInscripcion, asociarComprobante,
         huellaDeImagen, leerArchivo, leerTextoYape,
         soles, esc } from "./datos.js";
import { boletaHTML, descargarPDF } from "./pdf.js";
import { enviarBoleta } from "./correo.js";

const SIN_ASESOR = "— Sin asesor (queda a mi nombre) —";
let ASESORES = [];          /* se llena desde la tabla perfiles */
let CURSOS = [];
let yo = null;

function estadoInicial() {
  return {
    paso: 1, doc: "DNI Peruano", dni: "", nombres: "", apellidos: "", sexo: "", fnac: "",
    celular: "", correo: "", origen: "Otro", cual: "",
    dep: "", prov: "", dist: "", ciudad: "", dir: "",
    modalidad: "Presencial", sede: 1, curso: null, moduloInicio: "M1", precios: {},
    asesor: SIN_ASESOR, marca: "EDUCA", comprobante: "Boleta", metodo: "Yape",
    forma: "Adelanto / libre", modAdelanto: "", montoAhora: "", enlace: "",
    estado: "Activo", archivo: null, huella: null, verif: null,
    inscripcionId: null, guardada: false, correoEnviado: false
  };
}
const E = estadoInicial();

const PASOS = [["Alumno","Tus datos personales"],["Ubicación","Tu dirección actual"],
  ["Curso","Elige tu carrera y horario"],["Pago","Forma de pago y comprobante"],
  ["Confirmación","Revisa y confirma tu inscripción"]];
const CABS = [
  ["Datos del alumno","Completa los datos personales para continuar","🔒 Tus datos están seguros",""],
  ["Ubicación","Dirección del alumno. Se autocompleta de RENIEC; si falta, complétala a mano.","🛡 Información verificada 100% segura","v"],
  ["Curso","Selecciona la carrera y el horario.","",""],
  ["Pago","Completa el pago para asegurar la matrícula.","",""],
  ["Confirmación","Revisa que todo esté correcto.","",""]];

const $ = i => document.getElementById(i);
const cursoSel = () => CURSOS.find(c => c.id === E.curso);
const modulosDe = c => Array.from({ length: c.modulos }, (_, i) => "M" + (i + 1));
const totalCurso = () => {
  const c = cursoSel(); if (!c) return 0;
  return modulosDe(c).reduce((s, m) => s + (E.precios[m] ?? c.precio / c.modulos), 0);
};

export async function montar(caja, perfil) {
  yo = perfil;
  caja.innerHTML = `
    <div class="shell">
      <aside class="lat" id="lateral"></aside>
      <main class="pane">
        <div class="cuerpo"><div class="cab" id="cab"></div><div id="contenido"></div></div>
        <div class="pie"><button id="volver">← Volver</button><div class="pts" id="pts"></div>
          <button class="sig" id="siguiente">Siguiente →</button></div>
      </main>
      <aside class="boleta">
        <div class="t">📋 ASÍ SALDRÁ EL COMPROBANTE</div>
        <div class="doc" id="doc"></div>
        <button class="sig" id="verPdf" style="width:100%;margin-top:11px">⬇ Descargar PDF</button>
        <div class="mini" style="margin-top:6px;text-align:center">Vista previa — se emite oficialmente al confirmar.</div>
      </aside>
    </div>
    <input type="file" id="archivo" accept="image/*" hidden>`;

  if (!CURSOS.length) CURSOS = await listarCursos();
  if (!ASESORES.length) ASESORES = await listarAsesores();
  $("siguiente").onclick = avanzar;
  $("volver").onclick = () => { if (E.paso > 1) { E.paso--; render(); } };
  $("verPdf").onclick = () => {
    const r = descargarPDF(E, cursoSel(), totalCurso());
    if (r.error) aviso(r.error);
  };
  render();
}

export function desmontar() {}

/* ---------------- armazón ---------------- */
function render() {
  pintarLateral(); pintarCab();
  $("contenido").innerHTML = [paso1, paso2, paso3, paso4, paso5][E.paso - 1]();
  if (E.paso === 4) pintarZona();
  enlazar(); pintarBoleta();
  $("contenido").parentElement.scrollTop = 0;
}
function pintarLateral() {
  $("lateral").innerHTML = PASOS.map((p, i) => {
    const n = i + 1, cl = n === E.paso ? "act" : (n < E.paso ? "ok" : "");
    return `<div class="pso ${cl}" data-p="${n}"><div class="n">${n < E.paso ? "✓" : n}</div>
      <div><b>${p[0]}</b><span>${p[1]}</span></div></div>`;
  }).join("") + `<div class="ayuda"><div class="wa">💬</div>
    <div><b style="font-size:12.5px">¿Necesitas ayuda?</b><div class="mini">Escríbenos por WhatsApp</div></div></div>`;
  $("lateral").querySelectorAll(".pso").forEach(d =>
    d.onclick = () => { const n = +d.dataset.p; if (n < E.paso) { E.paso = n; render(); } });
}
function pintarCab() {
  const [t, s, ins, v] = CABS[E.paso - 1];
  $("cab").innerHTML = `<div><div class="pq">PASO ${E.paso} DE 5</div><h2>${t}</h2><p>${s}</p></div>` +
    (ins ? `<div class="insignia ${v}">${ins}</div>` : "");
  $("pts").innerHTML = PASOS.map((_, i) => `<i class="${i + 1 === E.paso ? "on" : ""}"></i>`).join("");
  $("volver").style.visibility = E.paso === 1 ? "hidden" : "visible";
  $("siguiente").textContent = E.paso < 5
    ? "Siguiente: " + PASOS[E.paso][0] + " →"
    : (E.guardada ? "➕ Registrar otra inscripción" : "Confirmar inscripción");
}
function pintarBoleta() { $("doc").innerHTML = boletaHTML(E, cursoSel(), totalCurso()); }

/* ---------------- pasos ---------------- */
function paso1() { return `
  <label class="rot">Tipo de documento</label>
  <div class="pills" data-g="doc">${["📘 DNI Peruano","🌎 C.E. Extranjero","✈ Pasaporte"].map(t =>
    `<button class="pill ${E.doc === t.slice(2) ? "on" : ""}" data-v="${t.slice(2)}">${t}</button>`).join("")}</div>
  <label class="rot" style="margin-top:14px">Número de documento <span class="ob">*</span></label>
  <div style="display:flex;gap:9px"><input id="f_dni" value="${esc(E.dni)}" maxlength="12" placeholder="16008582">
    <button class="sig" style="flex:none;width:52px;padding:0" title="Buscar">🔍</button></div>
  <div class="g2" style="margin-top:14px">
    <div><label class="rot">Nombres</label><input id="f_nombres" value="${esc(E.nombres)}"></div>
    <div><label class="rot">Apellidos</label><input id="f_apellidos" value="${esc(E.apellidos)}"></div>
    <div><label class="rot">Sexo <span class="ob">*</span></label><select id="f_sexo">
      <option value="">Selecciona…</option>
      <option ${E.sexo === "Femenino" ? "selected" : ""}>Femenino</option>
      <option ${E.sexo === "Masculino" ? "selected" : ""}>Masculino</option></select></div>
    <div><label class="rot">Fecha de nacimiento <span class="ob">*</span></label>
      <input type="date" id="f_fnac" value="${esc(E.fnac)}"></div>
    <div><label class="rot">Celular / WhatsApp <span class="ob">*</span><span class="chip">Para recordatorios</span></label>
      <input id="f_celular" value="${esc(E.celular)}"></div>
    <div><label class="rot">Correo personal <span class="ob">*</span><span class="chip">para boletas</span></label>
      <input id="f_correo" value="${esc(E.correo)}">
      <div class="mini" style="margin-top:4px">Te enviaremos tu comprobante y avisos importantes</div></div>
  </div>
  <div class="g2" style="margin-top:14px">
    <div><label class="rot">🔥 ¿De dónde vino la venta? <span class="ob">*</span></label><select id="f_origen">
      ${["Facebook","Instagram","TikTok","Recomendado","Otro"].map(o =>
        `<option ${E.origen === o ? "selected" : ""}>${o}</option>`).join("")}</select></div>
    <div><label class="rot">✍ ¿Cuál? <span class="ob">*</span></label><input id="f_cual" value="${esc(E.cual)}"></div>
  </div>
  <div class="bloque" style="margin-top:14px">
    ${[["📧 Correo de acceso a la plataforma", (E.dni || "00000000") + "@institutoeduca.pe"],
       ["🔑 Contraseña inicial", iniciales() + "@" + (E.dni || "00000000")]].map(([t, v]) =>
      `<div style="display:flex;gap:11px;align-items:center;padding:7px 0">
        <div><div class="mini">${t}</div><code style="font-size:13px">${esc(v)}</code></div>
        <button class="copiar" data-c="${esc(v)}" style="margin-left:auto">📋 Copiar</button></div>`).join("")}</div>`;
}
function iniciales() {
  return (((E.nombres || "X").trim()[0] || "X") + ((E.apellidos || "X").trim()[0] || "X")).toUpperCase();
}
function paso2() { return `
  <div class="aviso v">📍 La ubicación se autocompleta de RENIEC si está disponible. Si los campos quedan vacíos, complétalos a mano.</div>
  <div class="g2">
    <div><label class="rot">🗺 Departamento <span class="ob">*</span></label><input id="f_dep" value="${esc(E.dep)}" placeholder="Lima"></div>
    <div><label class="rot">📙 Provincia <span class="ob">*</span></label><input id="f_prov" value="${esc(E.prov)}" placeholder="Lima"></div>
    <div><label class="rot">🏛 Distrito <span class="ob">*</span></label><input id="f_dist" value="${esc(E.dist)}" placeholder="Miraflores"></div>
    <div><label class="rot">📍 Ciudad (referencia)</label><input id="f_ciudad" value="${esc(E.ciudad)}" placeholder="HUARAL"></div></div>
  <div style="margin-top:14px"><label class="rot">📌 Dirección completa <span class="ob">*</span></label>
    <input id="f_dir" value="${esc(E.dir)}" placeholder="BENJAMIN VIZQUERRA 306"></div>`;
}
function paso3() {
  const lista = CURSOS.filter(c => c.modalidad === E.modalidad &&
    (E.modalidad === "Virtual" || c.sede === E.sede || c.sede == null));
  return `
  <div class="pills" data-g="modalidad">${["💻 Virtual","🏫 Presencial"].map(t =>
    `<button class="pill ${E.modalidad === t.slice(2) ? "on" : ""}" data-v="${t.slice(2)}">${t}</button>`).join("")}</div>
  ${E.modalidad === "Presencial" ? `<div class="pills" data-g="sede" style="margin-top:9px">
    ${window.CONFIG.SEDES.map((s, i) =>
      `<button class="pill ${E.sede === i ? "on" : ""}" data-v="${i}" style="font-size:12px">🏠 ${esc(s)}</button>`).join("")}</div>` : ""}
  ${lista.length ? `<div class="rejilla">${lista.map(c => `
    <div class="bloque curso ${E.curso === c.id ? "on" : ""}" data-c="${esc(c.id)}">
      <div class="mini" style="display:flex;gap:5px;align-items:center;margin-bottom:8px;font-size:10px">
        <span>🏠 CURSO</span><span class="chip g">${esc(c.modalidad)}</span></div>
      <b style="font-size:14.5px;display:block;line-height:1.3">${esc(c.nombre)}</b>
      ${c.inicia ? `<div class="mini" style="margin-top:8px;color:var(--verde)">📅 Inicia ${esc(new Date(c.inicia + "T00:00:00").toLocaleDateString("es-PE"))}</div>` : ""}
      <div style="display:flex;align-items:center;margin-top:6px"><span class="mini">📦 ${c.modulos} módulos</span>
        <b style="margin-left:auto;font-size:17px;color:var(--azul)">S/. ${Number(c.precio).toFixed(0)}</b></div>
    </div>`).join("")}</div>`
    : `<div class="aviso a" style="margin-top:16px">No hay cursos para esa modalidad y sede.
        Si la tabla <code>cursos</code> está vacía, corre <code>sql/02_inscripciones.sql</code> en Supabase.</div>`}`;
}
function paso4() {
  const c = cursoSel();
  if (!c) return `<div class="aviso a">Primero elige un curso en el paso 3.</div>`;
  const ms = modulosDe(c), pm = c.precio / c.modulos, t = totalCurso();
  return `
  <div class="bloque"><b style="font-size:13.5px">👤 Asesor de la venta <span class="mini">(opcional)</span></b>
    <div class="mini" style="margin:3px 0 9px">Si el alumno vino a sede o el asesor no pudo inscribirlo, asígnale la venta.</div>
    <select id="f_asesor">
      <option ${E.asesor === SIN_ASESOR ? "selected" : ""}>${SIN_ASESOR}</option>
      ${ASESORES.map(a => {
        const n = (a.nombres + " " + (a.apellidos || "")).trim();
        return `<option ${E.asesor === n ? "selected" : ""}>${esc(n)}</option>`;
      }).join("")}
    </select>
    ${ASESORES.length ? "" : `<div class="mini" style="margin-top:6px">No se pudo leer la lista de asesores.</div>`}</div>
  <div class="bloque" style="display:flex;gap:15px;align-items:center;flex-wrap:wrap">
    <div><div class="mini">📦 MÓDULOS</div><b>${c.modulos} módulos seleccionados</b>
      <div class="mini">Precio por módulo <b style="color:var(--azul)">S/. ${pm.toFixed(2)}</b></div></div>
    <div><div class="mini">PRECIO TOTAL</div><b style="font-size:19px;color:var(--verde)">S/. ${t.toFixed(2)}</b></div>
    <div style="margin-left:auto;border:1px solid #f3dca8;background:var(--ambarb);border-radius:11px;padding:9px 13px">
      <div class="mini" style="color:var(--ambar)">PRECIO FINAL</div><b style="font-size:19px">S/. ${t.toFixed(2)}</b>
      <div class="mini">🔒 Monto congelado</div></div></div>
  <div class="bloque"><b style="font-size:13.5px">🎯 Módulo de inicio</b>
    <div class="mini" style="margin:3px 0 9px">Desde qué módulo arranca el alumno.</div>
    <div class="pills" data-g="moduloInicio">${ms.map(m =>
      `<button class="pill ${E.moduloInicio === m ? "on" : ""}" data-v="${m}">${m}</button>`).join("")}</div></div>
  <div class="bloque"><b style="font-size:13.5px">💰 Precio por módulo</b>
    <div class="mini" style="margin:3px 0 9px">Edita el precio de cada módulo. El total se recalcula solo.</div>
    <div style="border:1px solid #f3dca8;background:var(--ambarb);border-radius:11px;padding:11px;margin-bottom:11px">
      <b style="font-size:13px;color:var(--ambar)">⚡ Aplicar a TODOS: S/.</b>
      <input id="f_todos" placeholder="ej. 90" style="margin-top:7px"></div>
    <div class="rejilla chica">${ms.map(m => `
      <div style="display:flex;gap:9px;align-items:center"><div style="flex:1;font-size:12px"><b>${m}</b></div>
        <div style="display:flex;gap:4px;align-items:center"><span class="mini">S/.</span>
        <input class="pmod" data-m="${m}" value="${(E.precios[m] ?? pm).toFixed(2)}" style="width:76px;text-align:center;font-weight:600"></div>
      </div>`).join("")}</div></div>
  <b style="font-size:13.5px">🏢 Marca que emite la boleta</b>
  <div class="mini" style="margin:3px 0 9px">Por defecto: <b>EDUCA</b>. Elige otra solo si se cobró con su número.</div>
  <div class="rejilla chica" data-g="marca" style="margin-bottom:14px">
    ${Object.keys(window.CONFIG.MARCAS).map(m =>
      `<button class="pill ${E.marca === m ? "on" : ""}" data-v="${esc(m)}" style="border-radius:11px;padding:11px">
        <b>${esc(m)}</b><div class="mini">RUC ${window.CONFIG.MARCAS[m].ruc} · BBB1</div></button>`).join("")}</div>
  <b style="font-size:13.5px">📄 Tipo de comprobante</b>
  <div class="rejilla chica" data-g="comprobante" style="margin:9px 0 13px">
    ${[["📋","Boleta","Con DNI del alumno"],["📄","Factura","Con RUC y razón social"],
       ["🚫","No emitir","Comprobante interno (no SUNAT)"]].map(([e, t2, s]) =>
      `<button class="pill ${E.comprobante === t2 ? "on" : ""}" data-v="${t2}" style="border-radius:11px;padding:12px">
        <div style="font-size:16px">${e}</div><b>${t2}</b><div class="mini">${s}</div></button>`).join("")}</div>
  <div class="aviso b">📱 <b>${esc(E.metodo)}:</b> pago digital — debe subir el comprobante.</div>
  <b style="font-size:13.5px">1. ¿Con qué método paga?</b>
  <div class="rejilla chica" data-g="metodo" style="margin:9px 0 14px">
    ${[["💜","Yape"],["🏦","BCP"],["💵","Efectivo"]].map(([e, t2]) =>
      `<button class="pill ${E.metodo === t2 ? "on" : ""}" data-v="${t2}" style="border-radius:11px;padding:12px">
        <div style="font-size:16px">${e}</div><b>${t2}</b></button>`).join("")}</div>
  <b style="font-size:13.5px">2. ¿Qué paga ahora?</b>
  <div class="aviso a" style="margin:9px 0">💡 El alumno debe registrar al menos un <b>adelanto</b> o pago.</div>
  <div style="border:1px solid #f3dca8;background:var(--ambarb);border-radius:11px;padding:13px;margin-bottom:14px">
    <label class="rot" style="color:var(--ambar)">🎯 ¿A qué módulo aplica el adelanto?</label>
    <select id="f_modAdelanto"><option value="">Selecciona el módulo…</option>
      ${ms.map(m => `<option ${E.modAdelanto === m ? "selected" : ""}>${m}</option>`).join("")}</select>
    <label class="rot" style="color:var(--ambar);margin-top:11px">✏ Monto que paga ahora (S/.)</label>
    <input id="f_montoAhora" value="${esc(E.montoAhora)}" placeholder="Ej: 40.00"></div>
  <b style="font-size:13.5px">3. Comprobante de pago <span class="chip r">Obligatorio</span><span class="auto">AUTO</span></b>
  <div id="zona" style="margin-top:9px"></div>
  <input id="f_enlace" value="${esc(E.enlace)}" placeholder="…o pega un enlace (Drive, WhatsApp, etc.)" style="margin-top:9px">
  <b style="font-size:13.5px;display:block;margin-top:14px">Estado de la inscripción</b>
  <div class="rejilla chica" data-g="estado" style="margin-top:9px">
    ${["✅ Activo","⏳ Pendiente"].map(t2 =>
      `<button class="pill ${E.estado === t2.slice(2) ? "on" : ""}" data-v="${t2.slice(2)}"
        style="border-radius:11px;padding:12px">${t2}</button>`).join("")}</div>`;
}
function paso5() {
  const c = cursoSel(), v = E.verif;
  const est = v && v.resultado === "verificado"
      ? ["v","Pago verificado automáticamente","El Yape calzó con el monto. La matrícula queda activa sin pasar por revisión."]
    : v && (v.resultado === "sin_calce" || v.resultado === "monto_distinto")
      ? ["a","Queda en revisión manual", v.motivo]
    : v ? ["r","Comprobante rechazado", v.motivo]
    : ["a","Falta el comprobante","Vuelve al paso 4 y sube la captura del pago."];
  const filas = [
    ["Alumno", (E.nombres + " " + E.apellidos).trim() || "—"], ["DNI", E.dni || "—"],
    ["Celular", E.celular || "—"], ["Correo", E.correo || "—"],
    ["Dirección", [E.dir, E.dist, E.prov].filter(Boolean).join(", ") || "—"],
    ["Curso", c ? c.nombre : "—"],
    ["Modalidad", E.modalidad + (E.modalidad === "Presencial" ? " · " + window.CONFIG.SEDES[E.sede] : "")],
    ["Módulo de inicio", E.moduloInicio], ["Asesor", E.asesor], ["Método de pago", E.metodo],
    ["Comprobante", E.comprobante + " · " + E.marca], ["Total", soles(totalCurso())], ["Estado", E.estado]];
  return `<div class="aviso ${est[0]}"><b>${est[1]}</b><div style="margin-top:4px">${esc(est[2])}</div></div>
  <div class="bloque"><table class="resumen">
    ${filas.map(([k, v2]) => `<tr><td class="mini">${esc(k)}</td><td>${esc(v2)}</td></tr>`).join("")}</table></div>
  ${E.archivo ? `<div class="bloque"><b style="font-size:13.5px">Comprobante adjunto</b>
    <img src="${E.archivo}" alt="Comprobante" class="vistaCap"></div>` : ""}
  ${E.guardada ? `<div class="aviso v"><b>Inscripción guardada en la base.</b>
    <div style="margin-top:4px">${E.correoEnviado
      ? "La boleta ya salió a <b>" + esc(E.correo) + "</b>."
      : "La boleta todavía no salió por correo."}
    Cuando termines, pulsa <b>Registrar otra inscripción</b> abajo para empezar una nueva.</div>
    <button class="sig" id="f_reenviar" style="margin-top:10px">
      ${E.correoEnviado ? "📧 Reenviar boleta por correo" : "📧 Enviar boleta por correo"}</button></div>` : ""}`;
}

/* ---------------- comprobante ---------------- */
function pintarZona() {
  const z = $("zona"); if (!z) return;
  const v = E.verif;
  const clase = !v ? "" : v.resultado === "verificado" ? "v"
    : (v.resultado === "sin_calce" || v.resultado === "monto_distinto") ? "a" : "r";
  const titulo = !v ? "" : { verificado: "Verificado automáticamente", duplicado: "Captura ya utilizada",
    operacion_repetida: "Operación repetida", sin_calce: "Revisión manual",
    monto_distinto: "Revisión manual", error: "No se pudo verificar" }[v.resultado] || v.resultado;

  z.innerHTML = `
    <div id="suelta" class="suelta ${v ? "usada" : ""}">
      <div style="font-size:19px">📎</div><b>Arrastra o haz clic para subir</b>
      <div class="mini">JPG o PNG — se verifica solo al soltarla</div></div>
    ${E.archivo ? `<div class="capfila">
      <img src="${E.archivo}" alt="Comprobante subido">
      <div style="min-width:0"><div class="mini">Huella de la imagen</div>
        <div class="huella">${esc(E.huella || "")}</div></div></div>` : ""}
    ${v ? `<div class="aviso ${clase}"><b>${esc(titulo)}</b>
      <div style="margin-top:4px">${esc(v.motivo || "")}</div></div>` : ""}`;

  const s = $("suelta");
  s.onclick = () => $("archivo").click();
  s.ondragover = e => { e.preventDefault(); s.classList.add("sobre"); };
  s.ondragleave = () => s.classList.remove("sobre");
  s.ondrop = e => { e.preventDefault(); s.classList.remove("sobre");
    if (e.dataTransfer.files[0]) recibir(e.dataTransfer.files[0]); };
  $("archivo").onchange = e => { if (e.target.files[0]) recibir(e.target.files[0]); };
}

async function recibir(archivo) {
  let leido;
  try { leido = await leerArchivo(archivo); }
  catch (e) { E.verif = { resultado: "error", motivo: e.message }; return pintarZona(); }

  E.archivo = leido.url;
  E.huella = huellaDeImagen(leido.img);
  E.verif = { resultado: "error", motivo: "Verificando…" };
  pintarZona();

  /* La inscripción tiene que existir antes de poder asociarle un pago */
  if (!E.inscripcionId) {
    const r = await guardarInscripcion();
    if (r.error) { E.verif = { resultado: "error", motivo: r.error }; return pintarZona(); }
  }

  const texto = leerTextoYape(E.enlace);
  const monto = texto.monto != null ? texto.monto : totalCurso();
  E.verif = await asociarComprobante(E.inscripcionId, E.huella, monto);
  pintarZona();
}

async function guardarInscripcion() {
  const c = cursoSel();
  const r = await crearInscripcion({
    dni: E.dni, alumno: (E.nombres + " " + E.apellidos).trim() || "Sin nombre",
    celular: E.celular || null, correo: E.correo || null,
    direccion: [E.dir, E.dist, E.prov].filter(Boolean).join(", ") || null,
    curso_id: c ? c.id : null, curso_nombre: c ? c.nombre : "—",
    modalidad: E.modalidad, sede: E.modalidad === "Presencial" ? window.CONFIG.SEDES[E.sede] : "Virtual",
    modulo_inicio: E.moduloInicio, total: totalCurso(), asesor: E.asesor,
    marca: E.marca, comprobante: E.comprobante, metodo_pago: E.metodo,
    registrado_por: yo ? yo.id : null
  });
  if (r.error) return r;
  E.inscripcionId = r.id; E.guardada = true;
  return r;
}

/* ---------------- eventos ---------------- */
function enlazar() {
  document.querySelectorAll("#contenido [data-g]").forEach(g => {
    const campo = g.dataset.g;
    g.querySelectorAll("[data-v]").forEach(b => b.onclick = () => {
      let v = b.dataset.v; if (campo === "sede") v = +v;
      E[campo] = v;
      if (campo === "modalidad" || campo === "sede") E.curso = null;
      render();
    });
  });
  document.querySelectorAll(".curso").forEach(d => d.onclick = () => {
    E.curso = d.dataset.c; E.moduloInicio = "M1"; E.precios = {}; render(); });
  ["dni","nombres","apellidos","celular","correo","cual","dep","prov","dist","ciudad",
   "dir","enlace","montoAhora"].forEach(k => {
    const e = $("f_" + k);
    if (e) e.oninput = () => {
      E[k] = e.value; limpiarError(e);
      if (["dni","nombres","apellidos"].includes(k)) pintarBoleta();
    };
  });
  ["sexo","fnac","origen","modAdelanto","asesor"].forEach(k => {
    const e = $("f_" + k);
    if (e) e.onchange = () => { E[k] = e.value; limpiarError(e); };
  });
  document.querySelectorAll(".pmod").forEach(i => i.onchange = () => {
    E.precios[i.dataset.m] = Number(i.value) || 0; render(); });
  const td = $("f_todos");
  if (td) td.onchange = () => {
    const v = Number(td.value); if (!v) return;
    modulosDe(cursoSel()).forEach(m => E.precios[m] = v); render(); };
  const re = $("f_reenviar");
  if (re) re.onclick = async () => {
    re.disabled = true; re.textContent = "Enviando…";
    const r = await enviarBoleta(E, cursoSel(), totalCurso());
    re.disabled = false;
    if (r.error) { re.textContent = "📧 Reintentar envío"; return aviso(r.error); }
    E.correoEnviado = true;
    aviso("Boleta enviada a " + r.correo, "v");
    render();
  };
  document.querySelectorAll(".copiar").forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.c); aviso("Copiado.", "v"); }
    catch (_) { aviso("Tu navegador no dejó copiar."); } });
}

/* ---------------- validación ----------------
   Los campos marcados con * en la pantalla son los que se exigen
   aquí. Nada de seguir con el formulario a medio llenar: lo que
   falte se pinta en rojo y el foco salta al primero. */
const OBLIGATORIOS = {
  1: [["dni", "Número de documento"], ["nombres", "Nombres"], ["apellidos", "Apellidos"],
      ["sexo", "Sexo"], ["fnac", "Fecha de nacimiento"], ["celular", "Celular / WhatsApp"],
      ["correo", "Correo personal"], ["cual", "¿Cuál? (origen de la venta)"]],
  2: [["dep", "Departamento"], ["prov", "Provincia"], ["dist", "Distrito"],
      ["dir", "Dirección completa"]]
};

function marcarError(k) {
  const e = $("f_" + k);
  if (!e) return;
  e.style.borderColor = "#d93025";
  e.style.background = "#fff5f5";
}
function limpiarError(e) {
  if (!e) return;
  e.style.borderColor = "";
  e.style.background = "";
}

/* Devuelve el primer problema del paso, o null si está todo bien. */
function revisarPaso(n) {
  for (const [k, rotulo] of (OBLIGATORIOS[n] || [])) {
    if (!String(E[k] ?? "").trim()) return [k, "Falta completar: " + rotulo + "."];
  }
  if (n === 1) {
    if (E.doc === "DNI Peruano" && !/^[0-9]{8}$/.test(E.dni))
      return ["dni", "El DNI debe tener 8 dígitos."];
    if (E.doc !== "DNI Peruano" && E.dni.trim().length < 6)
      return ["dni", "El número de documento es muy corto."];
    if (!/^[0-9]{9}$/.test(E.celular.replace(/\s/g, "")))
      return ["celular", "El celular debe tener 9 dígitos."];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(E.correo.trim()))
      return ["correo", "Ese correo no tiene un formato válido."];
  }
  if (n === 3 && !E.curso) return [null, "Elige un curso para continuar."];
  return null;
}

/* Deja el asistente como recién abierto, para la siguiente venta. */
function reiniciar() {
  Object.assign(E, estadoInicial());
  render();
  aviso("Listo para la siguiente inscripción.", "v");
}

async function avanzar() {
  if (E.paso < 5) {
    const problema = revisarPaso(E.paso);
    if (problema) {
      const [campo, mensaje] = problema;
      if (campo) { marcarError(campo); const e = $("f_" + campo); if (e) e.focus(); }
      return aviso(mensaje);
    }
    E.paso++; render(); return;
  }

  /* Paso 5: si ya se guardó, el botón arranca una inscripción nueva. */
  if (E.guardada) return reiniciar();

  if (!E.inscripcionId) {
    const r = await guardarInscripcion();
    if (r.error) return aviso(r.error);
  }
  aviso("Inscripción guardada.", "v");
  render();

  /* El correo va después de guardar y nunca bloquea la matrícula:
     si falla, la inscripción ya está en la base y queda el botón
     de reenvío en esta misma pantalla. */
  if (!E.correoEnviado) {
    const c = await enviarBoleta(E, cursoSel(), totalCurso());
    if (c.error) aviso("Inscripción guardada, pero el correo no salió: " + c.error);
    else { E.correoEnviado = true; aviso("Boleta enviada a " + c.correo, "v"); render(); }
  }
}

function aviso(m, c) {
  const d = document.createElement("div");
  d.className = "flotante aviso " + (c || "a");
  d.textContent = m;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 3400);
}
