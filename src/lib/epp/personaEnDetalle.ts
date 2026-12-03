/**
 * Lee a quién le tocaba un EPP a partir del texto del pedido.
 *
 * Durante 2026 las entregas de EPP nunca se registraron, pero las compras sí:
 * son 234 ítems de pedido con 523 unidades, y en 139 de ellos el SSOMA escribió
 * el nombre de la persona en el propio detalle del ítem. El problema es que lo
 * escribió de ocho formas distintas:
 *
 *     Casco blanco de seguridad - Claous Marrujo
 *     Guantes Hiflex  -- TITO
 *     Casco azul MSA,   ---  ANTONY VALENTE
 *     RESPIRADOR MEDIA CARA/MSA-Tall M__JOSETH VALVERDE
 *     LENTES GOGGLE MCR_Benjamin
 *     UNIFORME TRIPE PROTECCIÓN (…) // BEJAMIEN AMESQUITA// TALLA L
 *     CARTUCHO GMC P100 (Jesus, Alejandro)
 *     GUANTES HYFLEX_Alejandro Pretel y Edy Aguilar
 *     Sobre Lentes MASTER MSA o MCR- para Benjamin
 *
 * Por eso no se parte por el separador: se busca a cada persona de la planilla
 * dentro del texto. Es al revés de lo intuitivo, pero es lo único que aguanta
 * las ocho convenciones a la vez, los typos («BEJAMIEN» por Benjamín) y las
 * líneas con varias personas.
 *
 * Nunca adivina: si un nombre de pila alcanza a dos personas devuelve
 * `ambiguo` y que elija el SSOMA. Es un precargado para ahorrarle tipeo, no
 * una decisión automática sobre quién recibió un EPP.
 */

/** Una persona de la planilla contra la que se busca. */
export interface PersonaBuscable {
  empleadoId: string
  /** `User.name`, la forma corta — «NELSON LLONTOP». */
  nombre: string
  /** Los del nombre legal, si RRHH ya los cargó. */
  apellidos?: string | null
  nombres?: string | null
}

export type Confianza = 'exacto' | 'probable' | 'ambiguo'

export interface PersonaHallada {
  empleadoId: string
  nombre: string
  confianza: Confianza
  /** El trozo del texto que la delató, para poder mostrárselo al SSOMA. */
  coincidencia: string
  /** Los otros candidatos, cuando es ambiguo. */
  otros?: Array<{ empleadoId: string; nombre: string }>
}

export interface LecturaDetalle {
  personas: PersonaHallada[]
  /** La talla, si venía escrita: «41», «M», «L». */
  talla: string | null
  /** El texto dice que es personal de contrata. */
  marcadoTercero: boolean
}

/**
 * Apellidos que son además palabra corriente en una descripción de EPP o en
 * el nombre de un proveedor, así que por sí solos no identifican a nadie
 * («Pinza porta guantes» no habla de Roly SEGUNDO). La persona sigue siendo
 * alcanzable por su nombre de pila o por el nombre completo.
 *
 * Los apellidos que simplemente comparten dos fichas no van acá: de esos se
 * encarga la regla de ambigüedad, que es la que corresponde.
 */
const APELLIDOS_AMBIGUOS = new Set([
  'SEGUNDO', 'CRUZ', 'FLORES', 'CASTILLO', 'LOPEZ', 'PEREZ', 'RIOS',
])

/** Nombres de pila que son además palabra corriente en una descripción de EPP. */
const NOMBRES_AMBIGUOS = new Set(['REMIGIO'])

export function normalizar(texto: string): string {
  return texto
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Busca `aguja` como palabra completa, para que ANGEL no caiga dentro de ANGELES. */
function contienePalabra(texto: string, aguja: string): boolean {
  if (!aguja) return false
  const escapada = aguja.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![A-Z0-9])${escapada}(?![A-Z0-9])`).test(texto)
}

/** Las llaves con las que se puede reconocer a una persona, de más a menos fuerte. */
function llaves(p: PersonaBuscable) {
  const corto = normalizar(p.nombre).split(' ').filter(Boolean)
  const legalApe = normalizar(p.apellidos ?? '').split(' ').filter(Boolean)
  const legalNom = normalizar(p.nombres ?? '').split(' ').filter(Boolean)

  // `User.name` es «PRIMER_NOMBRE PRIMER_APELLIDO»; el legal es al revés.
  const pila = legalNom[0] ?? corto[0] ?? ''
  const apellido = legalApe[0] ?? corto[1] ?? ''

  const completos = [
    normalizar(p.nombre),
    legalApe.length && legalNom.length ? `${legalApe.join(' ')} ${legalNom.join(' ')}` : '',
    pila && apellido ? `${pila} ${apellido}` : '',
    pila && apellido ? `${apellido} ${pila}` : '',
  ].filter(Boolean)

  return { completos: [...new Set(completos)], pila, apellido }
}

/**
 * La talla, con las formas que usa el SSOMA: «Talla 41», «Tall M», «talla8»,
 * «TALLA L». Se queda corta a propósito: un «T 41» suelto se confunde con un
 * código de producto, así que solo cuenta cuando dice «talla».
 */
export function leerTalla(descripcion: string): string | null {
  const t = normalizar(descripcion)
  const medida = String.raw`(\d{1,2}|XXL|XL|[SML])(?![A-Z0-9])`
  const m = t.match(new RegExp(String.raw`TALLAS?\s*:?\s*${medida}`))
    ?? t.match(new RegExp(String.raw`TALL\s*${medida}`))
  return m ? m[1] : null
}

const MARCAS_TERCERO = ['PERSONAL TERCERO', 'TERCERO', 'TERCEROS', 'CONTRATA', 'SUBCONTRATA']

/**
 * Saca del texto los nombres de las personas ya reconocidas, para quedarse con
 * el producto. Hace falta antes de emparejar contra el catálogo: en
 * «TRAJE 3 EN 1-TALLA M_Edy Aguilar» el nombre es ruido que baja el parecido
 * con el SKU, y sin quitarlo el emparejamiento correcto queda por debajo del
 * umbral solo por llevar dueño escrito.
 */
export function quitarPersonas(descripcion: string, lectura: LecturaDetalle): string {
  // Se trabaja sobre el texto ya normalizado y se devuelve así: lo único que
  // consume esta salida es el emparejador del catálogo, que normaliza igual.
  // Mapear las posiciones de vuelta al original no serviría de nada y se rompe
  // en cuanto hay un acento o un espacio doble, que es la mitad de los casos.
  let limpio = normalizar(descripcion)
  // De lo más largo a lo más corto: si se quita «EDY» antes que «EDY AGUILAR»,
  // queda un «AGUILAR» huérfano.
  const trozos = [...new Set(lectura.personas.map(p => p.coincidencia))]
    .sort((a, b) => b.length - a.length)
  for (const trozo of trozos) {
    const escapada = trozo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    limpio = limpio.replace(new RegExp(`(?<![A-Z0-9])${escapada}(?![A-Z0-9])`, 'g'), ' ')
  }
  return limpio.replace(/\s{2,}/g, ' ').replace(/[\s_/\-|,]+$/g, '').trim()
}

export function leerDetalle(descripcion: string, planilla: PersonaBuscable[]): LecturaDetalle {
  const texto = normalizar(descripcion)

  // Primero los nombres completos: son inequívocos y evitan que el nombre de
  // pila dispare una ambigüedad que en realidad no existe.
  const porCompleto = new Map<string, PersonaHallada>()
  for (const p of planilla) {
    const { completos } = llaves(p)
    const hit = completos.find(c => contienePalabra(texto, c))
    if (hit) {
      porCompleto.set(p.empleadoId, {
        empleadoId: p.empleadoId, nombre: p.nombre, confianza: 'exacto', coincidencia: hit,
      })
    }
  }

  // Después los tokens sueltos. Se agrupan por token para detectar el caso en
  // que un «JESUS» alcanza a dos fichas.
  const porToken = new Map<string, PersonaBuscable[]>()
  for (const p of planilla) {
    if (porCompleto.has(p.empleadoId)) continue
    const { pila, apellido } = llaves(p)
    for (const token of [pila, apellido]) {
      if (!token || token.length < 4) continue
      if (NOMBRES_AMBIGUOS.has(token) || APELLIDOS_AMBIGUOS.has(token)) continue
      if (!contienePalabra(texto, token)) continue
      const lista = porToken.get(token) ?? []
      if (!lista.some(x => x.empleadoId === p.empleadoId)) lista.push(p)
      porToken.set(token, lista)
    }
  }

  const porSuelto = new Map<string, PersonaHallada>()
  for (const [token, candidatos] of porToken) {
    if (candidatos.length === 1) {
      const p = candidatos[0]
      if (porSuelto.has(p.empleadoId)) continue
      porSuelto.set(p.empleadoId, {
        empleadoId: p.empleadoId, nombre: p.nombre, confianza: 'probable', coincidencia: token,
      })
    } else {
      // Ambiguo: va una sola entrada con todos los candidatos, no una por cada
      // uno, para que la pantalla muestre «¿cuál de estos dos?» y no dos filas.
      const p = candidatos[0]
      porSuelto.set(`ambiguo:${token}`, {
        empleadoId: p.empleadoId,
        nombre: p.nombre,
        confianza: 'ambiguo',
        coincidencia: token,
        otros: candidatos.slice(1).map(c => ({ empleadoId: c.empleadoId, nombre: c.nombre })),
      })
    }
  }

  const personas = [...porCompleto.values(), ...porSuelto.values()]

  return {
    personas,
    talla: leerTalla(descripcion),
    marcadoTercero: MARCAS_TERCERO.some(m => contienePalabra(texto, m)),
  }
}
