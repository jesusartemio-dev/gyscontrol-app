import { diaIso, rangosRapidos } from '@/lib/epp/rangosFecha'

/** El rango por clave, para no depender del orden de los botones. */
const porClave = (hoy: Date) =>
  Object.fromEntries(rangosRapidos(hoy).map(r => [r.clave, r]))

describe('los rangos rápidos de EPP', () => {
  it('el mes pasado va del 1 al último día, con su nombre', () => {
    const r = porClave(new Date(2026, 11, 3))['mesPasado']
    expect(r.label).toBe('Noviembre')
    expect(r.desde).toBe('2026-11-01')
    expect(r.hasta).toBe('2026-11-30')
  })

  it('en enero el mes pasado es diciembre del año anterior, y lo dice', () => {
    const r = porClave(new Date(2027, 0, 8))['mesPasado']
    expect(r.label).toBe('Diciembre 2026')
    expect(r.desde).toBe('2026-12-01')
    expect(r.hasta).toBe('2026-12-31')
  })

  it('cierra febrero bisiesto en 29', () => {
    const r = porClave(new Date(2028, 2, 15))['mesPasado']
    expect(r.hasta).toBe('2028-02-29')
  })

  it('cierra febrero normal en 28', () => {
    const r = porClave(new Date(2027, 2, 15))['mesPasado']
    expect(r.hasta).toBe('2027-02-28')
  })

  it('el mes en curso llega hasta hoy y no hasta fin de mes', () => {
    const r = porClave(new Date(2026, 11, 3))['esteMes']
    expect(r.desde).toBe('2026-12-01')
    expect(r.hasta).toBe('2026-12-03')
  })

  it('los últimos 3 meses arrancan el 1 del antepenúltimo, cruzando el año', () => {
    const r = porClave(new Date(2027, 0, 20))['trimestre']
    expect(r.desde).toBe('2026-11-01')
    expect(r.hasta).toBe('2027-01-20')
  })

  it('el año pasado es el año completo', () => {
    const r = porClave(new Date(2026, 11, 3))['anioPasado']
    expect(r.label).toBe('2025')
    expect(r.desde).toBe('2025-01-01')
    expect(r.hasta).toBe('2025-12-31')
  })

  it('la fecha se escribe en hora local: el 1 de mes no se corre al día anterior', () => {
    // Con toISOString() esto daría 2026-11-30 en cualquier zona al este de
    // Greenwich, y el filtro se comería el primer día del mes.
    expect(diaIso(new Date(2026, 11, 1))).toBe('2026-12-01')
    expect(diaIso(new Date(2026, 0, 1))).toBe('2026-01-01')
  })
})
