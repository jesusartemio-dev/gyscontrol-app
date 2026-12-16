// ===================================================
// CRON: Cierre automático de asistencia
// Ejecuta diariamente a las 04:59 UTC (23:59 Lima)
// Busca ingresos del día sin salida correspondiente y les
// registra una salida a la hora en que salió su cuadrilla
// (mediana de las salidas reales de esa misma asistencia).
// Si nadie más marcó, cae a la hora oficial de la ubicación.
// ===================================================

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { calcularFechaEsperada } from '@/lib/services/asistencia'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization')
  const expectedSecret = process.env.CRON_SECRET
  if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Rango del día en hora Lima
  const ahora = new Date()
  const fechaLima = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora)
  const inicioDiaLima = new Date(`${fechaLima}T00:00:00-05:00`)
  const finDiaLima = new Date(`${fechaLima}T23:59:59-05:00`)

  // Se barren también los días anteriores, no solo hoy.
  //
  // Mirando solo el día en que corre, una asistencia que quedaba incompleta ya
  // no se recuperaba nunca: al día siguiente sus ingresos caían fuera del rango
  // y se quedaba abierta para siempre. Así se acumularon trece desde abril, que
  // le seguían saliendo al trabajador al ir a marcar. La ventana cubre vacaciones
  // y feriados largos sin recorrer toda la historia en cada corrida.
  const DIAS_ATRAS = 30
  const inicioVentana = new Date(inicioDiaLima.getTime() - DIAS_ATRAS * 24 * 60 * 60 * 1000)

  try {
    // Ingresos del día
    const ingresos = await prisma.asistencia.findMany({
      where: {
        tipo: 'ingreso',
        OR: [
          // Asistencias de campo que siguen abiertas: aquí sí hace falta mirar
          // atrás, porque son las que se quedaban colgadas para siempre. Lo ya
          // cerrado no se vuelve a tocar.
          {
            jornadaAsistencia: { activa: true },
            fechaHora: { gte: inicioVentana, lte: finDiaLima },
          },
          // Marcajes sueltos de oficina: no hay sesión que se quede abierta, así
          // que se siguen cerrando solo los de hoy, como hasta ahora.
          {
            jornadaAsistenciaId: null,
            fechaHora: { gte: inicioDiaLima, lte: finDiaLima },
          },
        ],
      },
      include: {
        ubicacion: true,
        jornadaAsistencia: true,
        dispositivo: true,
      },
    })

    // Salidas del día, agrupadas POR SESIÓN de asistencia.
    //
    // Antes era un único Set de userId para todo el día: si alguien tenía dos
    // sesiones abiertas en la misma sede (pasa cuando dos supervisores abren
    // cada uno la suya) y marcaba salida en una, el cron lo daba por cerrado y
    // la otra se quedaba con el ingreso colgando para siempre.
    const salidas = await prisma.asistencia.findMany({
      where: {
        tipo: 'salida',
        fechaHora: { gte: inicioVentana, lte: finDiaLima },
      },
      select: { userId: true, jornadaAsistenciaId: true, fechaHora: true, banderas: true },
    })
    const SIN_JORNADA = '__sin_jornada__'

    // Todo se agrupa por asistencia Y día. Al barrer 30 días hacia atrás, una
    // misma asistencia puede abarcar varias fechas (turno noche que sigue al día
    // siguiente); sin el día en la clave, las salidas de un día contarían como
    // si fueran del otro.
    const diaDe = (d: Date) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(d)
    const clave = (jornadaId: string | null, fecha: Date) =>
      `${jornadaId ?? SIN_JORNADA}|${diaDe(fecha)}`

    const salidasPorJornada = new Map<string, Set<string>>()
    for (const s of salidas) {
      const k = clave(s.jornadaAsistenciaId, s.fechaHora)
      if (!salidasPorJornada.has(k)) salidasPorJornada.set(k, new Set())
      salidasPorJornada.get(k)!.add(s.userId)
    }

    // A qué hora se fue realmente la cuadrilla, cada día.
    //
    // Antes se usaba la hora oficial de la sede. Eso le borra el sobretiempo a
    // quien no marcó: si el equipo trabajó hasta las 21:00, ponerle salida a las
    // 18:00 le quita tres horas que sí estuvo. Las salidas de sus compañeros son
    // la mejor evidencia que hay de cuándo terminó el trabajo ese día.
    //
    // Mediana y no la última: así ni el que se fue antes por una emergencia ni el
    // que se quedó una hora más arrastran la hora de todos los demás. Solo cuentan
    // las salidas que marcó una persona — las que puso este mismo cron otro día no
    // son evidencia de nada.
    const horaDeSalidaReal = new Map<string, Date>()
    for (const [k, lista] of agruparSalidasReales(salidas, clave)) {
      const ordenadas = lista.map(d => d.getTime()).sort((a, b) => a - b)
      horaDeSalidaReal.set(k, new Date(ordenadas[Math.floor(ordenadas.length / 2)]))
    }

    // Una salida por persona y día, no una por ingreso.
    //
    // Hay quien toca "Ingreso" cuando se va. Le quedan dos ingresos y ninguna
    // salida, y el cron recorría los ingresos sueltos: le creaba DOS salidas
    // idénticas, inflando sus horas del día. Nos quedamos con el primer ingreso,
    // que es el real; el de la tarde es la salida mal marcada.
    const porPersona = new Map<string, (typeof ingresos)[number]>()
    const ingresosPorPersona = new Map<string, Date[]>()
    for (const i of ingresos) {
      const k = `${clave(i.jornadaAsistenciaId, i.fechaHora)}|${i.userId}`
      const todos = ingresosPorPersona.get(k)
      if (todos) todos.push(i.fechaHora)
      else ingresosPorPersona.set(k, [i.fechaHora])
      if (salidasPorJornada.get(clave(i.jornadaAsistenciaId, i.fechaHora))?.has(i.userId)) continue
      const previo = porPersona.get(k)
      if (!previo || i.fechaHora < previo.fechaHora) porPersona.set(k, i)
    }
    for (const lista of ingresosPorPersona.values()) {
      lista.sort((a, b) => a.getTime() - b.getTime())
    }
    const pendientes = [...porPersona.values()]

    const cerradas: string[] = []
    const errores: { userId: string; error: string }[] = []

    for (const ingreso of pendientes) {
      try {
        // Calcular fechaEsperada de salida
        const jornadaOverride = ingreso.jornadaAsistencia
          ? {
              horaIngresoOverride: ingreso.jornadaAsistencia.horaIngresoOverride,
              horaSalidaOverride: ingreso.jornadaAsistencia.horaSalidaOverride,
            }
          : null
        let fechaEsperada = await calcularFechaEsperada(
          ahora,
          'salida',
          ingreso.ubicacion,
          'empresa',
          'default',
          jornadaOverride,
        )

        // Turno nocturno: si la salida esperada cae antes del ingreso real, es del día siguiente
        // (ej. ingreso 19:00 lunes → salida override 07:00 → calcularFechaEsperada devuelve 07:00 lunes)
        if (fechaEsperada <= ingreso.fechaHora) {
          fechaEsperada = new Date(fechaEsperada.getTime() + 24 * 60 * 60 * 1000)
        }

        // El trabajador aún está en turno — no auto-cerrar
        if (fechaEsperada > ahora) {
          continue
        }

        // De dónde sale la hora, en orden de qué tan directa es la evidencia:
        //
        // 1. Su propio segundo ingreso del día. Quien toca "Ingreso" al irse deja
        //    la hora exacta en que se fue, solo con el tipo equivocado. Es el dato
        //    más fiable que hay de esta persona, mejor que cualquier promedio.
        // 2. La salida de su cuadrilla, que es cuando terminó el trabajo ese día.
        // 3. La hora oficial de la sede, si no hay nada más.
        const suyos = ingresosPorPersona.get(
          `${clave(ingreso.jornadaAsistenciaId, ingreso.fechaHora)}|${ingreso.userId}`,
        )
        const MIN_SEPARACION_MS = 4 * 60 * 60 * 1000
        const marcoAlIrse = suyos?.find(
          f => f.getTime() - ingreso.fechaHora.getTime() >= MIN_SEPARACION_MS,
        )
        const deLaCuadrilla = horaDeSalidaReal.get(clave(ingreso.jornadaAsistenciaId, ingreso.fechaHora))
        const usaCuadrilla = !marcoAlIrse && !!deLaCuadrilla && deLaCuadrilla > ingreso.fechaHora
        const fechaHora = marcoAlIrse ?? (usaCuadrilla ? deLaCuadrilla! : fechaEsperada)

        await prisma.asistencia.create({
          data: {
            userId: ingreso.userId,
            empleadoId: ingreso.empleadoId,
            ubicacionId: ingreso.ubicacionId,
            jornadaAsistenciaId: ingreso.jornadaAsistenciaId,
            tipo: 'salida',
            fechaHora,
            // Lo que debía durar el turno según el horario, independiente de la
            // hora que se le asigna: así el sobretiempo sigue siendo visible.
            fechaEsperada,
            minutosTarde: 0,
            dentroGeofence: true,
            metodoMarcaje: 'manual_supervisor',
            dispositivoId: ingreso.dispositivoId,
            dispositivoEraNuevo: false,
            estado: 'a_tiempo',
            observacion: marcoAlIrse
              ? 'Cierre automático: al irse tocó "Ingreso" en vez de "Salida". Se usa la hora de ese marcaje, que es la hora real en que se retiró.'
              : usaCuadrilla
                ? 'Cierre automático: no marcó salida. Hora tomada de la salida de su cuadrilla (mediana), que es cuando terminó el trabajo ese día.'
                : 'Cierre automático: no marcó salida y nadie más marcó en esta asistencia. Hora oficial de la sede.',
            banderas: marcoAlIrse
              ? ['auto_cierre', 'ingreso_mal_marcado']
              : usaCuadrilla
                ? ['auto_cierre', 'hora_de_cuadrilla']
                : ['auto_cierre'],
          },
        })
        cerradas.push(ingreso.userId)
      } catch (e: any) {
        errores.push({ userId: ingreso.userId, error: e.message })
      }
    }

    // Cerrar las sesiones de asistencia (el QR) en las que ya todos salieron.
    //
    // La sesión sólo se cerraba si el supervisor apretaba "Cerrar" en la
    // pantalla del QR, y casi nadie lo hace: para él el día terminó cuando
    // cerró la jornada de campo — que además puede cerrarse 2 o 3 días
    // después, cuando llena los avances. El resultado eran sesiones abiertas
    // meses, que le seguían apareciendo al trabajador en /mi-trabajo/marcar y
    // hacían que marcara en la sesión equivocada.
    //
    // Sólo se cierran las completas. Una sesión donde alguien no marcó salida
    // se deja abierta a propósito: el supervisor tiene que entrar y registrar
    // esa salida a mano, y si la cerramos nosotros deja de verla.
    const sesionesCerradas = await cerrarSesionesCompletas()

    return NextResponse.json({
      ok: true,
      fecha: fechaLima,
      revisados: ingresos.length,
      yaTenianSalida: ingresos.length - pendientes.length,
      cerradasAutomaticamente: cerradas.length,
      sesionesCerradas,
      errores,
    })
  } catch (error: any) {
    console.error('[cerrar-asistencia] error', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

/**
 * Salidas marcadas por una persona, agrupadas por asistencia. Deja fuera las que
 * creó este mismo cron: si las contáramos, un día sin nadie que marque arrastraría
 * la hora oficial al día siguiente como si fuera evidencia.
 */
function agruparSalidasReales(
  salidas: Array<{ jornadaAsistenciaId: string | null; fechaHora: Date; banderas: string[] }>,
  clave: (jornadaId: string | null, fecha: Date) => string,
): Map<string, Date[]> {
  const porJornada = new Map<string, Date[]>()
  for (const s of salidas) {
    if (s.banderas?.includes('auto_cierre')) continue
    const k = clave(s.jornadaAsistenciaId, s.fechaHora)
    const lista = porJornada.get(k)
    if (lista) lista.push(s.fechaHora)
    else porJornada.set(k, [s.fechaHora])
  }
  return porJornada
}

/**
 * Cierra toda sesión de asistencia activa en la que cada persona con ingreso
 * tenga ya su salida. Devuelve cuántas cerró.
 *
 * Mira todas las activas, no sólo las de hoy: las que se acumularon antes de
 * que esto existiera también se limpian en la primera corrida.
 */
async function cerrarSesionesCompletas(): Promise<number> {
  const activas = await prisma.jornadaAsistencia.findMany({
    where: { activa: true },
    select: {
      id: true,
      asistencias: { select: { userId: true, tipo: true } },
    },
  })

  const completas = activas
    .filter(j => {
      const conIngreso = new Set(
        j.asistencias.filter(a => a.tipo === 'ingreso').map(a => a.userId),
      )
      // Sin ingresos no hay nada que cerrar; se abrió y nadie la usó.
      if (conIngreso.size === 0) return false
      const conSalida = new Set(
        j.asistencias.filter(a => a.tipo === 'salida').map(a => a.userId),
      )
      return [...conIngreso].every(u => conSalida.has(u))
    })
    .map(j => j.id)

  if (completas.length === 0) return 0

  const { count } = await prisma.jornadaAsistencia.updateMany({
    where: { id: { in: completas }, activa: true },
    data: { activa: false, cerradaEn: new Date() },
  })
  return count
}
