/**
 * El catálogo de áreas de Cajamarquilla. Cada código sale impreso en todos
 * los documentos del proyecto, así que se verifica contra los códigos reales
 * que ya se emitieron.
 */
import {
  AREAS_NEXA, PLANTAS_NEXA, areaNexaPorCodigo, describirAreaNexa, normalizarAreaNexa,
} from '@/lib/documentos/areasNexa'

describe('catálogo', () => {
  it('no tiene códigos repetidos', () => {
    const codigos = AREAS_NEXA.map(a => a.codigo)
    expect(new Set(codigos).size).toBe(codigos.length)
  })

  it('todos los códigos son de 4 dígitos', () => {
    for (const a of AREAS_NEXA) expect(a.codigo).toMatch(/^\d{4}$/)
  })

  it('agrupa por planta sin repetir ni perder ninguna', () => {
    expect(PLANTAS_NEXA).toContain('HIDROMETALURGIA')
    expect(PLANTAS_NEXA).toContain('ELECTRÓLISIS')
    expect(new Set(PLANTAS_NEXA).size).toBe(PLANTAS_NEXA.length)
    const sumadas = PLANTAS_NEXA.reduce((n, p) => n + AREAS_NEXA.filter(a => a.area === p).length, 0)
    expect(sumadas).toBe(AREAS_NEXA.length)
  })

  it('cada planta ocupa un solo tramo, para que el selector no la parta', () => {
    const orden = AREAS_NEXA.map(a => a.area)
    const tramos = orden.filter((p, i) => p !== orden[i - 1])
    expect(new Set(tramos).size).toBe(tramos.length)
  })
})

describe('describirAreaNexa', () => {
  it('nombra las áreas de los proyectos reales', () => {
    // CJM50 — «OVERHAUL DE TORRE DE ENFRIAMIENTO SECC. 75»: los dos últimos
    // dígitos del código son la sección que da nombre al proyecto.
    expect(describirAreaNexa('0375')).toBe('ELECTRÓLISIS · Casa de celdas 3 (320K)')
    // CJM52 — «NUEVA TRONCAL DE RED ETHERNET EN HIDROMETALURGIA»
    expect(describirAreaNexa('0240')).toBe('HIDROMETALURGIA · Lixiviación (pozas de residuos)')
  })

  it('reconoce el área aunque esté guardada sin los ceros de delante', () => {
    expect(describirAreaNexa('240')).toBe(describirAreaNexa('0240'))
  })

  it('no inventa un nombre para un código que no está en el catálogo', () => {
    // CJM47 y CJM49 emitieron con 0050 y 0040, que Nexa no lista.
    expect(describirAreaNexa('0050')).toBeNull()
    expect(describirAreaNexa('0040')).toBeNull()
    expect(areaNexaPorCodigo('9999')).toBeNull()
    expect(describirAreaNexa(null)).toBeNull()
  })
})

describe('normalizarAreaNexa', () => {
  it('rellena hasta 4 dígitos', () => {
    expect(normalizarAreaNexa('50')).toBe('0050')
    expect(normalizarAreaNexa(' 240 ')).toBe('0240')
    expect(normalizarAreaNexa('0375')).toBe('0375')
  })

  it('deja igual lo que no son solo dígitos, en vez de estropearlo', () => {
    expect(normalizarAreaNexa('SECC. 75')).toBe('SECC. 75')
    expect(normalizarAreaNexa('')).toBe('')
  })
})
