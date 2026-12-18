/* ============================================================
   07 · El candado es el Yape, no el curso
   ------------------------------------------------------------
   Habia un indice `inscripciones_una_por_curso` que prohibia que
   un mismo DNI tuviera dos matriculas en pie del mismo curso:

     UNIQUE (dni, curso_id) WHERE estado IN (pendiente, verificada, revision)

   No miraba la marca, asi que frenaba cosas legitimas: el mismo
   alumno llevando el mismo curso en EDUCA y en IPSE, o alguien
   que vuelve a matricularse. Y no servia para lo que de verdad
   importa, que es que nadie use un solo pago dos veces.

   Lo que cuida la plata se queda intacto, y ya es global (vale
   para EDUCA y para IPSE juntas, no por separado):

     comprobantes_huella_uniq  UNIQUE (huella)  WHERE resultado = 'verificado'
       -> una captura de Yape solo se puede verificar UNA vez en
          todo el sistema. Si la vuelven a subir en el otro
          instituto, sale 'duplicado' y dice que asesor la uso.

     comprobantes_pago_uniq    UNIQUE (pago_id) WHERE resultado = 'verificado'
       -> una notificacion de Yape solo respalda UNA matricula.

   Y ademas `asociar_comprobante` solo acepta un pago que haya
   entrado a la cuenta de la misma marca que emite la boleta: un
   Yape que cayo en la cuenta de EDUCA no puede verificar una
   inscripcion de IPSE.

   Resultado: para matricularse en los dos institutos hay que
   yapear dos veces, una a cada numero. Con un solo pago no se
   puede, por mas que cambien de curso o de instituto.
   ============================================================ */

drop index if exists public.inscripciones_una_por_curso;
