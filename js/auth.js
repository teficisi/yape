/* ============================================================
   auth.js — Sesión
   El usuario escribe su DNI; por dentro se convierte en correo.
   ============================================================ */

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

export const sb = createClient(
    window.CONFIG.SUPABASE_URL,
    window.CONFIG.SUPABASE_KEY,
  { auth: { persistSession: true, autoRefreshToken: true } }
  );

export async function ingresar(dni, contrasena) {
    dni = String(dni || "").trim();
    if (!/^[0-9]{8}$/.test(dni)) return { ok: false, error: "El DNI debe tener 8 dígitos." };
    if (!contrasena)             return { ok: false, error: "Escribe tu contraseña." };

  const { data, error } = await sb.auth.signInWithPassword({
        email: window.dniACorreo(dni),
        password: contrasena
  });

  if (error) {
        const crudo = (error.message || "").toLowerCase();
        let amable = "DNI o contraseña incorrectos.";
        if (crudo.includes("email not confirmed"))
                amable = "La cuenta existe pero no está confirmada. Avisa a Sistemas.";
        else if (crudo.includes("too many") || crudo.includes("rate limit"))
                amable = "Demasiados intentos seguidos. Espera un minuto.";
        else if (crudo.includes("failed to fetch") || crudo.includes("network"))
                amable = "No hay conexión con el servidor.";
        return { ok: false, error: amable };
  }

  const perfil = await cargarPerfil(data.user.id);
    if (!perfil)        { await sb.auth.signOut(); return { ok: false, error: "Tu usuario no tiene perfil. Avisa a Sistemas." }; }
    if (!perfil.activo) { await sb.auth.signOut(); return { ok: false, error: "Tu cuenta está desactivada." }; }
    return { ok: true, perfil };
}

export async function cargarPerfil(id) {
    const { data, error } = await sb
      .from("perfiles")
      .select("id, dni, nombres, apellidos, rol, activo")
      .eq("id", id)
      .maybeSingle();
    return error ? null : data;
}

export async function perfilActual() {
    const { data: { session } } = await sb.auth.getSession();
    return session ? cargarPerfil(session.user.id) : null;
}

export async function exigirSesion() {
    const p = await perfilActual();
    if (!p || !p.activo) { window.location.replace("index.html"); return null; }
    return p;
}

export async function salir() {
    await sb.auth.signOut();
    window.location.replace("index.html");
}
