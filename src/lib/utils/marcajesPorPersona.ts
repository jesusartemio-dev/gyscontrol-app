/**
 * Agrupa los marcajes de una asistencia en una fila por persona.
 *
 * La lista cruda es un marcaje por fila, así que quien entró y salió aparecía
 * dos veces y quien solo entró aparecía igual que quien ya se fue. Mirando esa
 * lista no se puede responder la única pregunta que importa en obra: ¿quién
 * está dentro y a qué hora llegó cada uno?
 *
 * Se toma el PRIMER ingreso y la ÚLTIMA salida del día: si alguien re-marca
 * porque el QR falló, la jornada sigue siendo de la primera entrada a la
 * última salida.
 */

export interface MarcajeBase {
  id: string
  userId: string
  tipo: string
  fechaHora: string
  estado: string
  minutosTarde: number
  dentroGeofence: boolean
  distanciaMetros: number | null
  user: { id: string; name: string | null; email: string }
}

export interface PersonaMarcada<T extends MarcajeBase> {
  userId: string
  nombre: string
  ingreso: T | null
  salida: T | null
  /** Marcajes que no son ni el primer ingreso ni la última salida (re-marcajes). */
  repetidos: T[]
  /** Entró y todavía no registra salida. */
  dentro: boolean
  /** Solo registra salida: marcó en la asistencia equivocada, o le falta el ingreso. */
  soloSalida: boolean
}

export function agruparPorPersona<T extends MarcajeBase>(marcajes: T[]): PersonaMarcada<T>[] {
  const porPersona = new Map<string, T[]>()
  for (const m of marcajes) {
    const lista = porPersona.get(m.userId)
    if (lista) lista.push(m)
    else porPersona.set(m.userId, [m])
  }

  const filas: PersonaMarcada<T>[] = []
  for (const [userId, suyos] of porPersona) {
    const enOrden = [...suyos].sort(
      (a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime(),
    )
    const ingresos = enOrden.filter(m => m.tipo === 'ingreso')
    const salidas = enOrden.filter(m => m.tipo === 'salida')
    const ingreso = ingresos[0] ?? null
    const salida = salidas[salidas.length - 1] ?? null
    const usados = new Set([ingreso?.id, salida?.id])
    const primero = enOrden[0]
    filas.push({
      userId,
      nombre: primero.user.name || primero.user.email,
      ingreso,
      salida,
      repetidos: enOrden.filter(m => !usados.has(m.id)),
      dentro: !!ingreso && !salida,
      soloSalida: !ingreso && !!salida,
    })
  }

  // Quien sigue dentro primero — es lo que el supervisor necesita ver de un
  // vistazo antes de cerrar. Luego por hora de llegada.
  return filas.sort((a, b) => {
    if (a.dentro !== b.dentro) return a.dentro ? -1 : 1
    const ta = new Date(a.ingreso?.fechaHora ?? a.salida!.fechaHora).getTime()
    const tb = new Date(b.ingreso?.fechaHora ?? b.salida!.fechaHora).getTime()
    return ta - tb
  })
}

/** Hora en el reloj de obra (Lima), que es la que el supervisor tiene en la muñeca. */
export function horaLima(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-PE', {
    hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima',
  })
}

/**
 * Lo que esta persona lleva en obra: de su ingreso a su salida, o a la hora
 * actual si todavía no ha salido.
 *
 * Es el dato con el que se arma el reporte de dinero del día, así que el que
 * sigue abierto se marca como tal (`enCurso`) en vez de pasar por cerrado.
 * Devuelve null cuando no hay ingreso: sin hora de llegada no hay jornada que
 * medir, y estimarla sería inventar si esa persona llegó tarde o no.
 */
export function duracion<T extends MarcajeBase>(
  f: PersonaMarcada<T>,
  ahora: Date = new Date(),
): { texto: string; minutos: number; enCurso: boolean } | null {
  if (!f.ingreso) return null
  const desde = new Date(f.ingreso.fechaHora).getTime()
  const hasta = f.salida ? new Date(f.salida.fechaHora).getTime() : ahora.getTime()
  const minutos = Math.max(0, Math.round((hasta - desde) / 60000))
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return {
    texto: h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`,
    minutos,
    enCurso: !f.salida,
  }
}
