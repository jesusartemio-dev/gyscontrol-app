import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import {
  calcularEstado,
  calcularFechaEsperada,
  determinarModoRemoto,
  obtenerSedeRemotaActiva,
  registrarMiembroJornadaCampo,
  upsertDispositivo,
} from '@/lib/services/asistencia'
import { formatearTardanza } from '@/lib/utils/formatTardanza'
import { haversineMetros } from '@/lib/utils/geofence'
import { parsearPayloadQr, validarQrDinamico, validarQrEstatico } from '@/lib/utils/qrTotp'
import type { MetodoMarcaje, TipoMarcaje } from '@prisma/client'

interface MarcarBody {
  qrPayload?: string
  /**
   * Marcaje dirigido a una asistencia de campo concreta, sin QR, validando el GPS
   * contra la sede de esa asistencia.
   *
   * Hace falta elegirla porque dos supervisores pueden tener asistencia abierta en
   * la misma sede el mismo día (el único es supervisor+sede+fecha): el servidor no
   * puede adivinar a cuál pertenece un marcaje por GPS. El QR sigue siendo la
   * evidencia fuerte — esto queda como `gps_directo`, no como `qr_supervisor`.
   */
  jornadaAsistenciaId?: string
  /** El trabajador confirmó que de verdad quiere un segundo ingreso. */
  confirmarIngresoRepetido?: boolean
  tipo: TipoMarcaje
  latitud?: number
  longitud?: number
  precisionGps?: number
  device: {
    fingerprint: string
    userAgent: string
    plataforma: string
    modelo: string | null
    resolucion: string
  }
  observacion?: string
  // Marcaje de visita externa (planta de cliente, obra no registrada, viaje,
  // tramite fuera de sede). Requiere GPS y un texto descriptivo del lugar.
  // Tambien se usa cuando el trabajador esta fuera de su sede oficial o sede
  // remota — describe donde esta realmente.
  visitaExterna?: {
    lugar: string
  }
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ message: 'No autorizado' }, { status: 401 })

  const userId = session.user.id
  const body = (await req.json()) as MarcarBody

  if (!body.tipo || !body.device?.fingerprint) {
    return NextResponse.json({ message: 'Datos incompletos' }, { status: 400 })
  }

  // Dedupe: si ya marcó el mismo tipo en los últimos 30 segundos, devolver el existente
  const hace30s = new Date(Date.now() - 30_000)
  const reciente = await prisma.asistencia.findFirst({
    where: { userId, tipo: body.tipo, fechaHora: { gte: hace30s } },
    orderBy: { fechaHora: 'desc' },
  })
  if (reciente) {
    const horaPrev = reciente.fechaHora.toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Lima',
    })
    return NextResponse.json({
      ok: true,
      asistencia: reciente,
      titulo: 'ℹ️ Ya registrado',
      mensaje: `Tu marcaje de ${body.tipo} ya fue registrado a las ${horaPrev}.`,
      lineas: [`Tu marcaje de ${body.tipo} ya fue registrado a las ${horaPrev}.`],
      hora: horaPrev,
    })
  }

  const { dispositivoId, eraNuevo } = await upsertDispositivo({
    userId,
    fingerprint: body.device.fingerprint,
    userAgent: body.device.userAgent,
    plataforma: body.device.plataforma,
    modelo: body.device.modelo,
    resolucion: body.device.resolucion,
  })

  // Determinar si el usuario está en modo remoto hoy
  const modoRemoto = await determinarModoRemoto(userId)

  let ubicacionId: string | null = null
  let jornadaAsistenciaId: string | null = null
  let jornadaOverride: { horaIngresoOverride: string | null; horaSalidaOverride: string | null } | null = null
  let metodoMarcaje: MetodoMarcaje = modoRemoto.esRemoto ? 'remoto' : 'gps_directo'

  // Si el usuario escanea un QR, prevalece sobre la modalidad remota.
  // Un remoto que va a oficina y escanea QR queda registrado como presencial
  // (el QR es evidencia física — mayor autoridad que la modalidad declarada).
  let qrOverrideRemoto = false
  if (body.qrPayload) {
    const parsed = parsearPayloadQr(body.qrPayload)
    if (!parsed) {
      return NextResponse.json({ message: 'Código QR inválido' }, { status: 400 })
    }

    if (parsed.tipo === 'estatico') {
      const ubiIdCandidato = parsed.payload.split('.')[0]
      const u = await prisma.ubicacion.findUnique({ where: { id: ubiIdCandidato } })
      if (!u || !u.activo) {
        return NextResponse.json({ message: 'Ubicación del QR no válida' }, { status: 400 })
      }
      const valido = validarQrEstatico(u.qrSecret, parsed.payload)
      if (!valido) {
        return NextResponse.json({ message: 'QR adulterado' }, { status: 400 })
      }
      ubicacionId = u.id
      metodoMarcaje = 'qr_estatico'
      if (modoRemoto.esRemoto) qrOverrideRemoto = true
    } else if (parsed.tipo === 'supervisor') {
      const [jornadaId, token] = parsed.payload.split('.')
      if (!jornadaId || !token) {
        return NextResponse.json({ message: 'QR supervisor inválido' }, { status: 400 })
      }
      const jornada = await prisma.jornadaAsistencia.findUnique({
        where: { id: jornadaId },
        include: { ubicacion: true },
      })
      if (!jornada || !jornada.activa) {
        return NextResponse.json({ message: 'Jornada no activa' }, { status: 400 })
      }
      if (!validarQrDinamico(jornada.qrSecret, jornada.id, token)) {
        return NextResponse.json({ message: 'QR caducado, escanea el nuevo' }, { status: 400 })
      }
      ubicacionId = jornada.ubicacionId
      jornadaAsistenciaId = jornada.id
      jornadaOverride = {
        horaIngresoOverride: jornada.horaIngresoOverride,
        horaSalidaOverride: jornada.horaSalidaOverride,
      }
      metodoMarcaje = 'qr_supervisor'
      if (modoRemoto.esRemoto) qrOverrideRemoto = true
    }
  }

  // Marcaje por GPS dirigido a una asistencia concreta (botón "Marcar aquí sin QR").
  // Es la salida para cuando la cámara falla o el QR no llega, sin aflojar el control:
  // el GPS tiene que ponerte DENTRO del radio de esa sede. Si no, se rechaza y la
  // persona pide el QR, que no depende del GPS.
  if (!ubicacionId && body.jornadaAsistenciaId) {
    const jornada = await prisma.jornadaAsistencia.findUnique({
      where: { id: body.jornadaAsistenciaId },
      include: { ubicacion: true },
    })
    if (!jornada || !jornada.activa) {
      return NextResponse.json({ message: 'Esa asistencia ya no está activa' }, { status: 400 })
    }
    if (body.latitud == null || body.longitud == null) {
      return NextResponse.json(
        { message: 'Sin GPS no se puede marcar así. Pide el QR a tu supervisor.' },
        { status: 400 },
      )
    }
    const distancia = haversineMetros(
      body.latitud, body.longitud,
      jornada.ubicacion.latitud, jornada.ubicacion.longitud,
    )
    if (distancia > jornada.ubicacion.radioMetros) {
      return NextResponse.json(
        {
          message: `Estás a ${Math.round(distancia)} m de ${jornada.ubicacion.nombre}, fuera de la zona. Pide el QR a tu supervisor.`,
        },
        { status: 400 },
      )
    }
    ubicacionId = jornada.ubicacionId
    jornadaAsistenciaId = jornada.id
    jornadaOverride = {
      horaIngresoOverride: jornada.horaIngresoOverride,
      horaSalidaOverride: jornada.horaSalidaOverride,
    }
    metodoMarcaje = 'gps_directo'
    // Estar físicamente en la sede manda sobre la modalidad declarada, igual que
    // en la auto-asignación por GPS de más abajo.
    if (modoRemoto.esRemoto) qrOverrideRemoto = true
  }

  // Si escaneó QR y originalmente era remoto, anular el modo remoto para
  // que la validación y los cálculos siguientes lo traten como presencial.
  let esRemotoEfectivo = modoRemoto.esRemoto && !qrOverrideRemoto

  // Auto-asignación de sede oficial por GPS.
  // Regla de negocio: el lugar físico (oficina/planta/obra) tiene prioridad sobre la
  // modalidad declarada. Si un trabajador "remoto" está físicamente en una sede oficial,
  // el marcaje cuenta como presencial en esa sede, no como remoto.
  // Por eso buscamos sede cercana INCLUSO si la modalidad declarada es remota.
  const RADIO_AUTO_ASIGNACION = 500
  let llegadaASedePorGps = false
  if (!ubicacionId && body.latitud != null && body.longitud != null) {
    const ubicacionesActivas = await prisma.ubicacion.findMany({
      where: { activo: true },
      select: { id: true, latitud: true, longitud: true, radioMetros: true },
    })
    let mejor: { id: string; distancia: number } | null = null
    for (const u of ubicacionesActivas) {
      const d = haversineMetros(body.latitud, body.longitud, u.latitud, u.longitud)
      const umbral = Math.max(u.radioMetros, RADIO_AUTO_ASIGNACION)
      if (d <= umbral && (!mejor || d < mejor.distancia)) {
        mejor = { id: u.id, distancia: d }
      }
    }
    if (mejor) {
      ubicacionId = mejor.id
      llegadaASedePorGps = true
      // Override del modo remoto: si era remoto y el GPS lo pone físicamente en sede,
      // el marcaje es presencial. Queda bandera para trazabilidad (línea más abajo).
      if (esRemotoEfectivo) {
        esRemotoEfectivo = false
        qrOverrideRemoto = true
      }
      metodoMarcaje = 'gps_directo'
    }
  }

  // Si NO cayó en sede oficial Y es remoto declarado, validar contra su sede remota
  // personal aprobada. Si cae dentro → continuará como remoto OK (validación final
  // en el bloque de geofence más abajo). Si cae fuera o no tiene sede remota
  // aprobada, lo tratamos igual que un presencial fuera de toda sede: ofrecer
  // registrar como visita externa con nota del lugar.
  const esVisitaExternaPreCheck = Boolean(body.visitaExterna && body.visitaExterna.lugar)
  if (
    !modoRemoto.esConfianza &&
    !esVisitaExternaPreCheck &&
    !ubicacionId &&
    esRemotoEfectivo &&
    body.latitud != null &&
    body.longitud != null
  ) {
    const sedeRemota = await obtenerSedeRemotaActiva(userId)
    const dentroSedeRemota =
      sedeRemota &&
      haversineMetros(body.latitud, body.longitud, sedeRemota.latitud, sedeRemota.longitud) <=
        sedeRemota.radioMetros
    if (!dentroSedeRemota) {
      return NextResponse.json(
        {
          message: sedeRemota
            ? 'Tu GPS está fuera de tu sede remota aprobada.'
            : 'No tienes sede remota aprobada y no estás en ninguna sede oficial.',
          codigo: 'fuera_de_toda_sede',
          sugerencia:
            'Si estás de visita en otra planta o lugar, márcalo como visita externa describiendo dónde estás.',
        },
        { status: 409 },
      )
    }
  }

  // Visita externa: GPS obligatorio + lugar de texto. No requiere estar cerca de sede oficial.
  // Útil para visitas a planta de cliente, obras nuevas, viajes — quedan registradas con
  // evidencia GPS y descripción del lugar para que el supervisor las pueda auditar después.
  const esVisitaExterna = Boolean(body.visitaExterna && body.visitaExterna.lugar)
  if (esVisitaExterna && !modoRemoto.esConfianza) {
    if (body.latitud == null || body.longitud == null) {
      return NextResponse.json(
        { message: 'Para registrar visita externa necesitas activar el GPS' },
        { status: 400 },
      )
    }
    const lugar = (body.visitaExterna!.lugar || '').trim()
    if (lugar.length < 5) {
      return NextResponse.json(
        { message: 'Describe el lugar de la visita (mínimo 5 caracteres)' },
        { status: 400 },
      )
    }
    // La visita externa anula tanto la auto-asignación a sede oficial (si hubo)
    // como el modo remoto: lo que importa es que estuvo en otro lado declarado.
    ubicacionId = null
    metodoMarcaje = 'visita_externa'
    esRemotoEfectivo = false
  }

  // 🔒 Bloqueo anti-bypass: presencial sin QR, sin GPS y sin modalidad remota declarada
  // = saltarse el sistema. Confianza queda exenta (marcaje voluntario).
  if (
    !modoRemoto.esConfianza &&
    !esRemotoEfectivo &&
    !ubicacionId &&
    !esVisitaExterna &&
    (body.latitud == null || body.longitud == null)
  ) {
    return NextResponse.json(
      {
        message:
          'Necesitas activar el GPS o escanear un QR de tu sede para marcar. Si tu navegador bloqueó el permiso, actívalo en configuración.',
      },
      { status: 400 },
    )
  }

  // 🚧 Presencial con GPS pero sin sede cercana, sin visita externa y sin modalidad remota:
  // sugerirle al usuario que registre como visita externa o se acerque a una sede.
  // Devolvemos 409 con datos para que el cliente abra el flujo de visita externa.
  if (
    !modoRemoto.esConfianza &&
    !esRemotoEfectivo &&
    !ubicacionId &&
    !esVisitaExterna &&
    body.latitud != null &&
    body.longitud != null
  ) {
    return NextResponse.json(
      {
        message: 'No estás cerca de ninguna sede registrada.',
        codigo: 'fuera_de_toda_sede',
        sugerencia:
          'Si estás de visita en otra planta o cliente, márcalo como visita externa. Si no, acércate a tu sede.',
      },
      { status: 409 },
    )
  }

  // Evaluar geofence + distancia
  let dentroGeofence = true
  let distanciaMetros: number | null = null
  let ubicacionRemotaId: string | null = null
  let sedeRemotaNombre: string | null = null

  if (esVisitaExterna) {
    // Visita externa: el lugar lo declara el trabajador. No hay geofence contra qué validar,
    // pero queda lat/long de evidencia. Se considera "dentro" para no contar como infracción.
    dentroGeofence = true
  } else if (esRemotoEfectivo && !modoRemoto.esConfianza && body.latitud != null && body.longitud != null) {
    // Validar contra la sede remota personal aprobada (si tiene)
    const sedeRemota = await obtenerSedeRemotaActiva(userId)
    if (sedeRemota) {
      distanciaMetros = haversineMetros(body.latitud, body.longitud, sedeRemota.latitud, sedeRemota.longitud)
      dentroGeofence = distanciaMetros <= sedeRemota.radioMetros
      ubicacionRemotaId = sedeRemota.id
      sedeRemotaNombre = sedeRemota.nombre
    }
    // Sin sede remota aprobada: se permite marcar pero queda como dentroGeofence=true
    // (no hay referencia contra qué validar). El admin debería pedirle que registre sede.
  } else if (!esRemotoEfectivo && ubicacionId && body.latitud != null && body.longitud != null) {
    const u = await prisma.ubicacion.findUnique({ where: { id: ubicacionId } })
    if (u) {
      distanciaMetros = haversineMetros(body.latitud, body.longitud, u.latitud, u.longitud)
      dentroGeofence = distanciaMetros <= u.radioMetros
    }
  }

  // Buscar empleado para FK opcional
  const empleado = await prisma.empleado.findUnique({ where: { userId } })

  const fechaHora = new Date()
  const ubicacionDatos = ubicacionId
    ? await prisma.ubicacion.findUnique({ where: { id: ubicacionId } })
    : null
  const fechaEsperada = await calcularFechaEsperada(
    fechaHora,
    body.tipo,
    ubicacionDatos,
    'empresa',
    'default',
    jornadaOverride,
  )

  // Personal de confianza: siempre a_tiempo, sin tardanza
  const { estado, minutosTarde, banderas } = modoRemoto.esConfianza
    ? { estado: 'a_tiempo' as const, minutosTarde: 0, banderas: ['confianza'] }
    : calcularEstado({
        fechaMarcaje: fechaHora,
        fechaEsperada,
        tipo: body.tipo,
        dentroGeofence,
        dispositivoEraNuevo: eraNuevo,
        toleranciaMinutos: ubicacionDatos?.toleranciaMinutos ?? 5,
        limiteTardeMinutos: ubicacionDatos?.limiteTardeMinutos ?? 30,
      })

  // Agregar bandera de trazabilidad cuando es remoto/confianza
  if (esRemotoEfectivo && modoRemoto.origen && !modoRemoto.esConfianza) {
    banderas.push(`remoto:${modoRemoto.origen}`)
  }
  // Trazabilidad: estaba en modo remoto declarado pero asistió físicamente (QR o GPS en sede)
  if (qrOverrideRemoto) {
    banderas.push('asistio_oficina_siendo_remoto')
  }
  // Trazabilidad: visita externa. Si además era remoto, dejamos la bandera de visita
  // (la visita prevalece) más una nota del origen remoto para auditoría.
  if (esVisitaExterna) {
    banderas.push('visita_externa')
    if (modoRemoto.esRemoto && modoRemoto.origen && !modoRemoto.esConfianza) {
      banderas.push(`era_remoto:${modoRemoto.origen}`)
    }
  }

  // Marcar "Ingreso" estando ya dentro es casi siempre un error: o se toca dos
  // veces el botón, o se toca Ingreso al irse. Las dos cosas vienen pasando y
  // había que repararlas después, en la base. Mejor no dejar que entren.
  //
  // No se bloquea una reentrada legítima: si después del ingreso ya marcó su
  // salida, el contador queda en cero y puede volver a entrar.
  if (body.tipo === 'ingreso' && !body.confirmarIngresoRepetido) {
    const abierto = await ingresoSinCerrar(userId, jornadaAsistenciaId, fechaHora)
    if (abierto) {
      const desde = abierto.toLocaleTimeString('es-PE', {
        hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima',
      })
      return NextResponse.json(
        {
          codigo: 'ya_tiene_ingreso',
          desde,
          message:
            `Ya tienes un ingreso registrado desde las ${desde} y no has marcado tu salida. ` +
            `Si te estás retirando, marca Salida.`,
        },
        { status: 409 },
      )
    }
  }

  const asistencia = await prisma.asistencia.create({
    data: {
      userId,
      empleadoId: empleado?.id || null,
      ubicacionId,
      jornadaAsistenciaId,
      tipo: body.tipo,
      fechaHora,
      fechaEsperada,
      minutosTarde,
      latitud: body.latitud ?? null,
      longitud: body.longitud ?? null,
      precisionGps: body.precisionGps ?? null,
      dentroGeofence,
      distanciaMetros,
      ubicacionRemotaId,
      metodoMarcaje,
      dispositivoId,
      dispositivoEraNuevo: eraNuevo,
      estado,
      observacion: esVisitaExterna
        ? (body.visitaExterna!.lugar || '').trim()
        : body.observacion || null,
      banderas,
    },
  })

  // Enriquecimiento best-effort: registrar al usuario como miembro (horas=0) de la jornada de
  // campo para que el headcount esté disponible en tiempo real. No debe bloquear el check-in.
  if (body.tipo === 'ingreso' && jornadaAsistenciaId) {
    try {
      const jornada = await prisma.jornadaAsistencia.findUnique({
        where: { id: jornadaAsistenciaId },
        select: { registroHorasCampoId: true },
      })
      if (jornada?.registroHorasCampoId) {
        const registroHorasCampoId = jornada.registroHorasCampoId
        await prisma.$transaction((tx) =>
          registrarMiembroJornadaCampo(tx, registroHorasCampoId, userId),
        )
      }
    } catch (error) {
      console.error('No se pudo auto-registrar miembro de jornada de campo:', error)
    }
  }

  const horaLima = fechaHora.toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Lima',
  })
  const tipoHumano =
    body.tipo === 'ingreso'
      ? 'Ingreso'
      : body.tipo === 'salida'
      ? 'Salida'
      : body.tipo === 'inicio_almuerzo'
      ? 'Inicio de almuerzo'
      : 'Regreso de almuerzo'

  const lineas: string[] = []
  lineas.push(`${tipoHumano} registrado a las ${horaLima}`)
  if (esVisitaExterna) {
    lineas.push(`📍 Visita externa: ${(body.visitaExterna!.lugar || '').trim()}`)
    if (modoRemoto.esRemoto && !modoRemoto.esConfianza) {
      lineas.push('ℹ️ Eras remoto hoy — quedó registrado como visita externa (prioridad)')
    }
  } else if (qrOverrideRemoto && ubicacionDatos) {
    lineas.push(`Ubicación: ${ubicacionDatos.nombre}`)
    lineas.push('ℹ️ Eras remoto hoy, pero llegaste a sede — quedaste como presencial')
  } else if (esRemotoEfectivo) {
    lineas.push(`Modo: trabajo remoto (${modoRemoto.razon})`)
    if (sedeRemotaNombre) {
      lineas.push(`Sede remota: ${sedeRemotaNombre}`)
    } else if (!modoRemoto.esConfianza) {
      lineas.push('ℹ️ No tienes una sede remota aprobada — registra una desde "Mi sede remota"')
    }
  } else if (ubicacionDatos) {
    lineas.push(`Ubicación: ${ubicacionDatos.nombre}`)
  } else if (!esRemotoEfectivo && !modoRemoto.esConfianza) {
    lineas.push('⚠️ No estás cerca de ninguna sede registrada')
  }
  if (distanciaMetros != null) {
    lineas.push(`Distancia a sede: ${Math.round(distanciaMetros)} m`)
  }
  if (minutosTarde > 0) lineas.push(`Tardanza: ${formatearTardanza(minutosTarde)}`)
  if (!dentroGeofence) lineas.push('⚠️ Fuera del área permitida (quedó en reporte)')
  if (eraNuevo) lineas.push('⚠️ Dispositivo nuevo — requiere aprobación del supervisor')

  return NextResponse.json({
    ok: true,
    asistencia,
    titulo: '✅ Marcaje guardado',
    mensaje: lineas.join('\n'),
    lineas,
    hora: horaLima,
  })
}

/**
 * Hora del ingreso que esta persona dejó abierto, si lo hay.
 *
 * Se mira dentro de la misma asistencia cuando el marcaje cuelga de una; si no,
 * contra el día en hora Lima. Se cuentan ingresos y salidas en orden: cada salida
 * cierra un ingreso, así que solo queda "abierto" quien de verdad está dentro.
 */
async function ingresoSinCerrar(
  userId: string,
  jornadaAsistenciaId: string | null,
  fechaHora: Date,
): Promise<Date | null> {
  const where = jornadaAsistenciaId
    ? { userId, jornadaAsistenciaId }
    : (() => {
        const diaLima = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format(fechaHora)
        return {
          userId,
          jornadaAsistenciaId: null,
          fechaHora: {
            gte: new Date(`${diaLima}T00:00:00-05:00`),
            lte: new Date(`${diaLima}T23:59:59-05:00`),
          },
        }
      })()

  const marcajes = await prisma.asistencia.findMany({
    where,
    orderBy: { fechaHora: 'asc' },
    select: { tipo: true, fechaHora: true },
  })

  let ultimoAbierto: Date | null = null
  for (const m of marcajes) {
    if (m.tipo === 'ingreso') ultimoAbierto = m.fechaHora
    else if (m.tipo === 'salida') ultimoAbierto = null
  }
  return ultimoAbierto
}
