/**
 * El correo con el que se pide el ingreso del personal a una sala eléctrica
 * (MCC) de Cajamarquilla.
 *
 * Está calcado del que manda Piero en CJM51 —asunto «… // Ingreso a
 * MCC-CDC-40-01»—, que lleva dos tablas: la de la actividad y la del personal
 * habilitado, con DNI y cargo. Nexa las necesita para autorizar el acceso, y
 * son lo que distingue este correo de los demás: el resto de plantillas son
 * texto corrido y esta no puede serlo.
 *
 * Por eso tiene dos salidas. La de HTML es la buena —se pega en Gmail con las
 * tablas armadas— y la de texto plano es el respaldo para cuando el
 * portapapeles no acepta formato: ahí las tablas se degradan a listas, que se
 * leen mal pero no pierden ningún dato.
 */

export interface PersonaIngreso {
  empresa: string
  dni: string
  /** Apellidos y nombres completos, como los pide Nexa. */
  nombre: string
  cargo: string
}

export interface DatosIngresoSala {
  /** La sala, que da nombre al asunto: `MCC-CDC-40-01`. */
  sala: string
  /** Cómo se la nombra en el saludo: «Salas MCC40». */
  grupoSalas: string
  seccion: string
  actividad: string
  contratista: string
  fechas: string
  horario: string
  horaSolicitada: string
  /** Quién supervisa por GYS. */
  supervisor: string
  /** Quién responde por Nexa. */
  responsableNexa: string
  personal: PersonaIngreso[]
  /** Los controles que se declaran cumplir. */
  controles: string[]
}

/**
 * Los controles del correo real. Son los de una sala eléctrica de Nexa y se
 * repiten en todos los pedidos, así que vienen puestos y se editan si el
 * trabajo pide otros.
 */
export const CONTROLES_SALA_ELECTRICA = [
  'Autorización de ingreso a sala eléctrica.',
  'Habilitación NR10.',
  'Uso de uniforme ignífugo con protección mayor a 9.9cal/cm2.',
  'Respetar las distancias de aproximación a zonas prohibidas y energizadas de acuerdo a la norma vigente.',
  'Acompañamiento de personal Nexa.',
]

export const datosIngresoVacios = (contratista = 'GYS CONTROL INDUSTRIAL SAC'): DatosIngresoSala => ({
  sala: '',
  grupoSalas: '',
  seccion: '',
  actividad: '',
  contratista,
  fechas: '',
  horario: '',
  horaSolicitada: '',
  supervisor: '',
  responsableNexa: '',
  personal: [],
  controles: [...CONTROLES_SALA_ELECTRICA],
})

const esc = (t: string) =>
  (t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Un hueco sin llenar se marca, no se disimula: el correo no debe salir así. */
const oVacio = (t: string, etiqueta: string) => (t.trim() ? esc(t) : `<i>(${etiqueta})</i>`)

const BORDE = 'border:1px solid #999;padding:6px 8px;vertical-align:top'
const CABECERA = `${BORDE};background:#bfbfbf;font-weight:bold`

const COLUMNAS_ACTIVIDAD: Array<[string, (d: DatosIngresoSala) => string]> = [
  ['Sección', d => oVacio(d.seccion, 'sección')],
  ['Actividad', d => oVacio(d.actividad, 'actividad')],
  ['Salas Eléctricas', d => oVacio(d.sala, 'sala')],
  ['Contratista', d => esc(d.contratista)],
  ['Fechas', d => oVacio(d.fechas, 'fechas')],
  ['Horario', d => esc(d.horario)],
  ['Supervisor', d => oVacio(d.supervisor, 'supervisor')],
  ['Responsable', d => (d.responsableNexa.trim() ? `Supervisor Nexa: ${esc(d.responsableNexa)}` : '<i>(responsable Nexa)</i>')],
]

/** El cuerpo en HTML, que es el que se pega en Gmail con las tablas puestas. */
export function cuerpoIngresoHtml(args: {
  datos: DatosIngresoSala
  saludoA?: string
}): string {
  const { datos: d } = args
  const saludo = args.saludoA?.trim() ? `Estimado ${esc(args.saludoA.trim())},` : 'Estimados,'
  const grupo = d.grupoSalas.trim() || d.sala.trim()

  const filaActividad = COLUMNAS_ACTIVIDAD.map(([, valor]) => `<td style="${BORDE}">${valor(d)}</td>`).join('')
  const cabeceraActividad = COLUMNAS_ACTIVIDAD.map(([titulo]) => `<th style="${CABECERA}">${titulo}</th>`).join('')

  const filasPersonal = d.personal.length
    ? d.personal
        .map(p => `<tr>
    <td style="${CABECERA}">${esc(p.empresa)}</td>
    <td style="${BORDE}">${oVacio(p.dni, 'sin DNI')}</td>
    <td style="${BORDE}">${esc(p.nombre)}</td>
    <td style="${BORDE}">${esc(p.cargo)}</td>
  </tr>`)
        .join('\n')
    : `<tr><td style="${BORDE}" colspan="4"><i>(marca al personal que entra)</i></td></tr>`

  return `<div>
<p>${saludo}</p>

<p>Favor de su apoyo con el soporte y la gestión correspondiente para la aprobación del ingreso
del personal listado a ${grupo ? `Salas ${esc(grupo)}` : '<i>(salas)</i>'}, a fin de realizar la
siguiente actividad:</p>

<table style="border-collapse:collapse">
  <tr>${cabeceraActividad}</tr>
  <tr>${filaActividad}</tr>
</table>

<ul><li><b>Hora solicitada:</b> ${oVacio(d.horaSolicitada, 'hora')}</li></ul>

<p>Se adjunta el listado de personal habilitado para el ingreso a Sala Eléctrica:</p>

<table style="border-collapse:collapse">
  <tr>
    <th style="${CABECERA}">EMPRESA</th>
    <th style="${CABECERA}">N° DNI</th>
    <th style="${CABECERA}">APELLIDOS Y NOMBRES</th>
    <th style="${CABECERA}">CARGO</th>
  </tr>
${filasPersonal}
</table>

<p>Los controles a seguir son:</p>

<p>${d.controles.map(c => `- ${esc(c)}`).join('<br>')}</p>

<p>Un cordial saludo,</p>
</div>`
}

/**
 * El mismo correo en texto plano, para el enlace de Gmail y el botón de
 * copiar. Las tablas no caben, así que la actividad se lista campo por campo
 * y el personal va en una línea por persona.
 */
export function cuerpoIngresoTexto(args: {
  datos: DatosIngresoSala
  saludoA?: string
  remitente?: string
}): string {
  const { datos: d } = args
  const saludo = args.saludoA?.trim() ? `Estimado ${args.saludoA.trim()},` : 'Estimados,'
  const grupo = d.grupoSalas.trim() || d.sala.trim() || '(salas)'
  const v = (t: string, etiqueta: string) => (t.trim() ? t.trim() : `(${etiqueta})`)

  const campos: Array<[string, string]> = [
    ['Sección', v(d.seccion, 'sección')],
    ['Actividad', v(d.actividad, 'actividad')],
    ['Salas eléctricas', v(d.sala, 'sala')],
    ['Contratista', d.contratista],
    ['Fechas', v(d.fechas, 'fechas')],
    ['Horario', d.horario],
    ['Supervisor', v(d.supervisor, 'supervisor')],
    ['Responsable', d.responsableNexa.trim() ? `Supervisor Nexa: ${d.responsableNexa.trim()}` : '(responsable Nexa)'],
  ]
  const ancho = Math.max(...campos.map(([k]) => k.length))

  const personal = d.personal.length
    ? d.personal.map(p => `  • ${(p.dni || 'sin DNI').padEnd(10)} ${p.nombre} — ${p.cargo} (${p.empresa})`).join('\n')
    : '  (marca al personal que entra)'

  return `${saludo}

Favor de su apoyo con el soporte y la gestión correspondiente para la aprobación del ingreso del personal listado a Salas ${grupo}, a fin de realizar la siguiente actividad:

${campos.map(([k, valor]) => `  ${k.padEnd(ancho)}  :  ${valor}`).join('\n')}

  Hora solicitada: ${v(d.horaSolicitada, 'hora')}

Personal habilitado para el ingreso a Sala Eléctrica:

${personal}

Los controles a seguir son:

${d.controles.map(c => `- ${c}`).join('\n')}

Un cordial saludo,${args.remitente ? `\n${args.remitente}` : ''}`
}
