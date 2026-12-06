import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Normaliza un string para búsqueda: sin tildes, minúsculas. Ej: "UNIÓN" → "union" */
export function normalizeStr(s: string | null | undefined): string {
  if (!s) return ''
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/** Deja solo letras y dígitos. Ej: "UT 4-PE" → "ut4pe", "3/4\"" → "34" */
export function aplanarBusqueda(s: string | null | undefined): string {
  return normalizeStr(s).replace(/[^a-z0-9]+/g, '')
}

/**
 * ¿El texto contiene lo que se escribió en el buscador? Compara sin tildes,
 * sin mayúsculas y **sin separadores**, así que "UT4", "UT 4" y "ut-4"
 * encuentran lo mismo.
 *
 * Lo de los separadores no es un capricho: las designaciones de tipo del
 * fabricante llevan espacios, guiones y barras donde nadie se acuerda
 * (UT 4, FBS 10-6, QUINT-PS/1AC/24DC/10, D-UTTB 2,5/4), y con coincidencia
 * literal un solo espacio de diferencia dejaba el ítem invisible.
 *
 * Es un superconjunto de la coincidencia literal: todo lo que encontraba
 * antes lo sigue encontrando.
 */
export function coincideBusqueda(texto: string, termino: string): boolean {
  const t = termino.trim()
  if (!t) return true
  return aplanarBusqueda(texto).includes(aplanarBusqueda(t))
}

/** ¿`q` es el principio de lo que dicen los tokens a partir de `i`, pegados? */
function empiezaEnPalabra(tokens: string[], i: number, q: string): boolean {
  let p = 0
  for (let t = i; t < tokens.length && p < q.length; t++) {
    const tok = tokens[t]
    // Si lo que falta de `q` cabe dentro de este token, basta con que sea su
    // principio: así "clip" encuentra "CLIPFIX".
    if (q.length - p < tok.length) return tok.startsWith(q.slice(p))
    if (!q.startsWith(tok, p)) return false
    p += tok.length
  }
  return p === q.length
}

/**
 * Qué tan bien responde un ítem a lo que se buscó, para ordenar los
 * resultados. 0 = no coincide; cuanto más alto, más arriba va.
 *
 * Hace falta porque la coincidencia es por subcadena y eso mete ruido a
 * mitad de palabra: buscando "UT 4", una "ABRAZADERA ST*RUT 4*"" coincide y
 * empujaba al borne UT 4 hasta el octavo puesto. Acá sigue apareciendo, pero
 * al final.
 */
export function relevanciaBusqueda(codigo: string, texto: string, termino: string): number {
  const q = aplanarBusqueda(termino)
  if (!q) return 1
  const cod = aplanarBusqueda(codigo)
  if (cod === q) return 100
  if (cod.startsWith(q)) return 90
  // La designación de tipo es exactamente lo buscado: "UT 4" tiene que ganarle
  // a "UT 4-PE" y a "UT 4-HESI (5X20)", que también empiezan igual.
  if (aplanarBusqueda(texto.split(' — ')[0]) === q) return 85
  const tokens = normalizeStr(texto).split(/[^a-z0-9]+/).filter(Boolean)
  // La descripción arranca con la designación de tipo: "UT 4 — Borne de paso…"
  if (empiezaEnPalabra(tokens, 0, q)) return 80
  for (let i = 1; i < tokens.length; i++) {
    if (empiezaEnPalabra(tokens, i, q)) return 60
  }
  return aplanarBusqueda(`${codigo} ${texto}`).includes(q) ? 20 : 0
}

// 📅 Date formatting utilities
export const formatDate = (date: Date | string): string => {
  const dateObj = typeof date === 'string' ? new Date(date) : date

  // For date-only values stored as UTC, extract date components directly to avoid timezone issues
  const year = dateObj.getUTCFullYear()
  const month = dateObj.getUTCMonth()
  const day = dateObj.getUTCDate()

  // Create a new date in UTC with the extracted components
  const utcDate = new Date(Date.UTC(year, month, day))

  return new Intl.DateTimeFormat('es-PE', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC'
  }).format(utcDate)
}

/**
 * El nombre para una celda de tabla: primera palabra e inicial de la segunda.
 * "BENJAMIN AMESQUITA" → "BENJAMIN A."
 *
 * Se toma la segunda palabra y no la última porque acá el apellido que
 * identifica es el paterno: "JESUS MAMANI QUISPE" es "JESUS M.", no "JESUS Q.".
 * Un nombre de una sola palabra se deja entero.
 */
export const abreviarNombre = (nombre?: string | null): string => {
  const partes = (nombre ?? '').trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '—'
  if (partes.length === 1) return partes[0]
  return `${partes[0]} ${partes[1][0].toUpperCase()}.`
}

/** Zona horaria de la operación. Todo lo que lleva hora se muestra en esta. */
export const ZONA_HORARIA = 'America/Lima'

/**
 * Para instantes reales (`createdAt`, la fecha de un evento del historial), a
 * diferencia de `formatDate`, que es para campos de solo fecha.
 *
 * `formatDate` lee los componentes UTC a propósito: así una `fechaNecesaria`
 * guardada como medianoche UTC se muestra el día que se eligió. Pero aplicada a
 * un instante corre el día: un pedido hecho a las 8:54 p.m. de Lima es 01:54
 * UTC del día siguiente, y el historial lo mostraba con la fecha de mañana.
 */
export const formatFechaHora = (date: Date | string, conHora = true): string => {
  const d = typeof date === 'string' ? new Date(date) : date
  if (Number.isNaN(d.getTime())) return '—'
  return new Intl.DateTimeFormat('es-PE', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(conHora ? { hour: '2-digit', minute: '2-digit' } : {}),
    timeZone: ZONA_HORARIA,
  }).format(d)
}

/** El día de hoy en Lima, guardado como medianoche UTC igual que los selectores de fecha. */
export const hoyComoFechaSola = (): Date => {
  const partes = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: ZONA_HORARIA,
  }).format(new Date())
  return new Date(`${partes}T00:00:00.000Z`)
}

// 📅 Date parsing utilities for date-only values (timezone-safe)
export const parseDateOnly = (dateString: string): Date => {
  // For date-only strings like "2025-10-15", append UTC time to avoid timezone conversion
  return new Date(dateString + 'T00:00:00.000Z')
}

//  Currency formatting utilities
export const formatCurrency = (amount: number, currency: string = 'USD'): string => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2
  }).format(amount)
}

// 📊 Percentage formatting utilities
export const formatPercentage = (value: number): string => {
  return new Intl.NumberFormat('es-PE', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }).format(value / 100)
}

// 🌐 URL utilities for server-side requests
export const getBaseUrl = (): string => {
  // En el servidor, necesitamos una URL absoluta
  if (typeof window === 'undefined') {
    // En producción, usar NEXTAUTH_URL. Si no existe, error crítico
    const nextAuthUrl = process.env.NEXTAUTH_URL
    if (!nextAuthUrl) {
      throw new Error('NEXTAUTH_URL environment variable is required for server-side API calls')
    }
    return nextAuthUrl
  }
  // En el cliente, usar URL relativa
  return ''
}

// ✅ Función mejorada que maneja URLs correctamente en cliente y servidor
export const buildApiUrl = (path: string): string => {
  // En el cliente, siempre usar URLs relativas para evitar problemas de puerto
  if (typeof window !== 'undefined') {
    return path
  }
  // En el servidor, SIEMPRE usar URL absoluta para evitar errores de parsing
  const baseUrl = getBaseUrl()
  return `${baseUrl}${path}`
}

// 📅 Re-export date utilities
export { formatDateRelative, formatearFecha } from './utils/fechas'

// 💰 Alias para compatibilidad
export const formatearMoneda = formatCurrency

// ⏰ Time formatting utilities
export const formatearHoras = (horas: number): string => {
  if (horas < 1) {
    return `${Math.round(horas * 60)}min`
  }
  const horasEnteras = Math.floor(horas)
  const minutos = Math.round((horas - horasEnteras) * 60)
  return minutos > 0 ? `${horasEnteras}h ${minutos}min` : `${horasEnteras}h`
}

// 📊 Percentage formatting with custom name
export const formatearPorcentaje = (value: number): string => {
  return new Intl.NumberFormat('es-PE', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }).format(value / 100)
}

// 🔢 Code generation utilities
export const generarCodigoFinanciero = (numero: number): string => {
  return `APR-${numero.toString().padStart(6, '0')}`
}
