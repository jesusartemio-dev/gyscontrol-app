/**
 * Los rangos de fecha que seguridad usa de verdad.
 *
 * El consumo de EPP se cierra por mes: el reporte que se le manda a Nexa tiene
 * una hoja por mes, y lo normal es mirar el mes recién cerrado, no "los
 * últimos 30 días". Por eso el atajo principal es el mes pasado completo, con
 * su nombre escrito, y no un desplazamiento en días.
 */

export interface RangoRapido {
  clave: string
  label: string
  /** `YYYY-MM-DD`, en hora local. */
  desde: string
  hasta: string
}

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

/**
 * `YYYY-MM-DD` en hora local y no en UTC: `toISOString()` sobre un
 * `new Date(2026, 11, 1)` devuelve el día anterior en cualquier zona al este
 * de Greenwich, y el filtro se comería el primer día del mes.
 */
export const diaIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** El día 0 del mes siguiente es el último del mes pedido, bisiestos incluidos. */
const finDeMes = (anio: number, mes: number) => new Date(anio, mes + 1, 0)

export function rangosRapidos(hoy: Date = new Date()): RangoRapido[] {
  const anio = hoy.getFullYear()
  const mes = hoy.getMonth()
  const pasado = new Date(anio, mes - 1, 1)

  return [
    {
      clave: 'mesPasado',
      // Con el nombre del mes: es como lo pide el área («todo noviembre»). El
      // año solo se escribe cuando no es el actual, que es el caso de enero.
      label: MESES[pasado.getMonth()] + (pasado.getFullYear() === anio ? '' : ` ${pasado.getFullYear()}`),
      desde: diaIso(pasado),
      hasta: diaIso(finDeMes(pasado.getFullYear(), pasado.getMonth())),
    },
    {
      clave: 'esteMes',
      label: `${MESES[mes]} (en curso)`,
      desde: diaIso(new Date(anio, mes, 1)),
      hasta: diaIso(hoy),
    },
    {
      clave: 'trimestre',
      label: 'Últimos 3 meses',
      desde: diaIso(new Date(anio, mes - 2, 1)),
      hasta: diaIso(hoy),
    },
    {
      clave: 'esteAnio',
      label: `${anio}`,
      desde: diaIso(new Date(anio, 0, 1)),
      hasta: diaIso(hoy),
    },
    {
      clave: 'anioPasado',
      label: `${anio - 1}`,
      desde: diaIso(new Date(anio - 1, 0, 1)),
      hasta: diaIso(new Date(anio - 1, 11, 31)),
    },
  ]
}
