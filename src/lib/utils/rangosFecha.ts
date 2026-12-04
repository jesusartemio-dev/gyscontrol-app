/**
 * Los rangos de fecha que el área usa de verdad, para los filtros de la
 * aplicación.
 *
 * El trabajo se cierra por periodo y no por "los últimos 30 días": el consumo
 * de EPP se le manda a Nexa con una hoja por mes, y las evidencias de campo se
 * revisan por semana. Por eso los atajos son periodos cerrados con su nombre
 * escrito —«Noviembre», «Semana pasada»— y no desplazamientos en días, que
 * obligan a calcular de cabeza qué se está viendo.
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

/** El lunes de la semana de `d`. La semana laboral acá empieza en lunes. */
function lunesDe(d: Date): Date {
  const dia = d.getDay() // 0 = domingo
  const retroceso = dia === 0 ? 6 : dia - 1
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - retroceso)
}

const sumarDias = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

export interface OpcionesRangos {
  /**
   * Agrega «Esta semana» y «Semana pasada» al principio. Sirve donde el
   * trabajo se mira por semana —las evidencias de campo, los reportes
   * semanales— y estorba donde el periodo es el mes, como el consumo de EPP.
   */
  semanas?: boolean
}

export function rangosRapidos(
  hoy: Date = new Date(),
  { semanas = false }: OpcionesRangos = {},
): RangoRapido[] {
  const anio = hoy.getFullYear()
  const mes = hoy.getMonth()
  const pasado = new Date(anio, mes - 1, 1)
  const anterior2 = new Date(anio, mes - 2, 1)

  const estaSemana = lunesDe(hoy)
  const semanaPasada = sumarDias(estaSemana, -7)

  const porSemana: RangoRapido[] = semanas
    ? [
        {
          clave: 'semanaPasada',
          label: 'Semana pasada',
          desde: diaIso(semanaPasada),
          hasta: diaIso(sumarDias(semanaPasada, 6)),
        },
        {
          clave: 'estaSemana',
          label: 'Esta semana',
          desde: diaIso(estaSemana),
          // Hasta hoy y no hasta el domingo: el futuro no tiene registros y
          // deja el filtro diciendo un rango que no existe todavía.
          hasta: diaIso(hoy),
        },
      ]
    : []

  return [
    ...porSemana,
    {
      clave: 'mesPasado',
      // Con el nombre del mes: es como lo pide el área («todo noviembre»). El
      // año solo se escribe cuando no es el actual, que es el caso de enero.
      label: MESES[pasado.getMonth()] + (pasado.getFullYear() === anio ? '' : ` ${pasado.getFullYear()}`),
      desde: diaIso(pasado),
      hasta: diaIso(finDeMes(pasado.getFullYear(), pasado.getMonth())),
    },
    {
      // El de antes del pasado, también por su nombre: en enero y febrero hay
      // que mirar atrás para cerrar lo del año anterior.
      clave: 'mesAnterior2',
      label: MESES[anterior2.getMonth()] + (anterior2.getFullYear() === anio ? '' : ` ${anterior2.getFullYear()}`),
      desde: diaIso(anterior2),
      hasta: diaIso(finDeMes(anterior2.getFullYear(), anterior2.getMonth())),
    },
    {
      clave: 'esteMes',
      label: `${MESES[mes]} (en curso)`,
      desde: diaIso(new Date(anio, mes, 1)),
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
