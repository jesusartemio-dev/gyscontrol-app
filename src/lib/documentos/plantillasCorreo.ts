/**
 * Los correos que se le mandan al cliente una y otra vez.
 *
 * Están calcados de correos reales de CJM51 y CJM49, para que lo que salga se
 * parezca a lo que ya se manda y no haya que reescribirlo. El asunto siempre
 * lleva la misma estructura, que es la que Nexa espera:
 *
 *   P.I.7901.25.081 // OC: 4520202459 // SISTEMA DE EXTRACCION DE TANQUES CABEZAS // Valorización 2
 *
 * El resultado es un borrador: se abre en Gmail o en el correo corporativo y
 * ahí se termina de escribir. La app no manda nada — adjuntar los archivos y
 * darle enviar sigue siendo cosa de quien firma el correo.
 */

import {
  cuerpoIngresoHtml, cuerpoIngresoTexto, datosIngresoVacios, type DatosIngresoSala,
} from './correoIngresoSala'

export interface DatosCorreo {
  /** Proyecto.codigoPEP — el P.I. de Nexa. Vacío en los demás clientes. */
  pep: string | null
  /** Proyecto.ordenCompraCliente */
  oc: string | null
  proyectoNombre: string
  proyectoCodigo: string
  /** Nombre de pila de a quién va dirigido, para el saludo. */
  destinatario?: string
  /** Quién firma. */
  remitente?: string
  /** Los entregables marcados, ya con su código. */
  documentos: Array<{ codigo: string | null; titulo: string; tipo: string }>
  /** Texto libre que el usuario agrega antes de generar. */
  detalle?: string
  /** Solo para la plantilla de ingreso a sala eléctrica. */
  ingreso?: DatosIngresoSala
}

export interface PlantillaCorreo {
  id: string
  nombre: string
  descripcion: string
  /** Lo que va al final del asunto, después del nombre del proyecto. */
  sufijoAsunto: (d: DatosCorreo) => string
  cuerpo: (d: DatosCorreo) => string
  /**
   * El cuerpo con formato, cuando el texto plano no alcanza. Solo lo define
   * la plantilla de ingreso a sala, que lleva tablas; para las demás el HTML
   * se deriva del texto (ver `cuerpoHtmlParaPegar`).
   */
  cuerpoHtml?: (d: DatosCorreo) => string
  /** Qué pedirle al usuario antes de generar. */
  pideDetalle?: { etiqueta: string; placeholder: string }
  /** Si la plantilla gira en torno a documentos marcados. */
  usaDocumentos: boolean
  /** Si pide la tabla de personal en vez del cuerpo de siempre. */
  usaIngresoSala?: boolean
}

/** `P.I.7901.25.081 // OC: 4520202459 // CJM52 // NOMBRE // Asunto` */
export function asuntoDe(plantilla: PlantillaCorreo, d: DatosCorreo): string {
  const partes: string[] = []
  // El PEP va con puntos en el asunto aunque en el código vaya corrido: así
  // lo escribe Nexa y así lo buscan en su bandeja. Va primero para que el
  // asunto abra igual que todos los que ya se les mandó.
  if (d.pep) partes.push(pepConPuntos(d.pep))
  if (d.oc) partes.push(`OC: ${d.oc}`)
  // El código interno va pegado al nombre del proyecto, que es lo que
  // identifica: sirve para encontrar el correo en la bandeja propia sin
  // estorbarle al cliente, que busca por PEP y por OC.
  //
  // Algunos proyectos tienen el código interno cargado en `codigoPEP` a falta
  // del PEP real de Nexa; ahí repetirlo solo haría el asunto más largo.
  if (d.proyectoCodigo && d.proyectoCodigo !== d.pep) partes.push(d.proyectoCodigo)
  partes.push(d.proyectoNombre)
  const sufijo = plantilla.sufijoAsunto(d)
  if (sufijo) partes.push(sufijo)
  return partes.join(' // ')
}

/** `I790125081` → `P.I.7901.25.081`, que es como va en el asunto. */
export function pepConPuntos(pep: string): string {
  const m = pep.trim().toUpperCase().match(/^([A-Z])(\d{4})(\d{2})(\d{3})$/)
  if (!m) return pep
  return `P.${m[1]}.${m[2]}.${m[3]}.${m[4]}`
}

const saludo = (d: DatosCorreo) => (d.destinatario ? `Estimado ${d.destinatario},` : 'Estimados,')

const firma = (d: DatosCorreo) =>
  `Quedamos atentos a cualquier consulta.\n\nUn cordial saludo,${d.remitente ? `\n${d.remitente}` : ''}`

/**
 * La lista de documentos: el código primero y la descripción después, como se
 * escriben los correos reales. El código es lo que el cliente busca en su
 * bandeja, y además todos los de un envío miden casi lo mismo, así que
 * ponerlo a la izquierda deja los dos puntos alineados solos.
 *
 * `extra` son líneas que no son entregables —la orden de compra, por
 * ejemplo— y entran en el mismo cálculo de ancho para que no desalineen.
 */
function listaDocumentos(d: DatosCorreo, extra: Array<[string, string]> = []): string {
  const filas: Array<[string, string]> = [
    ...d.documentos.map(x => [x.codigo ?? '(sin código)', x.titulo] as [string, string]),
    ...extra,
  ]
  if (!filas.length) return '  (marca los documentos que van en el envío)'
  const ancho = Math.max(...filas.map(([clave]) => clave.length))
  return filas.map(([clave, texto]) => `  • ${clave.padEnd(ancho)}  :  ${texto}`).join('\n')
}

export const PLANTILLAS_CORREO: PlantillaCorreo[] = [
  {
    id: 'aprobacion',
    nombre: 'Envío para revisión y aprobación',
    descripcion: 'Planos, especificaciones y documentos que el cliente debe revisar',
    usaDocumentos: true,
    sufijoAsunto: d =>
      d.documentos.length === 1
        ? `${nombreTipo(d.documentos[0].tipo)} - ${d.documentos[0].titulo}`
        : `Envío de ${d.documentos.length} documentos para revisión`,
    cuerpo: d => `${saludo(d)}

Adjunto${d.documentos.length === 1 ? '' : 's'} ${d.documentos.length === 1 ? 'el siguiente documento' : 'los siguientes documentos'} para su revisión:

${listaDocumentos(d)}
${d.detalle ? `\n${d.detalle}\n` : ''}
Quedamos atentos a su revisión y/o aprobación según corresponda.

Un cordial saludo,${d.remitente ? `\n${d.remitente}` : ''}`,
  },

  {
    id: 'valorizacion',
    nombre: 'Envío de valorización',
    descripcion: 'Valorización con su acta de conformidad e informe',
    usaDocumentos: true,
    pideDetalle: {
      etiqueta: 'Número de valorización y comentario',
      placeholder: 'Ej. 2 — actualizada según indicaciones de Carlos Sihuayro',
    },
    sufijoAsunto: d => `Valorización ${primerNumero(d.detalle) ?? ''}`.trim(),
    cuerpo: d => `${saludo(d)}

De acuerdo al avance del servicio procedo con el envío de la valorización${
      primerNumero(d.detalle) ? ` ${primerNumero(d.detalle)}` : ''
    }. El sustento se encuentra respaldado en los documentos adjuntos:

${listaDocumentos(d, d.oc ? [[`OC ${d.oc}`, 'Orden de compra']] : [])}
${d.detalle && !/^\s*\d+\s*$/.test(d.detalle) ? `\n${d.detalle}\n` : ''}
Agradecido por su atención, quedo atento al proceso de validación para la emisión de HES correspondiente.

Un cordial saludo,${d.remitente ? `\n${d.remitente}` : ''}`,
  },

  {
    id: 'rfi',
    nombre: 'Solicitud de información (RFI)',
    descripcion: 'Pedir datos, respaldos o definiciones que hacen falta para avanzar',
    usaDocumentos: false,
    pideDetalle: {
      etiqueta: '¿Qué información se necesita y para qué?',
      placeholder:
        'Una línea por punto. Ej.\nBackup del PLC y del SCADA existente\nDirección IP y máscara de subred del módulo EtherNet/IP\nSetpoints de alarmas por presión alta y baja',
    },
    sufijoAsunto: () => 'RFI',
    cuerpo: d => `${saludo(d)}

Con el objetivo de dar continuidad a los trabajos del proyecto, solicitamos cordialmente la remisión de la siguiente información técnica (RFI):

${(d.detalle ?? '')
  .split('\n')
  .map(l => l.trim())
  .filter(Boolean)
  .map((l, i) => `  ${i + 1}. ${l}`)
  .join('\n') || '  (detalla la información que necesitas)'}

Agradecemos de antemano su apoyo con el suministro de estos datos para dar continuidad al cronograma técnico establecido. Quedamos a su disposición ante cualquier duda o coordinación previa.

Un cordial saludo,${d.remitente ? `\n${d.remitente}` : ''}`,
  },

  {
    id: 'entregables_inicio',
    nombre: 'Entregables de inicio de proyecto',
    descripcion: 'Plan de trabajo, IPERC, PETS, organigrama y matriz de comunicaciones',
    usaDocumentos: true,
    sufijoAsunto: () => 'Entregables de inicio',
    cuerpo: d => `${saludo(d)}

Conforme a lo establecido en el alcance del servicio, remitimos los entregables de inicio del proyecto:

${listaDocumentos(d)}
${d.detalle ? `\n${d.detalle}\n` : ''}
Quedamos atentos a sus comentarios para proceder con la ejecución según el cronograma aprobado.

Un cordial saludo,${d.remitente ? `\n${d.remitente}` : ''}`,
  },

  {
    id: 'ingreso_sala',
    nombre: 'Ingreso a sala eléctrica (MCC)',
    descripcion: 'Pedir la autorización de acceso del personal a una sala, con su DNI y cargo',
    usaDocumentos: false,
    usaIngresoSala: true,
    // La sala es lo que identifica el pedido: dos ingresos el mismo día a
    // salas distintas son dos trámites distintos para Nexa.
    sufijoAsunto: d => `Ingreso a ${d.ingreso?.sala.trim() || 'sala eléctrica'}`,
    cuerpo: d =>
      cuerpoIngresoTexto({
        datos: d.ingreso ?? datosIngresoVacios(),
        saludoA: d.destinatario,
        remitente: d.remitente,
      }),
    cuerpoHtml: d =>
      cuerpoIngresoHtml({ datos: d.ingreso ?? datosIngresoVacios(), saludoA: d.destinatario }),
  },

  {
    id: 'permiso',
    nombre: 'Solicitud de permisos o accesos',
    descripcion: 'Ingreso de personal, permisos de trabajo, accesos a planta',
    usaDocumentos: false,
    pideDetalle: {
      etiqueta: '¿Qué se solicita?',
      placeholder: 'Ej. Ingreso de 4 técnicos el 05/12 para trabajos en la Sala 320K, de 07:00 a 17:00',
    },
    sufijoAsunto: () => 'Solicitud de permisos',
    cuerpo: d => `${saludo(d)}

Para poder ejecutar los trabajos programados, solicitamos su apoyo con lo siguiente:

${d.detalle || '  (detalla lo que necesitas)'}

Quedamos atentos a su confirmación para coordinar con el área usuaria.

${firma(d)}`,
  },
]

export const plantillaPorId = (id: string) => PLANTILLAS_CORREO.find(p => p.id === id)

/** Nombre legible del tipo, para el asunto de un envío de un solo documento. */
function nombreTipo(sigla: string): string {
  const nombres: Record<string, string> = {
    DW: 'Plano', ET: 'Especificación técnica', MC: 'Memoria de cálculo',
    LD: 'Listado', FC: 'Filosofía de control', HD: 'Hoja de datos',
    CD: 'Criterio de diseño', PG: 'Plan', CR: 'Cronograma', IN: 'Informe',
  }
  return nombres[sigla] ?? 'Documento'
}

/** El primer número que aparezca en el texto, para "Valorización 2". */
function primerNumero(texto?: string): string | null {
  return texto?.match(/\d+/)?.[0] ?? null
}

/**
 * El mismo correo, abierto directo en la ventana de redacción de Gmail.
 *
 * `view=cm` es lo que abre el redactor. Iba también con `fs=1`, que es el
 * modo pantalla completa y abría una página pelada en vez del Gmail de
 * siempre con su bandeja alrededor; se quitó porque lo único que aportaba era
 * esa pantalla. Google no documenta estos parámetros, así que si alguna vez
 * deja de prellenar algo, es por acá por donde hay que mirar.
 *
 * `cuerpo` es opcional a propósito. Gmail inserta la firma del usuario solo
 * cuando abre un redactor con el cuerpo vacío: en cuanto la URL trae `body`,
 * usa ese texto y no pone nada más. Así que para conservar la firma —la de
 * verdad, con logo y colores— se abre sin cuerpo y el texto va por el
 * portapapeles.
 */
export function enlaceGmail(args: {
  para: string[]
  cc?: string[]
  asunto: string
  cuerpo?: string
}): string {
  const q = new URLSearchParams({
    view: 'cm',
    to: args.para.join(','),
    su: args.asunto,
  })
  if (args.cuerpo) q.set('body', args.cuerpo)
  if (args.cc?.length) q.set('cc', args.cc.join(','))
  return `https://mail.google.com/mail/?${q.toString()}`
}

const escaparHtml = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * El cuerpo como HTML, para pegarlo en Gmail con el código en negrita.
 *
 * En texto plano la lista se alinea rellenando con espacios, que en la fuente
 * proporcional de Gmail no alinean nada. Acá esas líneas se rehacen como
 * `• <strong>CÓDIGO</strong>: título`, que es como están escritos los correos
 * reales, y el relleno sobra.
 *
 * No lleva fuente ni tamaño: así lo pegado hereda el estilo del redactor y no
 * desentona con la firma que Gmail ya puso debajo.
 */
export function cuerpoHtmlParaPegar(cuerpo: string): string {
  const lineas = cuerpo.split('\n').map(linea => {
    const fila = linea.match(/^ {2}• (.+?) {2}: {2}(.+)$/)
    if (fila) return `• <strong>${escaparHtml(fila[1].trimEnd())}</strong>: ${escaparHtml(fila[2])}`
    return escaparHtml(linea)
  })
  return `<div>${lineas.join('<br>')}</div>`
}
