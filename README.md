# Educa · Inscripciones y Yapes

Web de inscripciones con **verificación automática del pago por Yape**.
Sin backend propio: HTML, CSS y JavaScript sobre Supabase.

---

## Qué hace

**INSCRIPCIONES** — el asistente de 5 pasos (alumno, ubicación, curso, pago,
confirmación), con la vista previa de la boleta al costado y descarga del
comprobante en PDF.

**YAPES AUTOMATE** — el lector. Muestra en vivo las notificaciones que el
celular va leyendo y mandando con Automate. Solo muestra: ahí no se pulsa nada.

### La verificación

Nadie confirma el pago a mano. Cuando el asesor suelta la captura:

1. El navegador reduce la imagen a 8×8 en gris y saca su **huella**. Resiste
   recortes, cambios de tamaño y recompresión.
2. Manda esa huella y el monto a la función `asociar_comprobante` en Postgres.
3. Postgres decide: busca un pago sin usar que calce en monto, comprueba que
   la captura no se haya usado antes y que ese Yape no haya pagado otra cosa.
4. Devuelve uno de cinco resultados: `verificado`, `duplicado`,
   `operacion_repetida`, `sin_calce` o `monto_distinto`, cada uno con su motivo
   escrito.

El criterio vive en el servidor **a propósito**. Dos índices `unique` lo
sostienen: uno sobre la huella y otro sobre el pago. Si el bloqueo estuviera en
JavaScript, bastaría abrir la consola del navegador para saltárselo.

> **Yape no tiene API para consultar pagos recibidos.** Ni personal ni Empresa.
> La única fuente que dice la verdad sobre un pago es la notificación que llega
> a tu celular. Por eso todo se apoya en el lector, no en la captura: una
> captura se edita en un minuto.

---

## Instalación

### 1. La base

En el **SQL Editor** de Supabase, corre `sql/02_inscripciones.sql`.
Crea `cursos`, `inscripciones` y `comprobantes`, la función
`asociar_comprobante` y la vista `v_yapes`. Es idempotente: se puede volver a
correr sin romper nada.

No toca la tabla `pagos` ni nada de lo que ya tienes.

### 2. La conexión

En `js/config.js` ya están la URL y la clave publicable del proyecto. Son
públicas por diseño: la seguridad real vive en las políticas RLS.

**Nunca pongas aquí la `service_role` key ni el token del lector.**

### 3. Los cursos

El SQL mete ocho de ejemplo. Cámbialos por los tuyos en la tabla `cursos`.

### 4. Publicar

Settings → Pages → Branch `main`, carpeta `/ (root)`.
El archivo `.nojekyll` evita que GitHub ignore nada.

---

## Al subir cambios

```sh
./version.sh
```

Pone la fecha y hora en cada enlace a `.css` y `.js`. Sin eso, el navegador
sigue usando los archivos viejos que tiene guardados y un cambio subido "no se
ve". **Nadie tiene que hacer Ctrl+Shift+R.**

---

## El lector del celular

En Automate, el bloque *Notification Posted* filtra por el paquete de Yape
(`com.bcp.innovacxion.yapeapp`) y escribe en la tabla `pagos`.

Conviene que llame a `registrar_pago_noti` en vez de insertar directo: así el
filtro de lo que no es un pago vive en el servidor y no depende de que el flujo
del celular esté bien configurado. Manda siempre el texto completo de la
notificación en `p_texto_crudo`: es lo que se muestra en el lector.

---

## Estructura

```
index.html              ingreso con DNI
app.html                la aplicación, dos pestañas
css/estilos.css
js/config.js            conexión y catálogos
js/auth.js              sesión y perfil
js/datos.js             todo lo que habla con Supabase
js/inscripcion.js       el asistente de 5 pasos
js/lector.js            la pestaña de Yapes
js/pdf.js               la boleta, en pantalla y en PDF
sql/02_inscripciones.sql
version.sh
```

---

## Lo que falta

- **OCR del comprobante.** Hoy el monto sale del total del curso o del campo de
  enlace. Falta leerlo de la imagen, en el servidor, para que el cruce use lo
  que de verdad dice la captura.
- **Tolerancia de hora.** El cruce es por monto. Añadir la ventana de minutos
  entre la hora de la captura y la de la notificación lo hace más estricto.
- **Pagos conjuntos de varios cursos.** Requiere las tablas `ordenes` y
  `orden_items`.
