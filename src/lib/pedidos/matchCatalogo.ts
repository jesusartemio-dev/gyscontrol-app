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

import { normalizeStr, aplanarBusqueda } from '@/lib/utils'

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
  /**
   * Presente solo cuando la fila salió de abrir un renglón que nombraba varios
   * productos. La pantalla de revisión lo dice: si no, aparecen dos filas donde
   * la persona escribió una y parece que el sistema duplicó algo.
   */
  parte?: { numero: number; total: number }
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

/**
 * Separa la designación de tipo que viene pegada: "UT4" → "ut 4".
 *
 * En obra nadie recuerda dónde iba el espacio, y la ficha del fabricante lo
 * pone ("UT 4", "PT 4", "FBS 10-6"). Sin esto, "UT4" queda como un token
 * único que el catálogo no conoce y que —por tener un dígito— se trata como
 * medida desconocida: hunde la línea entera a `sin_match`.
 *
 * Se aplica a los dos lados, así que es simétrico. Solo para 1-4 letras
 * seguidas de dígitos: no toca "3g16" ni "a9n18567".
 */
function separarLetrasDeNumeros(texto: string): string {
  return texto.replace(/\b([a-z]{1,4})(\d+)\b/g, '$1 $2')
}

/** Texto → tokens comparables. */
export function tokenizar(texto: string): string[] {
  const base = separarLetrasDeNumeros(canonizarMedidas(normalizeStr(texto)))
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

/**
 * La designación de tipo del fabricante, que es lo que arranca la descripción
 * antes del guion largo: "UT 4 — Borne de paso…" → "ut4".
 */
export function designacionDe(descripcion: string): string {
  const i = descripcion.indexOf(' — ')
  if (i < 0) return ''
  const texto = descripcion.slice(0, i).trim()
  // No toda raya larga separa una designación: algunas descripciones la usan
  // como raya de frase ("Ángulo universal para armario AX de poliéster — …").
  // Una designación de fabricante es corta y de pocas palabras.
  if (texto.split(/\s+/).length > 4) return ''
  const plano = aplanarBusqueda(texto)
  return plano.length >= 3 && plano.length <= 30 ? plano : ''
}

/**
 * Tokens para reconocer designaciones: a diferencia de `tokenizar`, conserva
 * las letras sueltas. El sufijo de "KLM-A" es una sola letra y es parte del
 * nombre del producto, aunque como palabra no distinga nada.
 */
function tokensCrudos(texto: string): string[] {
  return separarLetrasDeNumeros(canonizarMedidas(normalizeStr(texto)))
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/** Dónde nombra la línea una designación del catálogo. */
interface MencionDesignacion {
  desde: number
  hasta: number
  designacion: string
  equipoIdx: number
}

/**
 * Busca las designaciones del catálogo que la línea nombra enteras.
 *
 * Compara concatenaciones de tokens consecutivos, no el texto pegado, para
 * que la designación empiece y termine donde empieza y termina lo escrito:
 * "ut4" reconoce "UT 4" y "UT4", pero no se cuela dentro de un "UT40".
 *
 * Devuelve solo las menciones maximales. "UT4-PE" nombra a la vez "UT 4" y
 * "UT 4-PE"; la primera está contenida en la segunda y se descarta, porque lo
 * que se pidió es el borne de tierra y no el de paso.
 */
function mencionesDeDesignacion(
  texto: string,
  porDesignacion: Map<string, number>,
): MencionDesignacion[] {
  const tokens = tokensCrudos(texto)
  const halladas: MencionDesignacion[] = []
  for (let i = 0; i < tokens.length; i++) {
    let junto = ''
    for (let t = i; t < tokens.length && junto.length <= 30; t++) {
      junto += tokens[t]
      const idx = porDesignacion.get(junto)
      if (idx !== undefined) halladas.push({ desde: i, hasta: t, designacion: junto, equipoIdx: idx })
    }
  }
  return halladas.filter(m =>
    !halladas.some(otra => otra !== m && otra.desde <= m.desde && otra.hasta >= m.hasta),
  )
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
  /** Designación de tipo aplanada de cada equipo, mismo orden que `equipos`. */
  designaciones: string[]
  /** designación aplanada → índice en `equipos`. Primera gana. */
  porDesignacion: Map<string, number>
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
  const designaciones: string[] = []
  const frecuencia = new Map<string, number>()
  const porCodigo = new Map<string, number>()
  const porDesignacion = new Map<string, number>()

  equipos.forEach((eq, i) => {
    const tokens = tokenizar(`${eq.descripcion} ${eq.marca} ${eq.categoriaNombre}`)
    tokensPorEquipo.push(tokens)
    const desig = designacionDe(eq.descripcion)
    designaciones.push(desig)
    if (desig && !porDesignacion.has(desig)) porDesignacion.set(desig, i)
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

  return { equipos, tokensPorEquipo, designaciones, porDesignacion, idf, pesoMaximo, porCodigo }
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
/**
 * Lo que suma que la designación de tipo del ítem aparezca entera en la línea.
 *
 * Hace falta porque las descripciones se referencian entre sí: la del KLM-A
 * dice "se usa con CLIPFIX 35 y E/UK" y la del E/UK dice "modelo anterior al
 * CLIPFIX 35". Pidiendo "clipfix 35" los tres empataban en 1.000, y el empate
 * impide preseleccionar. Ser el CLIPFIX 35 pesa más que mencionarlo.
 */
const BONO_DESIGNACION = 0.15

function puntuar(
  tokensLinea: string[],
  tokensEquipo: string[],
  idf: Map<string, number>,
  pesoMaximo: number,
  /**
   * Deja fuera las medidas y puntúa solo por palabras. Es el modo de rescate:
   * cuando ninguna medida de la línea existe en el catálogo —"cable 1.5mm GPT"
   * contra un catálogo que solo tiene GPT-3 en 14 y 16 AWG— el castigo por
   * medida desconocida deja la línea sin ningún candidato, y la persona se
   * queda sin nada que elegir. Ofrecerle los GPT-3 que sí hay es mejor que
   * una pantalla vacía, siempre que no se preseleccione ninguno.
   */
  soloPalabras = false,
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
    if (soloPalabras && esMedida(t)) continue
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
  const { equipos, tokensPorEquipo, designaciones, porDesignacion, idf, pesoMaximo, porCodigo } = indice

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

  // Si el `codigo` fuera del catálogo ya habríamos salido por arriba, así que
  // lo que llegó hasta acá no lo es. Igual no es basura: en las listas de obra
  // esa columna trae la **designación del fabricante** ("UT4", "E/UK",
  // "KLM-A"), y suele ser la única señal fuerte de la fila, porque la
  // descripción dice "Bornera Simple" y con eso no se empareja nada.
  //
  // Se exige que tenga alguna letra. Un código puro numérico sí sería ruido:
  // un "12" leído de cualquier parte se tomaría como una medida pedida y
  // hundiría al candidato correcto.
  const codigoComoTexto = linea.codigo && /[a-zA-Z]/.test(linea.codigo) ? linea.codigo : ''
  const tokensLinea = tokenizar([linea.descripcion, linea.marca ?? '', codigoComoTexto].join(' '))

  // `orden` es el score más el bono por designación: decide el ranking, la
  // ventaja y el umbral. `score` se deja limpio, que es lo que ve la persona
  // en pantalla; inflarlo sería mentirle sobre cuánto calzó el texto.
  const nombradas = new Set(
    mencionesDeDesignacion(
      `${linea.descripcion} ${codigoComoTexto}`,
      porDesignacion,
    ).map(m => m.designacion),
  )
  const puntuados = equipos
    .map((eq, i) => {
      const score = puntuar(tokensLinea, tokensPorEquipo[i], idf, pesoMaximo)
      const esElProducto = score > 0 && designaciones[i] && nombradas.has(designaciones[i])
      return { eq, score, orden: esElProducto ? score + BONO_DESIGNACION : score }
    })
    .filter(p => p.score >= UMBRAL_DUDOSO)
    .sort((a, b) => b.orden - a.orden)
    .slice(0, MAX_CANDIDATOS)

  const candidatos = puntuados.map(p => aCandidato(p.eq, p.score))

  if (candidatos.length === 0) {
    // Rescate: puntuar solo por palabras. Si igual no hay nada, ahí sí no está
    // en el catálogo. Nunca preselecciona: la medida pedida no se verificó.
    const rescate = equipos
      .map((eq, i) => ({ eq, score: puntuar(tokensLinea, tokensPorEquipo[i], idf, pesoMaximo, true) }))
      .filter(p => p.score >= UMBRAL_PROBABLE)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_CANDIDATOS)
    if (rescate.length === 0) {
      return { ...linea, nivel: 'sin_match', sugeridoId: null, candidatos: [] }
    }
    return {
      ...linea,
      nivel: 'dudoso',
      sugeridoId: null,
      candidatos: rescate.map(p => aCandidato(p.eq, p.score)),
    }
  }

  const primero = candidatos[0]
  const ventaja = puntuados[0].orden - (puntuados[1]?.orden ?? 0)

  // Preselecciona solo cuando el primero pasa el umbral Y le saca ventaja al
  // segundo. Un empate técnico entre dos ítems del catálogo es justo el caso
  // donde elegir por la persona sale caro: termina comprado el equipo vecino.
  //
  // El umbral se mide sobre `orden`, no sobre `score`: que la línea nombre la
  // designación entera ("UT4") es tan buena señal como que calce el texto, y
  // sin eso una fila que dice "Bornera Simple | UT4" no llegaba a 0.62 porque
  // el catálogo dice "borne" y no "bornera".
  if (puntuados[0].orden >= UMBRAL_PROBABLE && ventaja >= VENTAJA_MINIMA) {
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
 * Acepta dos formas, y en los dos casos el código tiene que existir tal cual
 * en el catálogo:
 *
 *  - 5 caracteres o más con letra y dígito: la forma de un part number
 *    (A9N18567, RXM4AB1F7, 1756-A17).
 *  - 6 dígitos o más, sin letras: los números de artículo de fabricantes como
 *    Phoenix Contact (3044102, 3022218) son así. Exigir una letra los dejaba
 *    invisibles, que es justo al revés de lo que conviene: el código es el
 *    dato más confiable que puede traer una foto. Con 6 dígitos mínimo no se
 *    confunde con una cantidad ni con un precio.
 *
 * Lo que se descarta en ambos casos son medidas sueltas y palabras comunes,
 * que si no emparejarían con cualquier código corto del catálogo.
 */
function buscarCodigoEnTexto(texto: string, porCodigo: Map<string, number>): number | null {
  const palabras = normalizeStr(texto).split(/[^a-z0-9.\-/]+/).filter(Boolean)
  for (const p of palabras) {
    const partNumber = p.length >= 5 && /[a-z]/.test(p) && /\d/.test(p)
    const numeroDeArticulo = /^\d{6,}$/.test(p)
    if (!partNumber && !numeroDeArticulo) continue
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

/** Hasta cuántos ítems se abre una fila que nombra varios productos. */
const MAX_PARTES = 4

/**
 * Una fila que nombra dos productos distintos se abre en dos.
 *
 * Pasa seguido en las listas de obra: "Soporte final + Señalización" con
 * "E/UK / KLM-A" en la columna de código son dos artículos escritos en un
 * renglón. Emparejando la fila entera gana uno solo y el otro desaparece sin
 * que nadie lo note, que es peor que equivocarse: la compra sale incompleta.
 *
 * La cantidad se repite en cada parte, porque el renglón no dice cómo
 * repartirla. Es un número que la persona tiene que confirmar igual.
 */
function separarPorDesignaciones(linea: LineaExtraida, indice: IndiceCatalogo): LineaExtraida[] {
  const menciones = mencionesDeDesignacion(
    `${linea.descripcion} ${linea.codigo ?? ''}`,
    indice.porDesignacion,
  )
  const porEquipo = new Map<number, MencionDesignacion>()
  for (const m of menciones) if (!porEquipo.has(m.equipoIdx)) porEquipo.set(m.equipoIdx, m)
  if (porEquipo.size < 2 || porEquipo.size > MAX_PARTES) return [linea]

  const partes = [...porEquipo.values()].sort((a, b) => a.desde - b.desde)
  return partes.map((m, i) => ({
    ...linea,
    codigo: indice.equipos[m.equipoIdx].codigo,
    parte: { numero: i + 1, total: partes.length },
  }))
}

export function emparejarLineas(
  lineas: LineaExtraida[],
  equipos: EquipoCatalogo[],
): LineaEmparejada[] {
  const indice = construirIndice(equipos)
  return lineas.flatMap(l => separarPorDesignaciones(l, indice).map(x => emparejarLinea(x, indice)))
}
