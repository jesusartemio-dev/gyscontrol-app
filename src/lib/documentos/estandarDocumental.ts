/**
 * El estándar de codificación documental de GYS y de sus clientes.
 *
 * Sale de `docs/Codificaciones_GYS_Nexa_Qroma.xlsx`, que recopila el estándar
 * de Nexa (ET-7932DDEPP-1NEX-1000GRL0001-R8), el de Qroma y la numeración
 * nueva de GYS.
 *
 * La composición para Nexa ya vivía en `matrizComunicacion/codigoDocumentoAsistente`
 * y se reexporta desde acá para que haya un solo lugar donde mirar el estándar
 * completo, sin romper lo que ya la importa.
 *
 * Dos cosas que el Excel deja abiertas y por eso acá no se deciden:
 *
 *  - El formato GYS nuevo está pendiente de aprobación de la Gerencia de
 *    Ingeniería (hoja Correcciones, punto 12). Si cambia, hay que remigrar los
 *    códigos ya emitidos.
 *  - Nexa define 96 tipos y el Excel solo trae los más usados. El catálogo de
 *    abajo arranca con esos más los que ya están en uso, y está pensado para
 *    completarse, no para ser la lista definitiva.
 */

export {
  CONTRATISTA_SIGLAS,
  componerCodigoNexa,
  componerCodigoQroma,
  detectarEstandarCliente,
  digitoEtapa,
  validarFormatoPepNexa,
  type ComposerInputNexa,
  type ComposerInputQroma,
  type EstandarCliente,
} from '@/lib/matrizComunicacion/codigoDocumentoAsistente'

/**
 * Las áreas/secciones de Cajamarquilla con las que GYS ya trabajó.
 *
 * No es el catálogo de Nexa —el Excel de codificaciones no lo trae, solo dice
 * «áreas usadas por GYS en Cajamarquilla: 0240, 0250, 0370, 0375»—, así que
 * la lista está abierta y el campo admite cualquier valor. A esas cuatro se
 * suman 0040 y 0050, que no están en el Excel pero sí en códigos ya emitidos
 * (`MX-586654-1GYS-0040COR0001-R0` en CJM49 y `MX-L758856552-3GYS-0050COR0001-R0`
 * en CJM47): dejarlas fuera escondía las que esos dos proyectos usan.
 *
 * Los dos últimos dígitos parecen ser la sección de planta —0375 es el
 * «OVERHAUL DE TORRE DE ENFRIAMIENTO SECC. 75» de CJM50—, pero el nombre de
 * cada una lo tiene que confirmar Nexa; por eso `nombre` va vacío en vez de
 * inventado, y la UI muestra solo el número hasta que haya uno.
 */
export const AREAS_NEXA: Array<{ codigo: string; nombre?: string }> = [
  { codigo: '0040' },
  { codigo: '0050' },
  { codigo: '0240' },
  { codigo: '0250' },
  { codigo: '0370' },
  { codigo: '0375' },
]

/** El área siempre va a 4 dígitos en el código: `50` guardado a mano es `0050`. */
export function normalizarAreaNexa(area: string): string {
  const limpio = (area ?? '').trim()
  if (!limpio || !/^\d{1,4}$/.test(limpio)) return limpio
  return limpio.padStart(4, '0')
}

// ─── Disciplinas ──────────────────────────────────────────────────────────

/**
 * Las siglas de 3 letras de Nexa, que GYS adoptó como propias.
 *
 * SEG no está en la hoja Disciplinas del Excel, pero Nexa la usa y los
 * entregables de seguridad de GYS ya salen con ella —el IPERC de CJM51 es
 * `MT-I790125081-3GYS-0240SEG####`—. Se adopta igual que las demás, decisión
 * del usuario (nov-2026).
 */
export const DISCIPLINAS = [
  { sigla: 'COR', nombre: 'Coordinación / gestión de proyecto' },
  { sigla: 'GRL', nombre: 'General' },
  { sigla: 'SEG', nombre: 'Seguridad (SSOMA)' },
  { sigla: 'CIV', nombre: 'Civil' },
  { sigla: 'ARQ', nombre: 'Arquitectura' },
  { sigla: 'MET', nombre: 'Estructuras metálicas' },
  { sigla: 'MEC', nombre: 'Mecánica' },
  { sigla: 'TUB', nombre: 'Tuberías' },
  { sigla: 'ELE', nombre: 'Electricidad' },
  { sigla: 'INS', nombre: 'Instrumentación' },
  { sigla: 'AUT', nombre: 'Automatización' },
  { sigla: 'PCD', nombre: 'Procesos' },
] as const

export type SiglaDisciplina = (typeof DISCIPLINAS)[number]['sigla']

export const esDisciplinaValida = (s: string): s is SiglaDisciplina =>
  DISCIPLINAS.some(d => d.sigla === s)

// ─── Grupos del listado de entregables ────────────────────────────────────

/**
 * Cómo se agrupa el listado que se le entrega al cliente. Es el mismo orden
 * del "LISTADO DE ENTREGABLES DEL PROYECTO" de Nexa: gestión, seguridad e
 * ingeniería, con los planos aparte porque son los más numerosos.
 */
export const GRUPOS = ['gestion', 'seguridad', 'ingenieria', 'planos'] as const
export type GrupoEntregable = (typeof GRUPOS)[number]

export const ETIQUETA_GRUPO: Record<GrupoEntregable, string> = {
  gestion: 'Gestión',
  seguridad: 'Seguridad',
  ingenieria: 'Ingeniería',
  planos: 'Planos',
}

/**
 * El grupo se deduce del tipo y la disciplina, no se guarda aparte: un plano
 * es cualquier cosa de tipo DW, lo de seguridad es lo de disciplina SEG, y la
 * gestión es lo de COR o GRL. Así una línea no puede quedar en un grupo que
 * contradiga su propio código.
 */
export function grupoDe(tipo: string, disciplina: string): GrupoEntregable {
  if (tipo === 'DW') return 'planos'
  if (disciplina === 'SEG') return 'seguridad'
  if (disciplina === 'COR' || disciplina === 'GRL') return 'gestion'
  return 'ingenieria'
}

// ─── Catálogo de tipos ────────────────────────────────────────────────────

export interface TipoDocumento {
  sigla: string
  nombre: string
  /** La que se propone al crear; el usuario la puede cambiar. */
  disciplinaSugerida: SiglaDisciplina
  /** `nexa` para los tipos que solo se han visto en documentos de Nexa. */
  origen: 'ambos' | 'nexa' | 'gys'
  nota?: string
}

/**
 * Siembra del catálogo: los tipos de la tabla del Excel más los que ya están
 * en uso en documentos reales de Nexa (OR, MT, VL, AC, PG, RG, DS, LD), que
 * el Excel no lista porque solo trae "los más usados" de los 96.
 *
 * No intenta resolver los choques de significado entre Nexa y GYS que el
 * propio Excel deja pendientes (hoja Correcciones, punto 11): LC es lista de
 * cables en Nexa y listado de circuitos en GYS. Cada tipo se guarda con su
 * nombre y el usuario elige; el día que se confirme, se corrige acá.
 */
export const TIPOS_DOCUMENTO: TipoDocumento[] = [
  // Gestión / coordinación
  { sigla: 'OR', nombre: 'Organigrama', disciplinaSugerida: 'COR', origen: 'ambos' },
  { sigla: 'MX', nombre: 'Matriz de comunicaciones / responsabilidades', disciplinaSugerida: 'COR', origen: 'gys' },
  { sigla: 'MT', nombre: 'Matriz', disciplinaSugerida: 'COR', origen: 'nexa', nota: 'En Nexa agrupa matrices de gestión y de seguridad' },
  { sigla: 'CR', nombre: 'Cronograma', disciplinaSugerida: 'COR', origen: 'ambos' },
  { sigla: 'PG', nombre: 'Plan / planificación', disciplinaSugerida: 'COR', origen: 'nexa', nota: 'Choque: en GYS PG era presupuesto general' },
  { sigla: 'AR', nombre: 'Acta de reunión', disciplinaSugerida: 'COR', origen: 'gys' },
  { sigla: 'AC', nombre: 'Acta de conformidad', disciplinaSugerida: 'COR', origen: 'nexa', nota: 'No está entre los 96 tipos confirmados de Nexa' },
  { sigla: 'TR', nombre: 'Transmittal', disciplinaSugerida: 'COR', origen: 'ambos' },
  { sigla: 'SI', nombre: 'Solicitud de información (RFI)', disciplinaSugerida: 'COR', origen: 'gys' },
  { sigla: 'RG', nombre: 'Registro', disciplinaSugerida: 'COR', origen: 'nexa', nota: 'RFIs, RNCs y órdenes de cambio' },
  { sigla: 'IN', nombre: 'Informe', disciplinaSugerida: 'COR', origen: 'ambos' },
  { sigla: 'VL', nombre: 'Valorización', disciplinaSugerida: 'COR', origen: 'nexa' },
  { sigla: 'DS', nombre: 'Dossier', disciplinaSugerida: 'COR', origen: 'nexa', nota: 'Choque: en GYS DS era hoja de datos, que pasa a HD' },
  { sigla: 'SW', nombre: 'Alcance de trabajo', disciplinaSugerida: 'COR', origen: 'gys' },
  { sigla: 'CK', nombre: 'Lista de verificación', disciplinaSugerida: 'GRL', origen: 'gys' },

  // Seguridad
  { sigla: 'PD', nombre: 'Procedimiento (PETS)', disciplinaSugerida: 'SEG', origen: 'ambos', nota: 'PR es Plan de riesgo en Nexa; para procedimientos va PD' },

  // Ingeniería
  { sigla: 'ET', nombre: 'Especificación técnica', disciplinaSugerida: 'ELE', origen: 'ambos' },
  { sigla: 'FC', nombre: 'Filosofía de control', disciplinaSugerida: 'AUT', origen: 'gys' },
  { sigla: 'CD', nombre: 'Criterio de diseño', disciplinaSugerida: 'GRL', origen: 'gys', nota: 'En Nexa DC es diagrama de conexiones' },
  { sigla: 'HD', nombre: 'Hoja de datos', disciplinaSugerida: 'INS', origen: 'gys' },
  { sigla: 'MC', nombre: 'Memoria de cálculo', disciplinaSugerida: 'ELE', origen: 'nexa' },
  { sigla: 'LD', nombre: 'Listado', disciplinaSugerida: 'ELE', origen: 'nexa', nota: 'En Nexa agrupa todos los listados' },
  { sigla: 'LE', nombre: 'Listado de equipos', disciplinaSugerida: 'MEC', origen: 'gys' },
  { sigla: 'LI', nombre: 'Listado de instrumentos', disciplinaSugerida: 'INS', origen: 'gys' },
  { sigla: 'LC', nombre: 'Listado de circuitos', disciplinaSugerida: 'ELE', origen: 'gys', nota: 'En Nexa LC es lista de cables — sin confirmar' },
  { sigla: 'LS', nombre: 'Listado de entradas y salidas', disciplinaSugerida: 'AUT', origen: 'gys' },
  { sigla: 'LM', nombre: 'Listado de materiales', disciplinaSugerida: 'GRL', origen: 'gys' },
  { sigla: 'QL', nombre: 'Metrado', disciplinaSugerida: 'GRL', origen: 'gys' },

  // Planos
  { sigla: 'DW', nombre: 'Plano', disciplinaSugerida: 'ELE', origen: 'ambos' },
]

export const tipoPorSigla = (sigla: string): TipoDocumento | undefined =>
  TIPOS_DOCUMENTO.find(t => t.sigla === sigla)

// ─── Entregables que se repiten proyecto a proyecto ───────────────────────

export interface EntregableSugerido {
  titulo: string
  tipo: string
  disciplina: SiglaDisciplina
  /** La sección de la app que lo produce, para poder saltar a ella. */
  origenSeccion?: string
  formato?: string
}

/**
 * Los documentos que aparecen en casi todos los listados, tomados del
 * "LISTADO DE ENTREGABLES DEL PROYECTO" de Nexa para CJM51.
 *
 * Es el menú de la pantalla: se marcan los que aplican al proyecto y se
 * agregan de una vez, en vez de teclear tipo, disciplina y título uno por
 * uno. No pretende ser exhaustivo — lo que no esté acá se agrega a mano.
 *
 * `origenSeccion` apunta a dónde se prepara el documento dentro de la app.
 * Once de estos ya se generan acá; el resto se hace fuera y el listado solo
 * los controla.
 */
export const ENTREGABLES_SUGERIDOS: EntregableSugerido[] = [
  // Gestión
  { titulo: 'Organigrama del proyecto', tipo: 'OR', disciplina: 'COR', origenSeccion: 'organigrama' },
  { titulo: 'Matriz de comunicaciones', tipo: 'MX', disciplina: 'COR', origenSeccion: 'matriz-comunicacion' },
  { titulo: 'Cronograma del proyecto', tipo: 'CR', disciplina: 'COR', origenSeccion: 'cronograma' },
  { titulo: 'Plan de trabajo', tipo: 'PG', disciplina: 'COR', origenSeccion: 'plan-trabajo' },
  { titulo: 'Planificación de hitos y valorizaciones', tipo: 'PG', disciplina: 'COR', origenSeccion: 'cronograma' },
  { titulo: 'Reportes semanales de avance', tipo: 'IN', disciplina: 'COR' },
  { titulo: 'Valorización y conformidad', tipo: 'VL', disciplina: 'COR' },
  { titulo: 'Acta de conformidad', tipo: 'AC', disciplina: 'COR' },
  { titulo: 'Informe de valorización', tipo: 'IN', disciplina: 'COR' },
  { titulo: 'Registro de RFIs, RNCs y órdenes de cambio', tipo: 'RG', disciplina: 'COR' },
  { titulo: 'Dossier de calidad', tipo: 'DS', disciplina: 'COR', formato: 'Físico y digital' },
  { titulo: 'Informe final del proyecto', tipo: 'IN', disciplina: 'COR', formato: 'Físico y digital' },

  // Seguridad
  { titulo: 'IPERC', tipo: 'MT', disciplina: 'SEG', origenSeccion: 'iperc' },
  { titulo: 'PETS', tipo: 'PD', disciplina: 'SEG', origenSeccion: 'pets' },
  { titulo: 'MEPP (matriz de equipos de protección personal)', tipo: 'MT', disciplina: 'SEG', origenSeccion: 'mpp' },
  { titulo: 'Reportes semanales de seguridad', tipo: 'IN', disciplina: 'SEG' },

  // Ingeniería
  { titulo: 'Listado de equipos eléctricos', tipo: 'LD', disciplina: 'ELE' },
  { titulo: 'Listado de circuitos', tipo: 'LD', disciplina: 'ELE' },
  { titulo: 'Listado de cables', tipo: 'LD', disciplina: 'ELE' },
  { titulo: 'Listado de tuberías conduit', tipo: 'LD', disciplina: 'ELE' },
  { titulo: 'Memoria de cálculo', tipo: 'MC', disciplina: 'ELE' },
  { titulo: 'Especificación técnica', tipo: 'ET', disciplina: 'ELE' },
  { titulo: 'Filosofía de control', tipo: 'FC', disciplina: 'AUT' },
  { titulo: 'Listado de entradas y salidas', tipo: 'LS', disciplina: 'AUT' },
  { titulo: 'Listado de instrumentos', tipo: 'LI', disciplina: 'INS' },
  { titulo: 'Hoja de datos', tipo: 'HD', disciplina: 'INS' },

  // Planos
  { titulo: 'Plano eléctrico', tipo: 'DW', disciplina: 'ELE' },
  { titulo: 'Plano de instrumentación', tipo: 'DW', disciplina: 'INS' },
  { titulo: 'Plano mecánico', tipo: 'DW', disciplina: 'MEC' },
  { titulo: 'Plano civil', tipo: 'DW', disciplina: 'CIV' },
]

// ─── Revisión ─────────────────────────────────────────────────────────────

/**
 * La secuencia de Nexa, que GYS adopta: `A` mientras es interna, `B` en la
 * primera emisión al cliente, y de ahí C, D… hasta que el documento se da por
 * bueno y pasa a numérica 0, 1, 2.
 *
 * Varias primeras emisiones salieron como RA en vez de RB (hoja Correcciones,
 * punto 6), así que conviene proponer la siguiente en vez de teclearla.
 */
export type EstadoRevision = 'sin_emitir' | 'interna' | 'emitida' | 'aprobada'

export const ETIQUETA_REVISION: Record<EstadoRevision, string> = {
  sin_emitir: 'Sin revisión',
  interna: 'Interna — todavía no sale de GYS',
  emitida: 'Emitida al cliente',
  aprobada: 'Aprobada — revisión numérica',
}

/**
 * Qué significa una revisión. No se guarda en la base porque se deduce de la
 * letra: tener el significado en un campo aparte permitiría que dijera
 * "interna" mientras la revisión dice B, y entonces no se sabría cuál de los
 * dos miente.
 *
 * La secuencia la fija Nexa y GYS la adopta: A mientras se trabaja adentro,
 * B en la primera emisión al cliente, C, D… en cada reemisión, y numérica
 * cuando el documento ya está aprobado.
 */
export function estadoDeRevision(revision: string | null | undefined): EstadoRevision {
  const r = (revision ?? '').trim().toUpperCase()
  if (!r) return 'sin_emitir'
  if (/^\d+$/.test(r)) return 'aprobada'
  if (r === 'A') return 'interna'
  if (/^[B-Z]$/.test(r)) return 'emitida'
  return 'sin_emitir'
}

export function siguienteRevision(actual: string | null | undefined): string {
  const r = (actual ?? '').trim().toUpperCase()
  if (!r) return 'A'
  // Ya es numérica: sigue contando.
  if (/^\d+$/.test(r)) return String(Number(r) + 1)
  // Alfabética: avanza la letra, y la Z cierra el ciclo pasando a 0.
  if (/^[A-Y]$/.test(r)) return String.fromCharCode(r.charCodeAt(0) + 1)
  if (r === 'Z') return '0'
  return r
}

// ─── PEP de Nexa ──────────────────────────────────────────────────────────

/**
 * Limpia el PEP tal como viene escrito en los correos de Nexa.
 *
 * En el asunto aparece con puntos y prefijo —`P.I.7901.25.081`— pero en el
 * código del documento va corrido: `VL-I790125081-3GYS-0240COR0002`. Sin esto
 * cada quien decide si copiarlo con puntos o sin ellos, y el código sale
 * distinto según quién lo escriba.
 *
 * La letra inicial la asigna Nexa según el tipo de proyecto (CJM51 es `I`,
 * CJM47 es `L`), así que se toma del texto y nunca se inventa: si vienen solo
 * los dígitos, se devuelven tal cual para que `validarFormatoPepNexa` avise.
 */
export function normalizarPepNexa(texto: string): string {
  const limpio = (texto ?? '').toUpperCase().replace(/[\s.\-_/]/g, '')
  // "PI790125081" → la P del prefijo sobra, la I es la letra del PEP.
  const conPrefijo = limpio.match(/^P([A-Z])(\d{9})$/)
  if (conPrefijo) return `${conPrefijo[1]}${conPrefijo[2]}`
  const yaValido = limpio.match(/^([A-Z])(\d{9})$/)
  if (yaValido) return limpio
  return limpio
}

// ─── Código GYS ───────────────────────────────────────────────────────────

export interface ComposerInputGys {
  /** Proyecto.codigo — el centro de costo: QRM13, CJM27, YAN29… */
  proyecto: string
  disciplina: string
  tipoDocumento: string
  /** 3 dígitos. Se reinicia en 001 al cambiar proyecto, disciplina o tipo. */
  correlativo: string
  revision: string
}

/**
 * `GYS-[XXXYY]-[DISC]-[TIPO]-[NNN]-R[REV]` — ej. GYS-QRM13-AUT-FC-001-RB
 *
 * El formato propio, para todo cliente que no imponga el suyo. A diferencia
 * del de Nexa no necesita PEP, etapa ni área: le basta el código del proyecto,
 * que todos tienen.
 */
export function componerCodigoGys(input: ComposerInputGys): string {
  const corr = input.correlativo.padStart(3, '0')
  return `GYS-${input.proyecto}-${input.disciplina}-${input.tipoDocumento}-${corr}-R${input.revision}`
}
