# Cobros en línea con Mercado Pago (PAY-01) — cláusulas BORRADOR PARA REVISIÓN LEGAL

> **No publicar ni activar la función en producción sin revisión de un abogado.** Este texto describe el
> funcionamiento real de PAY-01 para que la revisión sea acotada: revisar y ajustar estas cláusulas, no redactar
> desde cero. Los textos entre `[corchetes]` deben completarse. No constituye asesoría jurídica.

## A. Cláusulas para agregar a los Términos y condiciones

### X. Cobros en línea a tus clientes
1. **Función opcional.** La Plataforma permite que conectes tu propia cuenta de Mercado Pago para generar
   enlaces de pago de tus contratos. La conexión se hace desde Mercado Pago (autorización OAuth); EasiAcc no
   conoce ni guarda tu contraseña de Mercado Pago.
2. **EasiAcc no es parte de la venta.** La relación comercial es entre tu empresa y tu cliente. EasiAcc solo
   proporciona la herramienta para generar el enlace y registrar el pago en tu cuenta de la Plataforma.
3. **El dinero va directo a tu cuenta.** Los pagos se depositan en tu cuenta de Mercado Pago. EasiAcc no recibe,
   retiene ni administra esos fondos.
4. **Sin comisión de EasiAcc.** EasiAcc no cobra comisión por estos pagos [mientras no se informe lo contrario
   con la anticipación que fijen estos términos]. Mercado Pago aplica sus propias comisiones y condiciones
   según tu contrato con Mercado Pago.
5. **Tus obligaciones con tus clientes.** Tú eres responsable de: los precios y conceptos que cobras, la entrega
   del servicio, las cancelaciones y reembolsos, la atención de contracargos y aclaraciones, y la emisión de
   comprobantes fiscales a tus clientes. La Plataforma no emite CFDI a tus clientes.
6. **Registro automático.** Cuando Mercado Pago informa un pago aprobado, la Plataforma lo registra en el
   contrato. Si el monto no coincide o excede el saldo, el pago queda pendiente para que lo revises. Si Mercado
   Pago informa un reembolso o contracargo, el pago se marca como reembolsado. Debes revisar y conciliar estos
   registros con tu cuenta de Mercado Pago; el registro de Mercado Pago prevalece.
7. **Desconexión.** Puedes desconectar tu cuenta en cualquier momento desde la Plataforma o desde Mercado
   Pago. Los enlaces ya pagados conservan su registro.
8. **Disponibilidad.** La función depende de Mercado Pago. EasiAcc no responde por fallas, retenciones,
   bloqueos o decisiones de Mercado Pago sobre tu cuenta o tus operaciones. [Ajustar límite de responsabilidad.]
9. **Condiciones de Mercado Pago.** Al usar esta función aceptas también los términos de Mercado Pago aplicables
   a tu cuenta. [Validar compatibilidad con los términos de Mercado Pago para integradores.]

## B. Cambios al Aviso de privacidad

**1. Datos que recabamos** — agregar:
- De tu empresa, si conectas Mercado Pago: el identificador de tu cuenta de Mercado Pago y las credenciales de
  acceso que Mercado Pago entrega a EasiAcc al autorizar la conexión. Se guardan cifradas y solo se usan para
  generar enlaces de pago y consultar el estado de esos pagos.
- De los pagos de tus clientes: identificador de la operación en Mercado Pago, monto, moneda, estado y fecha.
  **EasiAcc no recibe ni guarda datos de tarjetas**; el pago se captura en el sitio de Mercado Pago.

**2. Finalidades** — agregar: generar enlaces de pago a solicitud de tu empresa y registrar su resultado en
el contrato correspondiente.

**4. Transferencias y proveedores** — precisar: Mercado Pago actúa también como procesador de los pagos de los
clientes de las empresas que conectan su cuenta. [Validar si es transferencia o remisión y su tratamiento.]

## C. Puntos que el abogado debe validar
1. Que EasiAcc **no** actúa como agregador, intermediario de pagos ni institución de fondos de pago, dado que
   no recibe ni administra los fondos y no cobra comisión.
2. Si cobrar una comisión en el futuro cambiaría esa calificación y qué obligaciones fiscales tendría
   (por ejemplo, régimen de plataformas digitales y CFDI de la comisión) — coordinar con el contador.
3. Responsabilidad ante contracargos, aclaraciones y fraudes de clientes finales.
4. Papel de EasiAcc (responsable o encargado) respecto de los datos de pago de los clientes de las empresas.
5. Conservación: plazo de guarda de los registros de pago y de las credenciales tras desconectar
   (la Plataforma borra las credenciales al desconectar).
