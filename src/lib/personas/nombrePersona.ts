/**
 * Las tres formas en que la empresa escribe el nombre de una persona.
 *
 * Hay una sola fuente —`Empleado.apellidos` y `Empleado.nombres`— y de ahí
 * salen las tres, porque del nombre legal se puede derivar el corto y al
 * revés no. Por eso se guardan separados: con «MAMANI VELASQUEZ JESUS
 * ARTEMIO» en una sola cadena no hay forma de saber si son dos apellidos y
 * dos nombres o uno y tres.
 *
 *   apellidos «LLONTOP ZAPATA» + nombres «NELSON ENRIQUE»
 *     oficial    → LLONTOP ZAPATA NELSON ENRIQUE   (Nexa, actas de EPP, firmas)
 *     corto      → NELSON LLONTOP                  (toda la aplicación)
 *     abreviado  → NELSON L.                       (tablas apretadas)
 *
 * Mientras RRHH no cargue los dos campos, todo cae al `name` del usuario, que
 * es lo que había hasta ahora. Nada se rompe por estar incompleto: lo que
 * falta se nota donde importa, no revienta.
 */

export interface NombreLegal {
  apellidos?: string | null
  nombres?: string | null
}

const palabras = (t?: string | null) => (t ?? '').trim().split(/\s+/).filter(Boolean)

/** Si la ficha tiene el nombre legal cargado. */
export function tieneNombreLegal(p: NombreLegal | null | undefined): boolean {
  return !!p && palabras(p.apellidos).length > 0 && palabras(p.nombres).length > 0
}

/**
 * `LLONTOP ZAPATA NELSON ENRIQUE` — apellidos primero, como lo piden Nexa y
 * cualquier documento que se firme. Sin el nombre legal devuelve el de
 * respaldo, que al menos identifica a la persona.
 */
export function nombreOficial(p: NombreLegal | null | undefined, respaldo?: string | null): string {
  if (!tieneNombreLegal(p)) return (respaldo ?? '').trim()
  return `${palabras(p!.apellidos).join(' ')} ${palabras(p!.nombres).join(' ')}`
}

/**
 * `NELSON LLONTOP` — primer nombre y primer apellido, que es como se nombra a
 * la gente en la oficina y como está hoy en `user.name`.
 */
export function nombreCorto(p: NombreLegal | null | undefined, respaldo?: string | null): string {
  const ap = palabras(p?.apellidos)
  const no = palabras(p?.nombres)
  if (!ap.length || !no.length) return (respaldo ?? '').trim()
  return `${no[0]} ${ap[0]}`
}

/**
 * `NELSON L.` — para las tablas donde el nombre completo no entra.
 *
 * Es la misma regla que `abreviarNombre` de `@/lib/utils`, pero partiendo del
 * nombre legal cuando está: esa trabaja sobre `user.name` ya acortado y acá
 * se puede hacer bien desde el origen.
 */
export function nombreAbreviado(p: NombreLegal | null | undefined, respaldo?: string | null): string {
  const corto = nombreCorto(p, respaldo)
  const partes = palabras(corto)
  if (partes.length < 2) return corto
  return `${partes[0]} ${partes[1][0].toUpperCase()}.`
}

/**
 * Parte un nombre completo en apellidos y nombres suponiendo la costumbre
 * peruana de dos apellidos: `LLONTOP ZAPATA NELSON ENRIQUE` → dos y dos.
 *
 * Es una conjetura, no una regla: con tres apellidos o un nombre compuesto
 * sale mal. Sirve para ahorrarle tipeo a quien carga la ficha —se ofrece el
 * corte y él lo corrige—, nunca para decidir sola lo que se guarda.
 */
export function partirNombreCompleto(completo: string): NombreLegal {
  const partes = palabras(completo)
  if (partes.length < 2) return { apellidos: completo.trim(), nombres: '' }
  if (partes.length === 2) return { apellidos: partes[0], nombres: partes[1] }
  if (partes.length === 3) return { apellidos: partes.slice(0, 2).join(' '), nombres: partes[2] }
  return { apellidos: partes.slice(0, 2).join(' '), nombres: partes.slice(2).join(' ') }
}
