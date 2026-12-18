/* ============================================================
   config.js — Datos de conexión
   Estos valores son públicos por diseño: la clave publicable solo
   sirve para hablar con Supabase, y la seguridad real vive en las
   políticas RLS de la base.

   NUNCA poner aquí la service_role key ni el token del lector.
   ============================================================ */

window.CONFIG = {
  SUPABASE_URL: "https://vsaodwhezomnedguegjq.supabase.co",
  SUPABASE_KEY: "sb_publishable_VguK64kw2qg-454R6AySdQ_3yQimX9f",

  /* El usuario entra con su DNI. Supabase Auth necesita un correo,
     así que por dentro se arma <dni>@example.com */
  DOMINIO_INTERNO: "example.com",

  /* Margen en minutos para dar por bueno el cruce de hora entre la
     captura y la notificación del celular. Empieza ancho y ciérralo
     cuando tengas datos reales. */
  MINUTOS_TOLERANCIA: 10,

  /* Distancia máxima entre dos huellas de imagen para considerarlas
     la misma captura. 0 = idénticas. 5 aguanta recorte y recompresión. */
  DISTANCIA_HUELLA: 5,

  /* Las cuentas de Yape que alimentan el lector. Cada una tiene su
     celular con su propio Automate y su propia lector_clave.
     Agregar una tercera es agregar un renglon aqui mas una fila en
     la tabla `cuentas` de Supabase. La web se acomoda sola. */
  LECTORES: [
    { marca: "EDUCA", etiqueta: "Yape EDUCA", telefono: "919739851" },
    { marca: "IPSE",  etiqueta: "Yape IPSE",  telefono: "916371126" }
  ],

  SEDES: [
    "Sede Los Olivos – Jr. César Vallejo 881",
    "Sede Los Olivos – Alfredo Mendiola 6315"
  ],

  MARCAS: {
    "EDUCA":         { ruc: "20614387778", emp: "Corporación Peruana en Ciencias de la Educación S.A.C" },
    "CESUP / CECAP": { ruc: "20615145565", emp: "CESUP / CECAP" },
    "IPSE":          { ruc: "20614656990", emp: "IPSE" },
    "ICEPP":         { ruc: "20615227847", emp: "ICEPP" }
  }
};

window.dniACorreo = function (dni) {
  return String(dni).trim() + "@" + window.CONFIG.DOMINIO_INTERNO;
};
