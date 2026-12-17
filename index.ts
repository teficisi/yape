// ----------------------------------------------------------------------
//  enviar-boleta — Edge Function
//  Manda al alumno su boleta en PDF, sus datos de acceso y cuando
//  empieza el curso. Sale por el SMTP de Gmail.
//
//  Reglas:
//   1. Solo entra con sesion iniciada (verify_jwt queda ENCENDIDO).
//      El PDF lo arma el navegador y lo manda en base64.
//   2. La contrasena de aplicacion de Gmail vive en los secretos de
//      Supabase, nunca en el repo ni en el navegador.
//   3. Si el correo falla, la inscripcion YA quedo guardada: esto no
//      puede tumbar una matricula. Devuelve el error y nada mas.
// ----------------------------------------------------------------------

import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const MAX_PDF = 4 * 1024 * 1024;   // 4 MB en base64, de sobra para una boleta

function respuesta(codigo: number, cuerpo: unknown) {
  return new Response(JSON.stringify(cuerpo), {
    status: codigo,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS"
    }
  });
}

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return respuesta(200, { ok: true });
  if (req.method !== "POST")    return respuesta(405, { ok: false, error: "Solo POST" });

  const usuario = Deno.env.get("GMAIL_USER");
  const clave   = Deno.env.get("GMAIL_APP_PASSWORD");
  if (!usuario || !clave) {
    return respuesta(500, {
      ok: false,
      error: "Faltan los secretos GMAIL_USER y GMAIL_APP_PASSWORD en Supabase"
    });
  }

  let c: Record<string, string>;
  try { c = await req.json(); }
  catch { return respuesta(400, { ok: false, error: "Cuerpo invalido" }); }

  const para = String(c.correo ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(para)) {
    return respuesta(400, { ok: false, error: "El correo del alumno no es valido" });
  }

  const pdf = String(c.pdf_base64 ?? "");
  if (pdf && pdf.length > MAX_PDF) {
    return respuesta(400, { ok: false, error: "El PDF pesa demasiado" });
  }

  const alumno  = esc(c.alumno || "alumno");
  const curso   = esc(c.curso || "—");
  const inicia  = esc(c.inicia || "por confirmar");
  const sede    = esc(c.sede || "—");
  const modal   = esc(c.modalidad || "—");
  const modulo  = esc(c.modulo_inicio || "—");
  const total   = esc(c.total || "—");
  const marca   = esc(c.marca || "EDUCA");
  const usrPlat = esc(c.usuario_plataforma || "—");
  const pwdPlat = esc(c.clave_plataforma || "—");

  const html = `
<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;color:#1d2330">
  <div style="background:#1d6ff2;height:4px;border-radius:4px"></div>
  <h2 style="margin:20px 0 6px">Bienvenido a ${marca}, ${alumno}</h2>
  <p style="margin:0 0 20px;color:#5a6474">Tu matricula quedo registrada. Aqui tienes todo lo que necesitas.</p>

  <h3 style="margin:22px 0 8px;font-size:15px">Tu curso</h3>
  <table style="width:100%;border-collapse:collapse;font-size:14px">
    <tr><td style="padding:7px 0;color:#5a6474;width:42%">Curso</td><td><b>${curso}</b></td></tr>
    <tr><td style="padding:7px 0;color:#5a6474">Empieza</td><td><b>${inicia}</b></td></tr>
    <tr><td style="padding:7px 0;color:#5a6474">Modalidad</td><td>${modal}</td></tr>
    <tr><td style="padding:7px 0;color:#5a6474">Sede</td><td>${sede}</td></tr>
    <tr><td style="padding:7px 0;color:#5a6474">Modulo de inicio</td><td>${modulo}</td></tr>
    <tr><td style="padding:7px 0;color:#5a6474">Total</td><td><b>${total}</b></td></tr>
  </table>

  <h3 style="margin:26px 0 8px;font-size:15px">Tu acceso a la plataforma</h3>
  <div style="background:#f4f7fc;border:1px solid #dde5f2;border-radius:10px;padding:14px;font-size:14px">
    <div style="margin-bottom:8px"><span style="color:#5a6474">Usuario</span><br>
      <code style="font-size:14px">${usrPlat}</code></div>
    <div><span style="color:#5a6474">Contrasena inicial</span><br>
      <code style="font-size:14px">${pwdPlat}</code></div>
    <div style="margin-top:12px;color:#8a4b00;background:#fff6e5;border-radius:7px;padding:9px;font-size:13px">
      Cambiala la primera vez que entres. Esta contrasena es facil de adivinar
      porque se arma con tus iniciales y tu documento.
    </div>
  </div>

  ${pdf ? `<p style="margin:24px 0 0;font-size:14px">Adjuntamos tu comprobante en PDF.</p>` : ""}

  <p style="margin:26px 0 0;font-size:12px;color:#8e97a6">
    Este correo se genero automaticamente al registrar tu matricula.
    Si no reconoces esta inscripcion, respondenos a este mismo correo.
  </p>
</div>`;

  const cliente = new SMTPClient({
    connection: {
      hostname: "smtp.gmail.com",
      port: 465,
      tls: true,
      auth: { username: usuario, password: clave }
    }
  });

  try {
    await cliente.send({
      from: `${marca} <${usuario}>`,
      to: para,
      subject: `Tu matricula en ${marca} — ${curso}`,
      html,
      attachments: pdf
        ? [{
            filename: `comprobante-${String(c.dni || "alumno")}.pdf`,
            encoding: "base64",
            content: pdf,
            contentType: "application/pdf"
          }]
        : []
    });
    await cliente.close();
    return respuesta(200, { ok: true, enviado_a: para });
  } catch (e) {
    try { await cliente.close(); } catch (_) { /* ya estaba cerrado */ }
    console.error("smtp", e);
    return respuesta(502, { ok: false, error: String((e as Error).message || e) });
  }
});
