# Pendientes

Actualizado el 2027-01-01. Lo de producción se prueba con el modo sandbox, no en local. Si algo de aquí ya está hecho, bórralo. Las secciones de más abajo, desde "Base de datos", son la lista del 2026-12-11: puede haber cosas ya hechas.

## Ahora

### IVA en dos declaraciones (antes del 10 de enero)

Resolución NAC-DGERCGC26-00000049: el IVA y las retenciones de IVA van en formularios separados, que se presentan y pagan juntos. Semestral 2021 y 2043 desde el segundo semestre de 2026; mensual 2011 y 2042 desde diciembre de 2026.

Kipu ya muestra las cuatro, comparadas con las pantallas del SRI el 2027-01-01. Falta abrir el reporte de IVA de diciembre (o del segundo semestre) de una empresa real y comparar los montos con el SRI.

### Guías de remisión (en producción, solo para mi empresa)

1. Probar en sandbox: guía parcial, guía de una factura a consumidor final y el PDF con y sin factura. La de RIMPE negocio popular, con un contribuyente que lo sea.
2. Al lanzar para todos: `GUIAS_EMISORES=todas` en Dokploy y quitar `oculto: true` del artículo de la guía en content/ayuda/articulos.ts.
3. Preguntar al cliente que usa su propio sistema si lee el XML de Kipu: ahora viene dentro de `<comprobante>`, en el sobre de autorización del SRI.

### Otras tareas

- Abogado: términos 6.0 de Kipu Al Día (plan semestral). Landing: agregar el plan semestral.
- Publicar la app nueva y la extensión 0.1.4 en las tiendas.
- WooCommerce: probar con una key `kp_test_` real y enviarlo a WordPress.org.
- Ver el PDF de una factura de 20 productos o más.
- Transporte comercial (placa y código auxiliar de la ficha técnica 2.35): en espera hasta que se registre un transportista.

## Base de datos en producción

1. Correr `db/revisar_corridos.sql`: todo debe dar ✅. Lo último que se agregó:
   - `db/2026-12-11_catastro_sri.sql` y `db/2026-12-11_catastro_establecimientos.sql` (catastro).
   - `db/2026-12-02_indice_origen_recibido.sql` y `db/2026-12-02_quitar_indices_y_tablas.sql` (limpieza): fuera de BEGIN/COMMIT. El DROP TABLE de referidos y transaction_logs va aparte al final y no se puede deshacer.

## Catastro del SRI (en producción desde el 2026-12-11)

Reemplaza al proveedor de nombres: es nuestra copia del catastro público, por provincia. Puede no estar al día, así que en Kipu todo lo que sale de él es una sugerencia que el usuario corrige; nunca se impone ni bloquea.

1. Subir el CSV de cada provincia en /admin/catastro. Manabí: volver a subirlo si no se subió después de la columna de establecimientos (sin ella el alta nace siempre con el 001 y Estructura no sugiere nada).
2. Cada mes: el SRI publica el catastro nuevo. /admin/catastro avisa cuando una provincia pasa de 45 días (desde la fecha de sus datos, no la de importación).
3. Dokploy: borrar `CONSULTA_API_URL`, `CEDULA_APIKEY` y `RUC_APIKEY` (ya no se usan; dejarlas no rompe nada).
4. Probar en el navegador:
   - /nueva-empresa con un RUC RIMPE: no viene nada marcado; elegir **General** y que el resumen diga "Régimen: General".
   - /nueva-empresa con un RUC de sociedad (p. ej. una S.A.S.): no ofrece "RIMPE negocio popular". Con un RUC del régimen general, "General" viene marcado.
   - /nueva-empresa con un RUC que tenga el 001 cerrado: nace con el 002 y su punto 001; "Configura tu cuenta" marca solos el establecimiento y el punto.
   - Estructura de una empresa con varios establecimientos abiertos: recuadro "Según nuestro registro del SRI" → Agregar (código fijo, nombre comercial, ayuda con parroquia y cantón; nace con su punto 001). Uno activo que el SRI tiene cerrado muestra el aviso ámbar, sin desactivarse.
   - Configuración → Leyendas de una sociedad: "RIMPE Negocio Popular" no se guarda y el aviso dice por qué.
   - Clientes y Personas: el nombre se busca solo al completar la cédula o el RUC.
5. Emitir en sandbox una factura a un cliente "MUÑOZ" con dirección "Av. Simón Bolívar": que el SRI la autorice con la Ñ y las tildes.
6. Ideas que quedaron fuera:
   - /admin/catastro: mostrar las provincias que faltan por cargar (hace falta saber los nombres exactos que trae cada CSV).
   - Avisar del catastro viejo fuera de esa página (inicio del panel admin o correo).
   - Límites de la búsqueda de nombres: si se quiere diferenciar a Pro, bajar `CONSULTA_TERCEROS_DIA_GRATIS` en Dokploy (sin código).

## Por probar en el navegador

- Recibidos: una factura a la cédula se rechaza («gasto personal»); una liquidación de compra se muestra como tal; compra física al 5 % y $3,30 al 15 % da $0,50 de IVA.
- API: emitir con `tipo_iva` 8 o 12 responde 400 (Kipu emite con 15, 5, 0, NA o EX).
- Retención al exterior: países del catálogo (American Samoa 016).
- Detalle de una factura con exento: «Subtotal exento de IVA». /al-dia: el día exacto de vencimiento (no se corre al lunes).
- /configuracion en producción: sin petición a `/dashboard`. Spinners iguales que antes.
- RIDE: la retención en ticket mide ~22 cm (antes ~70); los demás, iguales. El firmador arranca y saca PDF (ya no instala fuentes del sistema).
- Configuración → Empresa → «¿A qué se dedica tu negocio?»: la hoja con la descripción de 500 y las 5 preguntas rápidas; responderlas para mi negocio.
- /ayuda/clasificacion-de-compras-con-ia: tablas, recuadros y que salga en el buscador.
- Detalle de una factura con una retención recibida: «te retuvieron $X» en Documentos relacionados.
- Reportes: ATS semestral, ATS solo de retenciones y meses sin movimiento («Sin movimiento»).
- Reporte de IVA del mes por declarar: «Revisar con IA»; pulsar «Volver a revisar» sin cambiar nada debe decir «Tus datos no cambiaron».
- Reporte del ATS de un mes con retenciones: «Revisar con IA» (código sugerido del catálogo y bien o servicio).
- Recibidos con compras «Sugerida por IA»: «Confirmar sugeridas», que el resumen cuadre y que queden «Revisada por ti» con las mismas marcas.
- /al-dia en la web y en la app: recuadro "Te devolvemos el 100%. Sin preguntas.", pregunta "¿Y si me arrepiento?", contratar lleva a Stripe (cancelar antes de pagar). Con una sociedad: avisa que Al Día es solo para personas naturales. Pestaña "Más" → grupo "Legal" con los 3 enlaces.
- Panel de admin: "Activar por transferencia" y "Forzar" con una empresa de prueba; en Auditoría, las acciones nuevas con la IP real (no la del servidor).
- Configuración: la actividad económica del SRI; detalle de una compra (activo fijo, "Están bien así"); una liquidación recibida no ofrece "Emitir retención".
- Lista del 2026-11-26: listas, copiar, facturar desde otra pantalla, estilos Tailwind en claro/oscuro, hover y focus.

## Encender después de medir

- `VALIDAR_MONTOS_ESTRICTO`: buscar `[MONTOS] ⚠️` en los logs de producción; si no aparece ninguna (o son casos raros ya revisados), ponerlo en true.
- Clasificación de compras con IA (en producción desde 2026-11-27, modo aplicar, solo mi empresa): medir con docs/consultas/acierto_ia.sql hasta unas 50 revisadas y con `python -m app.scripts.medir_effort_ia 20` en el contenedor del backend (pasarle el resultado a Claude). Para abrirla a todas (`CLASIFICACION_IA_EMISORES` vacío): la política de privacidad debe nombrar a Anthropic, y agregar en /planes la línea "Tus compras clasificadas con IA". `CLASIFICACION_REGLAS` cuando la app nueva esté en las tiendas.
- Revisión con IA del 104 y del ATS (`REVISION_IA`, hoy solo la empresa 20): probarla con mi empresa y abrirla junto con la clasificación.

## Retenciones (fase 2 en producción desde 2026-11-26)

- Revisar en los logs del backend las líneas `[RET-VALIDAR]` (validador, modo log). Si solo salen casos reales: `VALIDAR_RETENCIONES_ESTRICTO=true` en el .env (responde 422) y quitar la protección temporal de la API que rechaza retenciones al exterior (integraciones.py `_rechazar_ret_exterior`), agregando a RetencionCreate los campos del pago al exterior (tipo_regi, pais_efec_pago, aplic_conv_dob_trib, pag_ext_suj_ret_nor_leg, pago_reg_fis).
- D (opcional): reporte en admin de `retencion_overrides` agrupado por código y %, contando empresas distintas (catálogo desactualizado).
- Probar en producción con sandbox: RET con 303 y "Usar otro porcentaje" (8%) con motivo → fila en `retencion_overrides` (origen PANEL, es_sandbox true); 310 eligiendo 0; 326 obliga a elegir el %.
- Generar el ATS de un mes con retenciones emitidas y validarlo en el DIMM del SRI (valores de IVA retenido en su campo, pagoExterior, tpIdProv 03 con tipoProv/denoProv). XSD y ejemplo oficiales en Downloads/ATS.

## Revisión de los XML contra el SRI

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

## Riesgos de infraestructura

- No correr Kipu en local hasta que el .env de desarrollo apunte a un bucket R2 de pruebas (hoy apunta a 'kipu'). Revisar dónde guarda R2 los documentos de sandbox. (La subida de firma ya no borra la anterior antes de tiempo: core 8a89af2.)

## Backlog de producto

- Escala (para cuando haya decenas de miles de empresas): el worker diario de declaraciones recorre empresa por empresa en un solo proceso (crear periodos y mandar avisos): hacerlo por lotes y en varios procesos, con los avisos por cola. Para millones: cola con ritmo para los límites de Anthropic, PgBouncer y réplicas de lectura.
- Configuración → Impuestos: la pantalla fuerza IVA «Mensual» a los obligados a llevar contabilidad, pero los reportes y recordatorios usan lo configurado. Ajustar según la respuesta del contador (ver consultas). El régimen RIMPE elegido al crear la empresa tampoco cambia el periodo del IVA.
- API pública sin rutas para listar compras recibidas: un integrador puede retener sobre una factura que no está en Kipu (la compra se registra sola), pero el id de una compra ya registrada solo lo ve en el panel o en el 409 de esa retención. Evaluar GET de recibidos en la API pública.
- kipu-core1 dashboard_service.py: health.suscripcion_activa usa sub_estado in ("ACTIVO","TRIAL") sin fechas, distinto de suscripcion_vigente (igual en ~15 sitios más). El trabajo de suscripciones manuales corre cada hora, así que el desfase es de una hora como mucho: se dejó a propósito. Unificarlo si alguien empieza a leerlo para decidir algo.
- Formulario 103: calcular casilleros desde las RET emitidas (usar `casillero_103` del catálogo). Depende de las consultas al contador sobre el periodo del 103 y el casillero del 501.
- Decidido NO borrar por ahora (revisar más adelante): los endpoints que solo usan los tests (`PATCH /productos/{id}/stock` y `GET /app/clientes/verificar-cliente/{id}`) y el webhook a n8n (`notifier_service.py`), que manda `"user_id": "None"` siempre: quitarlo o cambiarlo por `emisor_id`.
- Opcionales chicos: el título «COMPROBANTE DE RETENCIÓN» en ticket de 80 mm se monta sobre el número (ya pasaba); dejar de mandar `emisor.ruc`, `razon_social` y `ambiente` a `/api/firmar` (el firmador no los lee); `TIPO_COLOR`/`TIPO_LABEL` de recibidos y el «hoy» de useSalud/configuración a una sola fuente; unificar los `toLocaleDateString` del admin.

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

- Casillero 624 (IVA pagado y no compensado que se carga al gasto de renta): ¿va ahí el IVA de las compras sin derecho a crédito, o solo el crédito que uno decide pasar al gasto? De eso depende la segunda pregunta previa; hoy Kipu pone «Sí» si hay compras sin derecho a crédito.
- Quien no retuvo IVA, ¿presenta la 2043 (o la 2042) en cero?
- Si el SRI está caído, ¿se puede trasladar mercadería con la guía firmada y todavía sin autorizar?
- ¿Cómo y hasta cuándo se anula una guía de remisión?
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
