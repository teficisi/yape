/* ============================================================
   correo.js — Mandar la boleta al alumno

   El PDF se arma aquí en el navegador (el mismo que descarga el
   botón) y se manda en base64 a la Edge Function `enviar-boleta`,
   que es la única que conoce la contraseña del Gmail.

   Si el envío falla no pasa nada grave: la inscripción ya quedó
   guardada antes. Se avisa y se puede reintentar.
   ============================================================ */

import { sb } from "./auth.js";
import { boletaPDF } from "./pdf.js";
import { soles } from "./datos.js";

export async function enviarBoleta(E, curso, total) {
  const correo = String(E.correo || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo))
    return { error: "El alumno no tiene un correo válido." };

  const d = boletaPDF(E, curso, total);
  if (!d) return { error: "No se pudo generar el PDF." };

  let pdf64 = "";
  try { pdf64 = d.output("datauristring").split(",")[1] || ""; }
  catch (_) { return { error: "No se pudo convertir el PDF." }; }

  const { data: { session } } = await sb.auth.getSession();
  if (!session) return { error: "Tu sesión expiró. Vuelve a entrar." };

  const iniciales = (((E.nombres || "X").trim()[0] || "X") +
                     ((E.apellidos || "X").trim()[0] || "X")).toUpperCase();

  const cuerpo = {
    correo,
    dni: E.dni,
    alumno: (E.nombres + " " + E.apellidos).trim(),
    curso: curso ? curso.nombre : "—",
    inicia: curso && curso.inicia
      ? new Date(curso.inicia + "T00:00:00").toLocaleDateString("es-PE",
          { day: "2-digit", month: "long", year: "numeric" })
      : "por confirmar",
    modalidad: E.modalidad,
    sede: E.modalidad === "Presencial" ? window.CONFIG.SEDES[E.sede] : "Virtual",
    modulo_inicio: E.moduloInicio,
    total: soles(total),
    marca: E.marca,
    usuario_plataforma: (E.dni || "00000000") + "@institutoeduca.pe",
    clave_plataforma: iniciales + "@" + (E.dni || "00000000"),
    pdf_base64: pdf64
  };

  try {
    const r = await fetch(window.CONFIG.SUPABASE_URL + "/functions/v1/enviar-boleta", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": window.CONFIG.SUPABASE_KEY,
        "Authorization": "Bearer " + session.access_token
      },
      body: JSON.stringify(cuerpo)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok)
      return { error: j.error || ("El servidor respondió " + r.status) };
    return { ok: true, correo };
  } catch (_) {
    return { error: "No hay conexión con el servidor de correo." };
  }
}
