/**
 * Empareja líneas de un pedido de campo (foto de una lista a mano, Excel, PDF)
 * contra el catálogo de equipos, por DESCRIPCIÓN.
 *
 * Por qué no sirve lo que ya había: `matchAgainstCatalog` en
 * `api/catalogo-equipo/import-pdf` empareja por código exacto, que es lo
 * correcto para una cotización de proveedor —viene con part numbers— pero
 * inútil para una lista escrita a mano en obra, que no trae ningún código.
 *
 * Por qué no se le pasa el catálogo al modelo: son ~2961 ítems, unos 42k
 * tokens, y las descripciones traen varias líneas de especificaciones. El
 * modelo lee la foto (eso sí es trabajo de modelo) y el emparejado se resuelve
 * acá, en código: determinista, testeable y gratis.
 *
 * Cómo puntúa, en orden de confianza:
 *   1. Código idéntico, o contenido en el texto de la línea → es ese ítem.
 *   2. Solape de palabras ponderado por IDF: "prensaestopa" aparece en 3 ítems
 *      del catálogo y "cable" en cientos, así que acertar la primera vale
 *      mucho más. Sin esto, cualquier línea que diga "cable" empareja con lo
 *      que sea.
 *   3. Medidas y calibres ("3/4", "16mm2", "220v") como señal aparte: dos
 *      ítems con las mismas palabras pero distinta medida NO son el mismo, y
 *      una medida que coincide es la diferencia entre el ítem correcto y su
 *      vecino de al lado.
 *
 * El resultado nunca se guarda solo: alimenta una pantalla de revisión. Lo que
 * se decide acá es qué viene preseleccionado y qué viene en blanco pidiendo
 * ojo humano.
 */

import { normalizeStr } from '@/lib/utils'

export interface EquipoCatalogo {
  id: string
  codigo: string
  descripcion: string
  marca: string
  unidadNombre: string
  categoriaNombre: string
  precioInterno: number
  precioLogistica: number | null
}

/** Una línea tal como salió de la foto / Excel, antes de emparejar. */
export interface LineaExtraida {
  descripcion: string
  cantidad: number
  unidad: string | null
  marca: string | null
  codigo: string | null
  confianzaLectura: 'alta' | 'media' | 'baja'
}

export interface CandidatoCatalogo {
  equipoId: string
  codigo: string
  descripcion: string
  marca: string
  unidadNombre: string
  precioInterno: number
  /** 0..1. Comparable entre candidatos de la MISMA línea, no entre líneas. */
  score: number
}

export type NivelMatch = 'exacto' | 'probable' | 'dudoso' | 'sin_match'

export interface LineaEmparejada extends LineaExtraida {
  nivel: NivelMatch
  /** Preseleccionado solo en 'exacto' y 'probable'. En los demás, null: decide la persona. */
  sugeridoId: string | null
  candidatos: CandidatoCatalogo[]
}

// ── Normalización ────────────────────────────────────────────

/**
 * Palabras que no distinguen nada en un catálogo eléctrico/industrial. Se van
 * antes de puntuar para que no inflen el solape.
 */
const VACIAS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'y', 'o', 'con', 'sin', 'para', 'por',
  'en', 'a', 'al', 'un', 'una', 'unos', 'unas', 'tipo', 'marca', 'modelo',
  'color', 'und', 'unid', 'unidad', 'pza', 'pzas', 'pieza', 'piezas',
])

/** Unidades que suelen venir pegadas al número. Las largas van primero. */
const UNIDADES_PEGADAS = 'mm2|mm|cm|kg|kv|vac|vdc|awg|hp|kw|ml|gr|in|m|v|a|w|l|g'

/**
 * Pone las medidas en una forma única, para que "3/4\"", "3/4 pulg" y "3/4in"
 * cuenten como la misma medida, y "16mm2", "16 mm²" y "16 mm 2" también.
 *
 * Separa el número de la unidad en vez de pegarlos. Pegarlos parece más
 * compacto y está mal: "3x16 mm2" se convertiría en el token único
 * "3x16mm2", que no casa con el "3x16" que escribió el de campo, y entonces el
 * calibre —lo único que distingue un cable de otro— deja de contar.
 */
function canonizarMedidas(texto: string): string {
  return texto
    // ² no es un diacrítico, así que normalizeStr no lo toca.
    .replace(/²/g, '2')
    // comillas de pulgada en todas sus formas → in
    .replace(/(\d)\s*(?:"|''|”|pulg\.?|pulgadas?|inch|in)(?![a-z])/g, '$1 in')
    // mm 2 → mm2 (la unidad en sí, sin tocar el número de delante)
    .replace(/\bmm\s+2\b/g, 'mm2')
    // separa el número de la unidad pegada: 16mm2 → 16 mm2, 220v → 220 v
    .replace(new RegExp(`(\\d)\\s*(${UNIDADES_PEGADAS})(?![a-z0-9])`, 'g'), '$1 $2')
}

/** Texto → tokens comparables. */
export function tokenizar(texto: string): string[] {
  const base = canonizarMedidas(normalizeStr(texto))
    // los separadores se van, pero la barra de las fracciones se queda
    .replace(/[^a-z0-9/.]+/g, ' ')
    // un punto final o suelto no aporta; el decimal sí
    .replace(/(\d)\.(?!\d)/g, '$1')
  return base
    .split(/\s+/)
    .map(t => t.replace(/^\.+|\.+$/g, ''))
    // Un token de un solo carácter se descarta salvo que sea un dígito: 1", 2"
    // y 4" son tapones distintos, y tirar el "1" los vuelve indistinguibles.
    .filter(t => (t.length > 1 || /\d/.test(t)) && !VACIAS.has(t))
}

/** Un token es "medida" si trae dígitos: calibre, diámetro, tensión, potencia. */
function esMedida(token: string): boolean {
  return /\d/.test(token)
}

// ── Índice del catálogo ──────────────────────────────────────

export interface IndiceCatalogo {
  equipos: EquipoCatalogo[]
  /** Tokens de cada equipo, mismo orden que `equipos`. */
  tokensPorEquipo: string[][]
  /** token → peso IDF. Un token que está en todas partes pesa casi nada. */
  idf: Map<string, number>
  /** El IDF del token más raro: lo que vale una medida que el catálogo no conoce. */
  pesoMaximo: number
  /** código normalizado → índice en `equipos`. */
  porCodigo: Map<string, number>
}

/**
 * Prepara el catálogo una vez por request. Es O(n) sobre 2961 filas: unos
 * pocos milisegundos, así que no vale la pena cachearlo entre requests y
 * arriesgar servir un catálogo viejo.
 */
export function construirIndice(equipos: EquipoCatalogo[]): IndiceCatalogo {
  const tokensPorEquipo: string[][] = []
  const frecuencia = new Map<string, number>()
  const porCodigo = new Map<string, number>()

  equipos.forEach((eq, i) => {
    const tokens = tokenizar(`${eq.descripcion} ${eq.marca} ${eq.categoriaNombre}`)
    tokensPorEquipo.push(tokens)
    for (const t of new Set(tokens)) {
      frecuencia.set(t, (frecuencia.get(t) ?? 0) + 1)
    }
    const cod = normalizeStr(eq.codigo).trim()
    // Primer código gana: `codigo` es @unique, así que no debería haber choque.
    if (cod && !porCodigo.has(cod)) porCodigo.set(cod, i)
  })

  const total = Math.max(equipos.length, 1)
  const idf = new Map<string, number>()
  for (const [token, veces] of frecuencia) {
    // IDF suavizado. Un token en 1 de 2961 ítems pesa ~8; uno en 1500, ~0.7.
    idf.set(token, Math.log((total + 1) / (veces + 1)) + 1)
  }
  const pesoMaximo = Math.log((total + 1) / 2) + 1

  return { equipos, tokensPorEquipo, idf, pesoMaximo, porCodigo }
}

// ── Puntuación ───────────────────────────────────────────────

/**
 * Umbrales. Salen de que el score es el solape IDF normalizado por el peso de
 * la línea: 0.62 es "casi todas las palabras que importan coinciden".
 */
const UMBRAL_PROBABLE = 0.62
const UMBRAL_DUDOSO = 0.3
/** Ventaja mínima del primero sobre el segundo para preseleccionar. */
const VENTAJA_MINIMA = 0.08
const MAX_CANDIDATOS = 5

function puntuar(
  tokensLinea: string[],
  tokensEquipo: string[],
  idf: Map<string, number>,
  pesoMaximo: number,
): number {
  if (tokensLinea.length === 0) return 0
  const setEquipo = new Set(tokensEquipo)

  let pesoTotal = 0
  let pesoAcertado = 0
  let medidasLinea = 0
  let medidasAcertadas = 0
  let palabrasLinea = 0
  let palabrasAcertadas = 0

  for (const t of new Set(tokensLinea)) {
    // Las palabras se cuentan antes de saber si el catálogo las conoce: una
    // línea cuyas palabras el catálogo no ha visto nunca ("guantes de badana
    // talla 9" son EPP, viven en otro catálogo) no puede "acertar" por el 9.
    if (!esMedida(t)) palabrasLinea++

    const conocido = idf.get(t)
    // Una palabra que el catálogo entero no conoce no castiga: suele ser jerga
    // de obra ("pa la bomba") o ruido de la lectura.
    //
    // Una MEDIDA desconocida sí castiga, y con el peso máximo. Dejarla pasar
    // era el fallo peor: "tablero inox 300x200x150" se quedaba con "tablero" y
    // "inox", ambas presentes en cualquier tablero, daba 1.000 y preseleccionaba
    // con total confianza un tablero de 190x350x205. Si la medida que pide no
    // está en el catálogo, lo honesto es dudar.
    const peso = conocido ?? (esMedida(t) ? pesoMaximo : undefined)
    if (peso === undefined) continue
    pesoTotal += peso
    const acierta = setEquipo.has(t)
    if (acierta) pesoAcertado += peso
    if (esMedida(t)) {
      medidasLinea++
      if (acierta) medidasAcertadas++
    } else if (acierta) {
      palabrasAcertadas++
    }
  }

  if (pesoTotal === 0) return 0

  // Coincidir solo en números no es coincidir. "guantes de badana talla 9"
  // compartía el "9" con «Contactor 9A IEC» y salía con puntuación máxima. Si
  // la línea trae palabras, al menos una tiene que acertar.
  if (palabrasLinea > 0 && palabrasAcertadas === 0) return 0

  const solape = pesoAcertado / pesoTotal

  // Las medidas mandan: dos ítems con las mismas palabras y distinto calibre no
  // son el mismo. Si la línea trae medidas y ninguna coincide, el candidato se
  // hunde aunque el texto calce.
  if (medidasLinea > 0) {
    const ratioMedidas = medidasAcertadas / medidasLinea
    return solape * (0.55 + 0.45 * ratioMedidas)
  }
  return solape
}

/**
 * Empareja una línea. Si trae código y ese código está en el catálogo, no hay
 * nada que adivinar.
 */
export function emparejarLinea(linea: LineaExtraida, indice: IndiceCatalogo): LineaEmparejada {
  const { equipos, tokensPorEquipo, idf, pesoMaximo, porCodigo } = indice

  const porCodigoExacto = (() => {
    const cod = normalizeStr(linea.codigo ?? '').trim()
    if (cod.length >= 3) {
      const i = porCodigo.get(cod)
      if (i !== undefined) return i
    }
    // El código suele venir escrito dentro de la línea y no en una columna
    // aparte: "llave termomagnetica A9N18567". Se busca siempre, también cuando
    // el campo `codigo` vino vacío, que es el caso normal de una lista a mano.
    return buscarCodigoEnTexto(linea.descripcion, porCodigo)
  })()

  if (porCodigoExacto !== null) {
    const eq = equipos[porCodigoExacto]
    return {
      ...linea,
      nivel: 'exacto',
      sugeridoId: eq.id,
      candidatos: [aCandidato(eq, 1)],
    }
  }

  // `codigo` queda fuera a propósito. Si fuera un código del catálogo, ya
  // habríamos salido por arriba; que haya llegado hasta acá significa que no lo
  // es, y meterlo entre los tokens solo mete ruido: un "12" leído de cualquier
  // parte se tomaría como una medida pedida y hundiría al candidato correcto.
  const tokensLinea = tokenizar([linea.descripcion, linea.marca ?? ''].join(' '))

  const puntuados = equipos
    .map((eq, i) => ({ eq, score: puntuar(tokensLinea, tokensPorEquipo[i], idf, pesoMaximo) }))
    .filter(p => p.score >= UMBRAL_DUDOSO)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_CANDIDATOS)

  const candidatos = puntuados.map(p => aCandidato(p.eq, p.score))

  if (candidatos.length === 0) {
    return { ...linea, nivel: 'sin_match', sugeridoId: null, candidatos: [] }
  }

  const primero = candidatos[0]
  const segundo = candidatos[1]
  const ventaja = primero.score - (segundo?.score ?? 0)

  // Preselecciona solo cuando el primero pasa el umbral Y le saca ventaja al
  // segundo. Un empate técnico entre dos ítems del catálogo es justo el caso
  // donde elegir por la persona sale caro: termina comprado el equipo vecino.
  if (primero.score >= UMBRAL_PROBABLE && ventaja >= VENTAJA_MINIMA) {
    return {
      ...linea,
      nivel: primero.score >= 0.9 ? 'exacto' : 'probable',
      sugeridoId: primero.equipoId,
      candidatos,
    }
  }

  return { ...linea, nivel: 'dudoso', sugeridoId: null, candidatos }
}

/**
 * Busca un código del catálogo entre las palabras de la línea.
 *
 * Solo acepta palabras de 5 caracteres o más que lleven una letra y un dígito:
 * es la forma de un part number (A9N18567, RXM4AB1F7, 1756-A17) y descarta
 * medidas sueltas y palabras comunes, que si no emparejarían con cualquier
 * código corto del catálogo.
 */
function buscarCodigoEnTexto(texto: string, porCodigo: Map<string, number>): number | null {
  const palabras = normalizeStr(texto).split(/[^a-z0-9.\-/]+/).filter(Boolean)
  for (const p of palabras) {
    if (p.length < 5) continue
    if (!/[a-z]/.test(p) || !/\d/.test(p)) continue
    const i = porCodigo.get(p)
    if (i !== undefined) return i
  }
  return null
}

function aCandidato(eq: EquipoCatalogo, score: number): CandidatoCatalogo {
  return {
    equipoId: eq.id,
    codigo: eq.codigo,
    descripcion: eq.descripcion,
    marca: eq.marca,
    unidadNombre: eq.unidadNombre,
    precioInterno: eq.precioInterno,
    score: Math.round(score * 1000) / 1000,
  }
}

export function emparejarLineas(
  lineas: LineaExtraida[],
  equipos: EquipoCatalogo[],
): LineaEmparejada[] {
  const indice = construirIndice(equipos)
  return lineas.map(l => emparejarLinea(l, indice))
}
