/**
 * Empareja el texto libre de un pedido con una entrada del catálogo de EPP.
 *
 * De los 234 ítems de EPP comprados en 2026, solo 30 apuntan al catálogo: los
 * otros 204 se escribieron a mano, cada vez distinto — «Guantes Hiflex»,
 * «Guantes Hyflex Talla 8», «GUANTES HYFLEX_Alejandro Pretel y Edy Aguilar» son
 * los tres el mismo SKU. Sin emparejarlos no hay TIPO ni SUB TIPO para el
 * reporte de Nexa.
 *
 * Compara por tokens y no por texto completo, porque lo que sobra en el detalle
 * (la marca, la talla, el nombre de la persona) cambia en cada línea. Tolera un
 * carácter de diferencia en los tokens largos, que es lo que hace falta para
 * que «Hiflex» encuentre a «HYFLEX» y «ALTIMTER» a «ALTIMETER»: esos typos
 * están en los datos y no se van a corregir hacia atrás.
 *
 * Devuelve una sugerencia con su puntaje, nunca una decisión: por debajo del
 * umbral no sugiere nada y lo elige el SSOMA.
 */

export interface EntradaCatalogo {
  id: string
  codigo: string
  descripcion: string
  marca?: string | null
}

export interface Sugerencia {
  catalogoEppId: string
  codigo: string
  /** 0 a 1. Por debajo de UMBRAL no se devuelve. */
  puntaje: number
}

/** Palabras que no distinguen un EPP de otro. */
const VACIAS = new Set([
  'DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'Y', 'O', 'CON', 'SIN', 'PARA', 'POR',
  'A', 'EN', 'SEG', 'SEGURIDAD', 'TALLA', 'TALLAS', 'TALL', 'UND', 'UNIDAD',
  'TIPO', 'ESTANDAR', 'ESTÁNDAR', 'PROTECCION', 'PROTECCIÓN', 'TRABAJOS',
])

const UMBRAL = 0.4

function tokens(texto: string): string[] {
  return texto
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Z0-9]+/g, ' ')
    .split(' ')
    .filter(t => t.length > 1 && !VACIAS.has(t))
}

/** Distancia de edición, cortada en 2: más que eso no interesa. */
function distancia(a: string, b: string): number {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > 2) return 3
  let previa = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const fila = [i]
    for (let j = 1; j <= b.length; j++) {
      fila[j] = Math.min(
        previa[j] + 1,
        fila[j - 1] + 1,
        previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    previa = fila
  }
  return previa[b.length]
}

/** Dos tokens valen lo mismo si son iguales, o casi y son largos. */
function mismoToken(a: string, b: string): boolean {
  if (a === b) return true
  if (a.length >= 5 && b.length >= 5 && distancia(a, b) <= 1) return true
  // «HYFLEX» dentro de «GUANTESHYFLEX» y los plurales: GUANTE / GUANTES.
  if (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a))) return true
  return false
}

export function sugerirCatalogoEpp(
  descripcion: string,
  catalogo: EntradaCatalogo[],
): Sugerencia | null {
  const buscados = tokens(descripcion)
  if (!buscados.length) return null

  let mejor: Sugerencia | null = null

  for (const c of catalogo) {
    // El código del catálogo es el nombre del EPP («GUANTES HYFLEX») y pesa
    // más que la descripción, que guarda el propósito («Trabajos mecánicos»).
    const delCodigo = tokens(c.codigo)
    const delResto = tokens([c.descripcion, c.marca ?? ''].join(' '))
    if (!delCodigo.length) continue

    const aciertosCodigo = delCodigo.filter(t => buscados.some(b => mismoToken(b, t))).length
    const aciertosResto = delResto.filter(t => buscados.some(b => mismoToken(b, t))).length

    // Cuánto del texto buscado queda explicado por esta entrada. Sin este
    // término, una entrada cuyo código se reduce a un token genérico se traga
    // cualquier cosa: «TRAJE 3 EN 1» queda en un solo token útil, TRAJE, y
    // daba por perfecto un «Trajes descartables Microgard 2000» que es otro
    // producto. Mirar el lado del texto es lo que delata lo que sobra
    // (MICROGARD, DESCARTABLES) y no está en el SKU.
    const explicados = buscados.filter(b =>
      delCodigo.some(t => mismoToken(b, t)) || delResto.some(t => mismoToken(b, t))
    ).length

    const puntaje = (aciertosCodigo / delCodigo.length) * 0.6
      + (explicados / buscados.length) * 0.25
      + (delResto.length ? (aciertosResto / delResto.length) * 0.15 : 0)

    if (puntaje >= UMBRAL && (!mejor || puntaje > mejor.puntaje)) {
      mejor = { catalogoEppId: c.id, codigo: c.codigo, puntaje: Number(puntaje.toFixed(3)) }
    }
  }

  return mejor
}
