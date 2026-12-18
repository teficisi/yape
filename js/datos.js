/* ============================================================
   datos.js — Todo lo que habla con Supabase
   ============================================================ */

import { sb } from "./auth.js?v=202612181318";

export const ZONA = "-05:00";   /* Lima. Perú no cambia de hora. */

/* ------------------------------------------------------------
   Cursos
   ------------------------------------------------------------ */
export async function listarCursos() {
  const { data, error } = await sb
    .from("cursos").select("*").eq("activo", true).order("precio").order("id");
  if (error) { console.error("listarCursos", error); return []; }
  return data || [];
}

/* ------------------------------------------------------------
   El lector: las notificaciones que mandó Automate
   ------------------------------------------------------------ */
/* Los asesores que pueden quedar como dueños de una venta.
   Viven en su propia tabla `asesores`: un nombre y nada más. No
   son usuarios del sistema ni tienen rol, así que dar de alta uno
   es insertar una fila. */
export async function listarAsesores() {
  const { data, error } = await sb
    .from("asesores")
    .select("id, nombre")
    .eq("activo", true)
    .order("nombre");
  if (error) { console.error("listarAsesores", error); return []; }
  return data || [];
}

export async function listarYapes(limite, marca) {
  let q = sb.from("v_yapes").select("*");
  if (marca) q = q.eq("marca", marca);
  const { data, error } = await q
    .order("ocurrido_en", { ascending: false })
    .limit(limite || 200);
  if (error) { console.error("listarYapes", error); return { error: error.message, filas: [] }; }
  return { filas: data || [] };
}

/* Avisa cuando entra un pago nuevo o se aplica uno. Devuelve la
   función para desconectarse. */
export function escucharYapes(alCambiar) {
  const canal = sb.channel("lector-yapes")
    .on("postgres_changes", { event: "*", schema: "public", table: "pagos" },        () => alCambiar())
    .on("postgres_changes", { event: "*", schema: "public", table: "comprobantes" }, () => alCambiar())
    .subscribe();
  return () => { try { sb.removeChannel(canal); } catch (_) {} };
}

/* ------------------------------------------------------------
   Inscripciones
   ------------------------------------------------------------ */
export async function crearInscripcion(datos) {
  const { data, error } = await sb
    .from("inscripciones").insert(datos).select("id").single();

  /* No hay tope por curso: un alumno puede matricularse en el mismo
     curso en EDUCA y en IPSE, o repetirlo. Lo que no se puede
     repetir es el pago — de eso se encargan los dos candados de
     `comprobantes` (la huella de la captura y el pago de Yape),
     que valen para las dos marcas juntas. Ver sql/07. */
  if (error) return { error: "No se pudo guardar la inscripción. " + error.message };
  return { id: data.id };
}

export async function listarInscripciones(limite, marca) {
  let q = sb.from("inscripciones").select("*");
  if (marca) q = q.eq("marca", marca);
  const { data, error } = await q
    .order("creado_en", { ascending: false })
    .limit(limite || 100);
  if (error) return [];
  return data || [];
}

/* ------------------------------------------------------------
   La verificación.

   El navegador solo manda la huella de la imagen y el monto que
   leyó. Quién decide es Postgres: ahí viven las restricciones
   unique que impiden reusar una captura, y ahí no llega nadie
   con la consola del navegador abierta.
   ------------------------------------------------------------ */
export async function asociarComprobante(inscripcionId, huella, monto) {
  const { data, error } = await sb.rpc("asociar_comprobante", {
    p_inscripcion: inscripcionId,
    p_huella: huella,
    p_monto: monto == null ? null : Number(monto)
  });

  if (error) {
    if ((error.message || "").includes("FALTA_HUELLA"))
      return { resultado: "error", motivo: "No se pudo leer la imagen." };
    if ((error.message || "").includes("NO_EXISTE_INSCRIPCION"))
      return { resultado: "error", motivo: "La inscripción ya no existe." };
    if ((error.message || "").includes("asociar_comprobante"))
      return { resultado: "error", motivo: "Falta correr sql/02_inscripciones.sql en Supabase." };
    return { resultado: "error", motivo: error.message };
  }
  return data;
}

/* ------------------------------------------------------------
   Huella perceptual de una imagen.

   La imagen se reduce a 8x8 en gris y cada casilla se compara con
   el promedio. Dos capturas de la misma pantalla dan la misma
   huella aunque cambien de tamaño o de compresión, que es lo que
   hace un vivo cuando reenvía una captura vieja.
   ------------------------------------------------------------ */
export function huellaDeImagen(img) {
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = 8;
  const ctx = lienzo.getContext("2d");
  ctx.drawImage(img, 0, 0, 8, 8);
  const d = ctx.getImageData(0, 0, 8, 8).data, gris = [];
  for (let i = 0; i < 256; i += 4)
    gris.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
  const media = gris.reduce((a, b) => a + b, 0) / 64;
  return gris.map(v => (v > media ? "1" : "0")).join("");
}

export function leerArchivo(archivo) {
  return new Promise((listo, falla) => {
    if (!archivo.type.startsWith("image/")) return falla(new Error("Eso no es una imagen."));
    if (archivo.size > 100 * 1024 * 1024)   return falla(new Error("La imagen pesa más de 100 MB."));
    const lector = new FileReader();
    lector.onerror = () => falla(new Error("No se pudo leer el archivo."));
    lector.onload = () => {
      const img = new Image();
      img.onerror = () => falla(new Error("La imagen está dañada."));
      img.onload  = () => listo({ img, url: lector.result });
      img.src = lector.result;
    };
    lector.readAsDataURL(archivo);
  });
}

/* ------------------------------------------------------------
   Lectura del texto de una notificación de Yape
   ------------------------------------------------------------ */
export function leerTextoYape(t) {
  const m = (t || "").match(/S\/\s*([\d.,]+)/);
  const c = (t || "").match(/seguridad\s*es:?\s*(\d{3})/i);
  const n = (t || "").match(/^(.+?)\s+te\s+(?:envió|envio|yape[oó])/i);
  return {
    monto: m ? Number(m[1].replace(/,/g, "")) : null,
    codigo: c ? c[1] : null,
    remitente: n ? n[1].trim() : null
  };
}

/* ------------------------------------------------------------
   Formato
   ------------------------------------------------------------ */
export function soles(n) {
  const v = Number(n);
  return "S/ " + (isFinite(v) ? v : 0).toLocaleString("es-PE",
    { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fechaHora(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "—";
  const p = n => String(n).padStart(2, "0");
  return p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear() +
         " " + p(d.getHours()) + ":" + p(d.getMinutes());
}

export function horaRelativa(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return String(iso || "");
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const dd = new Date(d); dd.setHours(0, 0, 0, 0);
  const dif = Math.round((hoy - dd) / 86400000);
  const hora = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  if (dif === 0) return "hoy " + hora;
  if (dif === 1) return "ayer " + hora;
  return fechaHora(iso);
}

/* Escapar antes de meter cualquier dato de la base en HTML */
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
