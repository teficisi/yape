/* ============================================================
   pdf.js — El comprobante tal como saldrá
   Usa jsPDF, que app.html carga desde cdnjs.
   ============================================================ */

import { soles } from "./datos.js?v=202612171216";

export function enLetras(n) {
  const U = ["","UNO","DOS","TRES","CUATRO","CINCO","SEIS","SIETE","OCHO","NUEVE",
             "DIEZ","ONCE","DOCE","TRECE","CATORCE","QUINCE"];
  const D = {2:"VEINTE",3:"TREINTA",4:"CUARENTA",5:"CINCUENTA",6:"SESENTA",7:"SETENTA",8:"OCHENTA",9:"NOVENTA"};
  const C = {1:"CIENTO",2:"DOSCIENTOS",3:"TRESCIENTOS",4:"CUATROCIENTOS",5:"QUINIENTOS",
             6:"SEISCIENTOS",7:"SETECIENTOS",8:"OCHOCIENTOS",9:"NOVECIENTOS"};
  const entero = Math.floor(n), cent = Math.round((n - entero) * 100);
  const ch = x => {
    if (x === 0) return "";
    if (x < 16) return U[x];
    if (x < 20) return "DIECI" + U[x - 10];
    if (x < 100) { const z = Math.floor(x / 10), r = x % 10;
      return r ? (z === 2 ? "VEINTI" + U[r] : D[z] + " Y " + U[r]) : D[z]; }
    if (x === 100) return "CIEN";
    if (x < 1000) { const z = Math.floor(x / 100), r = x % 100; return C[z] + (r ? " " + ch(r) : ""); }
    const mi = Math.floor(x / 1000), r = x % 1000;
    return (mi === 1 ? "MIL" : ch(mi) + " MIL") + (r ? " " + ch(r) : "");
  };
  return ch(entero) + " CON " + String(cent).padStart(2, "0") + "/100 SOLES";
}

/* La vista previa del costado, en HTML */
export function boletaHTML(E, curso, total) {
  const m = window.CONFIG.MARCAS[E.marca];
  const grav = total / 1.18;
  const nom = (E.nombres + " " + E.apellidos).trim();
  const esc = s => String(s ?? "").replace(/[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  return `
  <div class="emp"><div><div class="logo">◆Educa</div>
    <b style="font-size:10.5px">${esc(m.emp)}</b>
    <div class="mini" style="font-size:8.5px">CAL. CESAR VALLEJO NRO. 881 URB. MERCURIO<br>
      LOS OLIVOS · LIMA · LIMA<br>institutoeduca.pe · contacto@institutoeduca.pe</div></div>
    <div class="ruc">RUC ${m.ruc}<br>${E.comprobante === "Factura" ? "FACTURA" : "BOLETA DE VENTA"} ELECTRÓNICA<br>BBB1-________</div></div>
  <div class="cli"><div class="mini" style="font-size:8.5px;font-weight:700">DATOS DEL CLIENTE</div>
    DNI: <b>${esc(E.dni) || "—"}</b><br>DENOMINACIÓN: <b>${esc(nom) || "—"}</b><br>
    FECHA: <b>${new Date().toLocaleDateString("es-PE")}</b> · MONEDA: <b>SOLES</b></div>
  <table><tr><th>CANT</th><th>UM</th><th>DESCRIPCIÓN</th><th style="text-align:right">IMPORTE</th></tr>
    <tr><td>1</td><td>ZZ</td><td>Servicio educativo${curso ? ":<br>" + esc(curso.nombre) : ""}</td>
      <td style="text-align:right">${total.toFixed(2)}</td></tr></table>
  <div class="tot"><div>GRAVADA<span>S/ ${grav.toFixed(2)}</span></div>
    <div>IGV 18%<span>S/ ${(total - grav).toFixed(2)}</span></div>
    <div>TOTAL<span class="f">S/ ${total.toFixed(2)}</span></div></div>
  <div class="son">SON: ${total ? enLetras(total) : "—"}</div>
  <div>OBSERVACIONES: Servicio educativo</div>
  <div>FORMA DE PAGO: ${esc(E.metodo)}</div>
  <div class="fin">Representación de la ${esc(E.comprobante.toUpperCase())} electrónica — se emite oficialmente al confirmar.</div>`;
}

/* El PDF de verdad, A4 */
export function boletaPDF(E, curso, total) {
  const J = window.jspdf && window.jspdf.jsPDF;
  if (!J) return null;

  const m = window.CONFIG.MARCAS[E.marca];
  const grav = total / 1.18;
  const nom = (E.nombres + " " + E.apellidos).trim() || "—";
  const d = new J({ unit: "mm", format: "a4" });
  const L = 18, R = 192, ancho = R - L;
  let y = 18;

  d.setFillColor(29, 111, 242); d.rect(0, 0, 210, 3, "F");

  d.setFont("helvetica", "bold"); d.setFontSize(15); d.setTextColor(29, 111, 242);
  d.text("EDUCA", L, y);
  d.setFont("helvetica", "normal"); d.setFontSize(8.5); d.setTextColor(60, 60, 60);
  d.text(m.emp, L, y + 5);
  d.text("CAL. CESAR VALLEJO NRO. 881 URB. MERCURIO", L, y + 9);
  d.text("LOS OLIVOS · LIMA · LIMA", L, y + 13);
  d.text("institutoeduca.pe · contacto@institutoeduca.pe", L, y + 17);

  d.setDrawColor(29, 111, 242); d.setLineWidth(.7); d.roundedRect(135, y - 6, 57, 24, 2, 2);
  d.setFont("helvetica", "bold"); d.setFontSize(9); d.setTextColor(29, 111, 242);
  d.text("RUC " + m.ruc, 163.5, y, { align: "center" });
  d.setFontSize(8);
  d.text(E.comprobante === "Factura" ? "FACTURA" : "BOLETA DE VENTA", 163.5, y + 5, { align: "center" });
  d.text("ELECTRÓNICA", 163.5, y + 9, { align: "center" });
  d.setFontSize(9); d.text("BBB1-________", 163.5, y + 15, { align: "center" });

  y += 28;
  d.setDrawColor(215, 219, 228); d.setLineWidth(.3); d.roundedRect(L, y, ancho, 24, 2, 2);
  d.setFont("helvetica", "bold"); d.setFontSize(7.5); d.setTextColor(110, 115, 125);
  d.text("DATOS DEL CLIENTE", L + 4, y + 5.5);
  d.setFontSize(9); d.setTextColor(30, 30, 30);
  d.setFont("helvetica", "normal"); d.text("DNI:", L + 4, y + 11);
  d.setFont("helvetica", "bold");   d.text(String(E.dni || "—"), L + 16, y + 11);
  d.setFont("helvetica", "normal"); d.text("DENOMINACIÓN:", L + 4, y + 16);
  d.setFont("helvetica", "bold");   d.text(nom.toUpperCase(), L + 36, y + 16);
  d.setFont("helvetica", "normal"); d.text("FECHA:", L + 4, y + 21);
  d.setFont("helvetica", "bold");   d.text(new Date().toLocaleDateString("es-PE"), L + 18, y + 21);
  d.setFont("helvetica", "normal"); d.text("MONEDA:", L + 50, y + 21);
  d.setFont("helvetica", "bold");   d.text("SOLES", L + 65, y + 21);

  y += 32;
  d.setFillColor(244, 246, 250); d.rect(L, y, ancho, 8, "F");
  d.setFont("helvetica", "bold"); d.setFontSize(7.5); d.setTextColor(110, 115, 125);
  d.text("CANT", L + 3, y + 5.5); d.text("UM", L + 18, y + 5.5);
  d.text("DESCRIPCIÓN", L + 30, y + 5.5); d.text("IMPORTE", R - 3, y + 5.5, { align: "right" });
  y += 12;
  d.setFont("helvetica", "normal"); d.setFontSize(9); d.setTextColor(30, 30, 30);
  d.text("1", L + 3, y); d.text("ZZ", L + 18, y);
  const desc = d.splitTextToSize("Servicio educativo" + (curso ? ": " + curso.nombre : ""), 100);
  d.text(desc, L + 30, y);
  d.text(total.toFixed(2), R - 3, y, { align: "right" });
  y += Math.max(desc.length * 4.4, 6) + 4;

  d.setDrawColor(29, 111, 242); d.setLineWidth(.8); d.line(L, y, R, y);
  y += 6;
  d.setFontSize(9);
  d.setFont("helvetica", "normal"); d.setTextColor(90, 95, 105); d.text("GRAVADA", L + 3, y);
  d.setFont("helvetica", "bold");   d.setTextColor(30, 30, 30); d.text("S/ " + grav.toFixed(2), R - 3, y, { align: "right" }); y += 6;
  d.setFont("helvetica", "normal"); d.setTextColor(90, 95, 105); d.text("IGV 18%", L + 3, y);
  d.setFont("helvetica", "bold");   d.setTextColor(30, 30, 30); d.text("S/ " + (total - grav).toFixed(2), R - 3, y, { align: "right" }); y += 7;
  d.setFont("helvetica", "bold"); d.setFontSize(11); d.setTextColor(30, 30, 30); d.text("TOTAL", L + 3, y);
  d.setTextColor(22, 163, 74); d.text("S/ " + total.toFixed(2), R - 3, y, { align: "right" });

  y += 10;
  d.setDrawColor(215, 219, 228); d.setLineWidth(.3); d.roundedRect(L, y, ancho, 10, 2, 2);
  d.setFont("helvetica", "normal"); d.setFontSize(8.5); d.setTextColor(30, 30, 30);
  d.text("SON: " + (total ? enLetras(total) : "—"), L + 4, y + 6.5);

  y += 17;
  d.setFontSize(9); d.setTextColor(60, 60, 60);
  d.text("OBSERVACIONES: Servicio educativo", L, y); y += 5;
  d.text("FORMA DE PAGO: " + E.metodo, L, y); y += 5;
  if (curso) {
    d.text("MODALIDAD: " + E.modalidad + (E.modalidad === "Presencial" ? " · " + window.CONFIG.SEDES[E.sede] : ""), L, y); y += 5;
    d.text("MÓDULO DE INICIO: " + E.moduloInicio, L, y); y += 5;
  }
  d.text("ASESOR: " + E.asesor, L, y);

  d.setFontSize(7.5); d.setTextColor(150, 155, 165); d.setFont("helvetica", "italic");
  d.text("Representación de la " + E.comprobante.toUpperCase() +
         " electrónica — se emite oficialmente al confirmar.", 105, 282, { align: "center" });
  return d;
}

export function descargarPDF(E, curso, total) {
  const d = boletaPDF(E, curso, total);
  if (!d) return { error: "No se pudo cargar el generador de PDF." };
  const nombre = "comprobante-" + (E.dni || "sin-dni") + "-" +
                 new Date().toISOString().slice(0, 10) + ".pdf";
  d.save(nombre);
  return { ok: true, nombre };
}

export { soles };
