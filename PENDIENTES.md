# Pendientes

Actualizado el 2026-12-03. Lo de producción se prueba con el modo sandbox, no en local.

## Limpieza y optimización (unida en main local el 2026-12-03, falta subir)

Backend (10 ramas), web (7) y firmador (3), ~1.430 líneas menos. Probado todo junto: backend 1.262 tests con los modelos y con regenerar_base; web tsc sin errores; firmador npm test y 33 RIDE comparados byte a byte.

1. Subir y desplegar en este orden: core, después web y firmador (la web de países necesita los códigos de 3 dígitos del core; la de recibidos, su regla del RUC). Firmador: revisar que el contenedor arranque y salga un PDF (ya no instala fuentes del sistema).
2. Correr en producción cuando se quiera, fuera de BEGIN/COMMIT (el código no depende de ellos): `db/2026-12-02_indice_origen_recibido.sql` y `db/2026-12-02_quitar_indices_y_tablas.sql` (el DROP TABLE de referidos y transaction_logs va aparte al final y no se puede deshacer). Después, `db/revisar_corridos.sql` debe dar todo ✅.
3. Probar:
   - Recibidos: una factura a la cédula se rechaza («gasto personal»); una liquidación de compra se muestra como tal; compra física al 5 % y $3,30 al 15 % da $0,50 de IVA.
   - API: emitir con `tipo_iva` 8 o 12 responde 400 (Kipu emite con 15, 5, 0, NA o EX).
   - Retención al exterior: países del catálogo (American Samoa 016).
   - Detalle de una factura con exento: «Subtotal exento de IVA». /al-dia: el día exacto de vencimiento (no se corre al lunes).
   - /configuracion en producción: sin petición a `/dashboard`. Spinners iguales que antes.
   - RIDE: la retención en ticket mide ~22 cm (antes ~70); los demás, iguales.
4. Decidido NO borrar por ahora (revisar más adelante):
   - Endpoints que solo usan los tests: `PATCH /productos/{id}/stock` y `GET /app/clientes/verificar-cliente/{id}`.
   - Webhook a n8n (`notifier_service.py`): manda `"user_id": "None"` siempre; quitarlo o cambiarlo por `emisor_id`.
5. Opcionales chicos: el título «COMPROBANTE DE RETENCIÓN» en ticket de 80 mm se monta sobre el número (ya pasaba); dejar de mandar `emisor.ruc`, `razon_social` y `ambiente` a `/api/firmar` (el firmador no los lee); `TIPO_COLOR`/`TIPO_LABEL` de recibidos y el «hoy» de useSalud/configuración a una sola fuente; unificar los `toLocaleDateString` del admin.

## En main el 2026-12-02 (falta desplegar)

Primera tanda (ya en GitHub): retención sobre factura que no está en Kipu, facturas de Stripe pendientes, retención en el detalle de la factura, enlazar retenciones viejas, motivo de la IA al corregir, ATS (quién presenta, solo retenciones, semestral, sin movimiento), perfil del negocio para la IA, script para medir el effort, artículo de ayuda de la IA, revisión con IA del 104 y regenerar_base.sql.

Segunda tanda (unida en main local, falta subir; sin SQL): revisión con IA del ATS (código de retención y bien o servicio), IA a escala (la conexión a la base se suelta mientras se espera a la IA; abrir el reporte no recalcula), «Confirmar sugeridas» en Recibidos y recordatorios que siguen la periodicidad actual del IVA.

1. Antes de desplegar el core, correr en producción: `db/2026-11-30_facturas_stripe_pendientes.sql`, `db/2026-12-01_perfil_negocio.sql` y `db/2026-12-02_revisiones_ia.sql`. Después, `db/revisar_corridos.sql` debe dar todo ✅.
2. Subir main (core y web) y desplegar.
3. Después de desplegar: `db/2026-11-30_enlazar_retenciones_recibidas.sql` (cambia datos): primero el paso 1 para revisar, luego el paso 2.
4. Dokploy: `REVISION_IA=true` y `REVISION_IA_EMISORES=20`.
5. Probar en el navegador:
   - Configuración → Empresa → «¿A qué se dedica tu negocio?»: la hoja con la descripción de 500 y las 5 preguntas rápidas; responderlas para mi negocio.
   - /ayuda/clasificacion-de-compras-con-ia: tablas, recuadros y que salga en el buscador.
   - Detalle de una factura con una retención recibida: «te retuvieron $X» en Documentos relacionados.
   - Reportes: ATS semestral, ATS solo de retenciones y meses sin movimiento («Sin movimiento»).
   - Reporte de IVA del mes por declarar: «Revisar con IA»; pulsar «Volver a revisar» sin cambiar nada debe decir «Tus datos no cambiaron».
   - Reporte del ATS de un mes con retenciones: «Revisar con IA» (código sugerido del catálogo y bien o servicio).
   - Recibidos con compras «Sugerida por IA»: «Confirmar sugeridas», que el resumen cuadre y que queden «Revisada por ti» con las mismas marcas.
6. Medir la IA: `python -m app.scripts.medir_effort_ia 20` en el contenedor del backend y pasarle el resultado a Claude.

## Riesgos de infraestructura

- No correr Kipu en local hasta que el .env de desarrollo apunte a un bucket R2 de pruebas (hoy apunta a 'kipu'). Revisar dónde guarda R2 los documentos de sandbox. (La subida de firma ya no borra la anterior antes de tiempo: core 8a89af2.)
- Desplegado el 2026-11-26 sin ver el reinicio en core.kipu.ec/health: confirmar en el panel de despliegue que el backend corre `25f9c3d` (retenciones C y F) y que antes corrió `6cc8678` (suscripción + seguridad).

## Backlog de producto

- Escala (para cuando haya decenas de miles de empresas): el worker diario de declaraciones recorre empresa por empresa en un solo proceso (crear periodos y mandar avisos): hacerlo por lotes y en varios procesos, con los avisos por cola. Para millones: cola con ritmo para los límites de Anthropic, PgBouncer y réplicas de lectura.
- Configuración → Impuestos: la pantalla fuerza IVA «Mensual» a los obligados a llevar contabilidad, pero los reportes y recordatorios usan lo configurado. Ajustar según la respuesta del contador (ver consultas).
- API pública sin rutas para listar compras recibidas: un integrador puede retener sobre una factura que no está en Kipu (la compra se registra sola), pero el id de una compra ya registrada solo lo ve en el panel o en el 409 de esa retención. Evaluar GET de recibidos en la API pública.
- Encabezado de las 5 páginas de emisión: mostrar el ambiente efectivo, con un badge de otro color en pruebas.
- Nueva RET: limpiar las ramas de "créditos" y "plan gratis" del recuadro del resumen; desde que la retención exige Kipu Pro o Al Día ya no se pueden ver (commit aparte).
- kipu-core1 dashboard_service.py: health.suscripcion_activa usa sub_estado in ("ACTIVO","TRIAL") sin fechas, distinto de suscripcion_vigente (igual en ~15 sitios más). El trabajo de suscripciones manuales corre cada hora, así que el desfase es de una hora como mucho: se dejó a propósito. Unificarlo si alguien empieza a leerlo para decidir algo.
- Formulario 103: calcular casilleros desde las RET emitidas (usar `casillero_103` del catálogo). Depende de las consultas al contador sobre el periodo del 103 y el casillero del 501.
- Cupo mensual de la API: se lee y luego se suma (acceso.py); varias emisiones a la vez justo en el límite pueden pasarlo por unos pocos comprobantes. Menor.

## Retenciones (fase 2 en producción desde 2026-11-26)

- Revisar en los logs del backend las líneas `[RET-VALIDAR]` (validador, modo log). Si solo salen casos reales: `VALIDAR_RETENCIONES_ESTRICTO=true` en el .env (responde 422) y quitar la protección temporal de la API que rechaza retenciones al exterior (integraciones.py `_rechazar_ret_exterior`), agregando a RetencionCreate los campos del pago al exterior (tipo_regi, pais_efec_pago, aplic_conv_dob_trib, pag_ext_suj_ret_nor_leg, pago_reg_fis).
- D (opcional): reporte en admin de `retencion_overrides` agrupado por código y %, contando empresas distintas (catálogo desactualizado).
- Probar en producción con sandbox: RET con 303 y "Usar otro porcentaje" (8%) con motivo → fila en `retencion_overrides` (origen PANEL, es_sandbox true); 310 eligiendo 0; 326 obliga a elegir el %.
- Generar el ATS de un mes con retenciones emitidas y validarlo en el DIMM del SRI (valores de IVA retenido en su campo, pagoExterior, tpIdProv 03 con tipoProv/denoProv). XSD y ejemplo oficiales en Downloads/ATS.

## Revisión de los XML contra el SRI (en main desde 2026-11-28)

En main y en GitHub: core b14cbe0, signer e2c5ff4, web 4f5cb4c (ATS válido contra el XSD, ATS compras, subtotales del RIDE, límites del XML antes de reservar el secuencial, RET con dividendos, banano y forma de pago del sustento).

- Desplegar core, signer y web.
- Mirar el RIDE A4 con varias tarifas (8/13/14 %, no objeto y exento por separado) y los tickets de 80 y 58 mm con dirección matriz y "Obligado".
- Probar en sandbox (FAC, LIQ, NC y ND ya autorizadas el 2026-11-28; XML validados contra el XSD):
  - Una RET con sustento 10 (pide fecha de pago, IR de la sociedad y ejercicio fiscal).
  - Una RET con renta 338 o 340 (pide número de cajas y precio por caja).
  - Una RET sin elegir forma de pago (debe salir la del documento sustento).
  - Una compra física con el campo "Autorización".
  - Una RET sobre una factura que no está en Kipu ("No está en Kipu": subtotal, IVA y autorización). En sandbox la compra no se guarda; en producción debe aparecer en Compras. Y una RET sobre una compra física (antes salía la autorización "FISICO-…" y el SRI la devolvía).
  - Una factura con más de 15 campos adicionales o una descripción de más de 300 caracteres: debe responder un error claro y no gastar el número.
- Descargar el ATS de ese mes y cargarlo en el DIMM.
- Pieza 6, RIMPE negocio popular: con mi RUC no sirve (no es negocio popular y el SRI podría rechazar por eso). Le pedí a un contribuyente que sí es RIMPE negocio popular que se registre en Kipu, suba su firma y emita en sandbox una factura de $1 con la leyenda "CONTRIBUYENTE NEGOCIO POPULAR - RÉGIMEN RIMPE". Pasar a Claude el estado, el mensaje de error completo si lo hay y el XML. Autorizada = se descarta la pieza; error 35 sobre contribuyenteRimpe = arreglar la leyenda.

## Encender después de medir

- `VALIDAR_MONTOS_ESTRICTO`: buscar `[MONTOS] ⚠️` en los logs de producción; si no aparece ninguna (o son casos raros ya revisados), ponerlo en true.
- Clasificación de compras con IA (en producción desde 2026-11-27, modo aplicar, solo mi empresa): medir con docs/consultas/acierto_ia.sql hasta unas 50 revisadas y con `app.scripts.medir_effort_ia`. Para abrirla a todas (`CLASIFICACION_IA_EMISORES` vacío): la política de privacidad debe nombrar a Anthropic, y agregar en /planes la línea "Tus compras clasificadas con IA". `CLASIFICACION_REGLAS` cuando la app nueva esté en las tiendas.
- Revisión con IA del 104 (`REVISION_IA`): probarla con mi empresa y abrirla junto con la clasificación.

## Por probar (producción, en sandbox)

- /al-dia en la web y en la app: recuadro "Te devolvemos el 100%. Sin preguntas.", pregunta "¿Y si me arrepiento?", contratar lleva a Stripe (cancelar antes de pagar). Pestaña "Más" → grupo "Legal" con los 3 enlaces.
- Panel de admin: "Activar por transferencia" y "Forzar" con una empresa de prueba; en Auditoría, las acciones nuevas con la IP real (no la del servidor).
- Configuración: la actividad económica del SRI; detalle de una compra (activo fijo, "Están bien así"); una liquidación recibida no ofrece "Emitir retención".
- Lista del 2026-11-26 en el navegador: listas, copiar, facturar desde otra pantalla, estilos Tailwind en claro/oscuro, hover y focus.

## Cuentas, legal y configuración

- kipu.ec/terminos: confirmar que la sección 7 dice "sin preguntas" y, para Al Día, "Solo la primera vez". Si se republica con otra fecha, cambiar `DOCUMENTOS_REGISTRO["terminos"]` en kipu-core1 app/api/v1/public/registro.py.
- Portal de Stripe: que no permita pasar de Al Día a Pro. Si no lo permite, la app puede usar el portal para tarjeta y cancelación (hoy va por WhatsApp).
- Términos de Al Día (los que se leen antes de pagar, también en la app) nombran "Kipu Pro": si Apple lo objeta, versión 4 con "el sistema de facturación de Kipu".
- Abogado: términos generales, privacidad, tratamiento de datos y términos de Al Día v2/v3. Confirmar que Androga LLC es de Nuevo México y lo tributario de cobrar con la LLC y facturar con el RUC personal.
- `SMTP_DKIM_SELECTOR` en producción.
- Wappti: cuando la emisión de Kipu responda `"es_sandbox": true` (o `"estado": "SANDBOX"`), avisar "Tu empresa en Kipu está en pruebas: esta factura NO es válida ante el SRI".
- Opcional: pedir a los usuarios que ya existen que acepten los términos nuevos al entrar.

## App de las tiendas

- **Enlaces que abren la app en Android:** `public/.well-known/assetlinks.json` ya tiene las dos SHA-256 (firma de apps de Play `DD:72:…:35:C6` y subida `93:DD:…:78:0A`). Después del deploy, revisar en Play Console → Enlaces directos que app.kipu.ec salga verificado.
- **Firma de Android:** `android/key.properties` y `android/kipu-upload.jks` van en `android/` (no en `android/app/`), fuera de git. Huellas para la clave de API de Android (SHA-1: Play `7B:05:…:05:18`, subida `FB:A7:…:92:23`) y para Firebase → app Android (las dos SHA-256).
- iOS: compilar en la Mac (`npm run cap:ios`) y confirmar que el App ID com.androga.kipu tenga "Associated Domains" (applinks:app.kipu.ec). Probar en teléfono: autocompletado del login, onboarding con barra fija y un enlace de correo abriendo la app.
- Compilar con `npm run build:native` y probar en el teléfono contratar Kipu Al Día dentro de la app (Stripe en el navegador de la app y vuelta a /volver-a-la-app).
- Frontend mobile-first: coordinarlo con la otra sesión que trabaja en main.

## Consultas al contador

- ¿El 103 corresponde al periodoFiscal de la retención o al mes de emisión del comprobante de retención? (caso: compra a fin de mes, RET a inicio del mes siguiente)
- Pago a Meta/Google con tarjeta: ¿retiene el IVA el comprador (LIQ + RET 100%) o la emisora de la tarjeta?
- ¿En qué casillero del 103 va el 501 (pago al exterior)? Hoy está deducido, sin tabla oficial: 501A ↔ 421 por descripción idéntica, 501 ↔ 422/472.
- ATS: el XSD pide `denoProv` (la ficha técnica dice "denopr"); Kipu usa el del XSD. Confirmar con un ATS real en el DIMM.
- ATS, régimen fiscal preferente (tipoRegi 03): `denopagoRegFis` pide la denominación del régimen; Kipu no la guarda y pone el nombre del país. ¿Basta o hay que pedirla en la retención?
- Liquidaciones de compra recibidas: ya cuentan como venta en la 102 (casillero 501) y salen del ATS de compras (decisión del 2026-11-26). Confirmar el tratamiento de su retención de IVA en el 104 (hoy solo se avisa).
- ATS: ¿las ventas con comprobante electrónico van también en detalleVentas? La ficha es ambigua; hoy Kipu las incluye con tipoComprobante 18, agrupadas por cliente.
- RET con dividendos (sustento 10): ¿hace falta el campo adicional "valorpagadoIRsociedaddividendos" además del bloque dividendos del XML?
- ATS, quién presenta (NAC-DGERCGC12-00001 art. 1): ¿cómo sabe Kipu si una persona natural pasa 2 veces el límite de la contabilidad (literal j)? ¿Y quién pide devolución de IVA (literal d)? Hoy Kipu no lo detecta.
- ATS solo de retenciones (persona natural que retiene sin estar obligada): ¿van solo las compras con retención y las liquidaciones, o también otras «transacciones relacionadas»?
- ATS semestral: ¿qué día vence según el noveno dígito del RUC? Hoy Kipu usa la regla del mensual dos meses después del cierre del semestre.
- Retención de IVA: ¿es correcto leer 10 % y 30 % como bienes, 20 % y 70 % como servicios, y 100 % y 50 % según el caso? La revisión con IA del ATS lo usa para señalar retenciones de IVA que parecen tratadas al revés.
- ¿Un RIMPE emprendedor obligado a llevar contabilidad declara el IVA mensual o semestral? La pantalla de Configuración fuerza mensual para todo obligado; los cálculos no.
