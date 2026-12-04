import { diaIso, rangosRapidos } from '@/lib/utils/rangosFecha'

/** El rango por clave, para no depender del orden de los botones. */
const porClave = (hoy: Date, semanas = false) =>
  Object.fromEntries(rangosRapidos(hoy, { semanas }).map(r => [r.clave, r]))

describe('los rangos rápidos de fecha', () => {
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

  it('el mes de antes del pasado va completo y cruza el año con su año escrito', () => {
    const r = porClave(new Date(2027, 0, 20))['mesAnterior2']
    expect(r.label).toBe('Noviembre 2026')
    expect(r.desde).toBe('2026-11-01')
    expect(r.hasta).toBe('2026-11-30')
  })

  it('sin pedir semanas no salen los atajos semanales', () => {
    expect(porClave(new Date(2026, 11, 3))).not.toHaveProperty('semanaPasada')
    expect(porClave(new Date(2026, 11, 3))).not.toHaveProperty('estaSemana')
  })

  it('la semana pasada va de lunes a domingo', () => {
    // jueves 3 de diciembre de 2026 → semana en curso desde el lunes 30 de nov.
    const r = porClave(new Date(2026, 11, 3), true)['semanaPasada']
    expect(r.desde).toBe('2026-11-23')
    expect(r.hasta).toBe('2026-11-29')
  })

  it('en domingo la semana en curso sigue siendo la que empezó el lunes', () => {
    // El domingo pertenece a la semana que termina, no a la que empieza.
    const r = porClave(new Date(2026, 11, 6), true)['estaSemana']
    expect(r.desde).toBe('2026-11-30')
    expect(r.hasta).toBe('2026-12-06')
  })

  it('la semana en curso llega hasta hoy y no hasta el domingo futuro', () => {
    const r = porClave(new Date(2026, 11, 3), true)['estaSemana']
    expect(r.desde).toBe('2026-11-30')
    expect(r.hasta).toBe('2026-12-03')
  })

  it('en lunes la semana en curso es ese mismo día', () => {
    const r = porClave(new Date(2026, 11, 7), true)['estaSemana']
    expect(r.desde).toBe('2026-12-07')
    expect(r.hasta).toBe('2026-12-07')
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
