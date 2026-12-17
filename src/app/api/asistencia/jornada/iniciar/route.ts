import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { generarSecret } from '@/lib/utils/qrTotp'
import { crearJornadaDeCampo } from '@/lib/services/jornadaCampo'

export async function POST(req: Request) {
  const session = await getServerSession(authOptions)
  if (!session) {
    return NextResponse.json({ message: 'No autorizado' }, { status: 401 })
  }

  const body = await req.json()
  if (!body.ubicacionId) {
    return NextResponse.json({ message: 'Falta la ubicación' }, { status: 400 })
  }

  // El GPS del que abre NO es requisito: si lo fuera, la cuadrilla que llega a
  // las 7:00 no puede marcar hasta que aparezca el supervisor, y todos quedan
  // tarde por culpa de uno. Quien abre deja el QR listo desde donde esté; el
  // GPS que sí se valida es el de cada persona al marcar.
  const latitudInicio = body.latitud != null ? parseFloat(body.latitud) : null
  const longitudInicio = body.longitud != null ? parseFloat(body.longitud) : null

  // Fecha de trabajo = "hoy" en zona Lima (UTC-5), fijada al mediodía UTC para
  // evitar el desfase de un día al mostrarla (un DateTime a medianoche UTC se ve
  // como el día anterior en Lima). El servidor corre en UTC.
  const hoyLima = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
  const [anioLima, mesLima, diaLima] = hoyLima.split('-').map(Number)
  const fecha = new Date(Date.UTC(anioLima, mesLima - 1, diaLima, 12, 0, 0))

  const proyectoId: string | null = body.proyectoId || null

  // Responsable de la jornada de trabajo (RegistroHorasCampo): por defecto el
  // creador, pero puede asignarse a otra persona. El creador queda en creadoPorId
  // y sigue siendo dueño de la asistencia/QR (JornadaAsistencia.supervisorId).
  let responsableId: string = session.user.id
  if (body.responsableId && body.responsableId !== session.user.id) {
    const existe = await prisma.user.findUnique({ where: { id: body.responsableId }, select: { id: true } })
    if (!existe) {
      return NextResponse.json({ message: 'El responsable seleccionado no existe' }, { status: 400 })
    }
    responsableId = body.responsableId
  }

  // Si esta persona ya es responsable de una asistencia activa hoy en esta sede
  // PARA EL MISMO PROYECTO, se le devuelve esa en vez de abrirle otra: es el
  // caso en que alguien se la dejó lista y, al no verla, abría una segunda y la
  // cuadrilla quedaba repartida entre las dos.
  //
  // Dos proyectos distintos en la misma sede, con equipos y supervisores
  // distintos, son dos asistencias legítimas y no se tocan.
  const yaResponsable = proyectoId ? await prisma.jornadaAsistencia.findFirst({
    where: {
      ubicacionId: body.ubicacionId,
      fecha,
      activa: true,
      supervisorId: { not: session.user.id },
      OR: [
        { registroHorasCampo: { supervisorId: session.user.id, proyectoId } },
        { jornadas: { some: { supervisorId: session.user.id, proyectoId } } },
      ],
    },
    include: { proyecto: { select: { id: true, codigo: true, nombre: true } },
               supervisor: { select: { name: true } } },
  }) : null
  if (yaResponsable) {
    return NextResponse.json({
      ...yaResponsable,
      yaEraResponsable: true,
      abiertaPor: yaResponsable.supervisor?.name ?? null,
      proyectoRepetido: yaResponsable.proyecto?.codigo ?? null,
      otrasActivas: await otrasActivasEnLaSede(yaResponsable.id, body.ubicacionId, fecha),
    })
  }

  // Buscar jornada existente del día para esta ubicación
  const existente = await prisma.jornadaAsistencia.findUnique({
    where: {
      supervisorId_ubicacionId_fecha: {
        supervisorId: session.user.id,
        ubicacionId: body.ubicacionId,
        fecha,
      },
    },
    include: { proyecto: { select: { id: true, codigo: true, nombre: true } } },
  })

  if (existente) {
    let jornada = existente
    if (!existente.activa) {
      jornada = await prisma.jornadaAsistencia.update({
        where: { id: existente.id },
        data: { activa: true, cerradaEn: null },
        include: { proyecto: { select: { id: true, codigo: true, nombre: true } } },
      })
    }
    // Si se pasa proyectoId y aún no tiene RegistroHorasCampo, crear uno
    if (proyectoId && !jornada.registroHorasCampoId) {
      const [rhc] = await prisma.$transaction(async (tx) => {
        const rhc = await crearJornadaDeCampo(tx, {
          proyectoId,
          supervisorId: session.user.id,
          fechaTrabajo: fecha,
          estado: 'iniciado',
          personalPlanificado: [],
          asistenciaId: jornada.id,
        }, session.user.id)
        return [rhc]
      })
      jornada = await prisma.jornadaAsistencia.update({
        where: { id: jornada.id },
        data: { proyectoId, registroHorasCampoId: rhc.id },
        include: { proyecto: { select: { id: true, codigo: true, nombre: true } } },
      })
    }
    return NextResponse.json({
      ...jornada,
      otrasActivas: await otrasActivasEnLaSede(jornada.id, body.ubicacionId, fecha),
    })
  }

  // Crear nueva asistencia, opcionalmente con su jornada de trabajo.
  // La asistencia va primero para que la jornada nazca ya enlazada a ella: ese
  // enlace es el que permite colgarle después un segundo proyecto del mismo día.
  const jornada = await prisma.$transaction(async (tx) => {
    const asistencia = await tx.jornadaAsistencia.create({
      data: {
        supervisorId: session.user.id,
        ubicacionId: body.ubicacionId,
        proyectoId: proyectoId || null,
        fecha,
        qrSecret: generarSecret(),
        latitudInicio,
        longitudInicio,
        activa: true,
      },
    })

    if (!proyectoId) {
      return tx.jornadaAsistencia.findUniqueOrThrow({
        where: { id: asistencia.id },
        include: { proyecto: { select: { id: true, codigo: true, nombre: true } } },
      })
    }

    const rhc = await crearJornadaDeCampo(tx, {
      proyectoId,
      supervisorId: responsableId,
      creadoPorId: session.user.id,
      fechaTrabajo: fecha,
      estado: 'iniciado',
      personalPlanificado: [],
      asistenciaId: asistencia.id,
    }, session.user.id)

    return tx.jornadaAsistencia.update({
      where: { id: asistencia.id },
      data: { registroHorasCampoId: rhc.id },
      include: { proyecto: { select: { id: true, codigo: true, nombre: true } } },
    })
  })

  return NextResponse.json({ ...jornada, otrasActivas: await otrasActivasEnLaSede(jornada.id, body.ubicacionId, fecha) })
}

/**
 * Otras sesiones de asistencia activas hoy en la misma sede, de otro supervisor.
 *
 * No se bloquean: en NEXA han convivido dos proyectos distintos el mismo día y
 * cada uno con su jornada es correcto. Pero cuando una se abre sin proyecto al
 * lado de otra que sí lo tiene, la gente termina marcando en la equivocada, así
 * que el supervisor merece verlo antes de repartir el QR.
 */
async function otrasActivasEnLaSede(jornadaId: string, ubicacionId: string, fecha: Date) {
  const otras = await prisma.jornadaAsistencia.findMany({
    where: { ubicacionId, fecha, activa: true, id: { not: jornadaId } },
    select: {
      id: true,
      supervisor: { select: { name: true } },
      proyecto: { select: { codigo: true } },
      _count: { select: { asistencias: true } },
    },
  })
  return otras.map(o => ({
    id: o.id,
    supervisor: o.supervisor?.name ?? '—',
    proyectoCodigo: o.proyecto?.codigo ?? null,
    marcajes: o._count.asistencias,
  }))
}
