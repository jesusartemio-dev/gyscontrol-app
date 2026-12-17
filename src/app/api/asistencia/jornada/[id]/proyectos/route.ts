import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { puedeOperarAsistencia } from '@/lib/services/permisosAsistencia'
import { crearJornadaDeCampo } from '@/lib/services/jornadaCampo'

/**
 * Proyectos trabajados bajo una misma asistencia.
 *
 * Una persona marca UNA vez por sede y día, pero la cuadrilla puede tocar dos
 * proyectos. Antes eso no cabía: la asistencia enlazaba una sola jornada, así que
 * el segundo proyecto se cargaba a mano, sin asistencia y sin evidencias, y sus
 * horas se sumaban encima de las del primero en vez de repartirse.
 */

/** Quién puede sumar un proyecto al día: el dueño de la asistencia o un rol de mando. */
const ROLES_MANDO = ['admin', 'gerente', 'gestor', 'coordinador', 'proyectos']

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return NextResponse.json({ message: 'No autorizado' }, { status: 401 })

  const jornadas = await prisma.registroHorasCampo.findMany({
    where: { asistenciaId: id },
    select: {
      id: true,
      estado: true,
      fechaTrabajo: true,
      proyecto: { select: { id: true, codigo: true, nombre: true } },
      supervisor: { select: { id: true, name: true } },
      tareas: { select: { miembros: { select: { horas: true } } } },
    },
    orderBy: { createdAt: 'asc' },
  })

  return NextResponse.json(
    jornadas.map((j) => ({
      id: j.id,
      estado: j.estado,
      proyecto: j.proyecto,
      supervisor: j.supervisor,
      horas: Math.round(
        j.tareas.reduce((s, t) => s + t.miembros.reduce((a, m) => a + m.horas, 0), 0) * 10,
      ) / 10,
    })),
  )
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return NextResponse.json({ message: 'No autorizado' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const proyectoId: string | undefined = body?.proyectoId
  if (!proyectoId) {
    return NextResponse.json({ message: 'Falta el proyecto' }, { status: 400 })
  }

  const asistencia = await prisma.jornadaAsistencia.findUnique({
    where: { id },
    select: { id: true, fecha: true, supervisorId: true, activa: true, registroHorasCampoId: true },
  })
  if (!asistencia) {
    return NextResponse.json({ message: 'Asistencia no encontrada' }, { status: 404 })
  }

  const rol = (session.user as { role?: string }).role ?? ''
  // El dueño, el responsable en obra de cualquiera de los proyectos del día, o
  // un rol de mando. Al responsable también le toca sumar el segundo proyecto.
  if (
    !(await puedeOperarAsistencia(asistencia.id, session.user.id)) &&
    !ROLES_MANDO.includes(rol)
  ) {
    return NextResponse.json({ message: 'Solo el responsable de la asistencia puede agregar proyectos' }, { status: 403 })
  }

  const proyecto = await prisma.proyecto.findUnique({
    where: { id: proyectoId },
    select: { id: true, codigo: true, nombre: true },
  })
  if (!proyecto) {
    return NextResponse.json({ message: 'El proyecto no existe' }, { status: 400 })
  }

  // El segundo proyecto del día suele llevarlo otra persona de la cuadrilla: es
  // quien lo verá en Mi Jornada para cargar horas, tareas y avance.
  const responsableId: string = body?.responsableId || asistencia.supervisorId
  if (responsableId !== asistencia.supervisorId) {
    const existe = await prisma.user.findUnique({ where: { id: responsableId }, select: { id: true } })
    if (!existe) {
      return NextResponse.json({ message: 'El responsable no existe' }, { status: 400 })
    }
  }

  // La fecha de trabajo es la del día de la asistencia, al mediodía UTC, igual que
  // la jornada principal: así las dos caen en el mismo día en Lima.
  const fechaTrabajo = new Date(Date.UTC(
    asistencia.fecha.getUTCFullYear(),
    asistencia.fecha.getUTCMonth(),
    asistencia.fecha.getUTCDate(),
    12, 0, 0,
  ))

  // Idempotente: un proyecto ya trabajado ese día devuelve su jornada, no una nueva.
  const yaExiste = await prisma.registroHorasCampo.findFirst({
    where: { asistenciaId: id, proyectoId },
    select: { id: true },
  })
  if (yaExiste) {
    return NextResponse.json({ id: yaExiste.id, proyecto, yaExistia: true })
  }

  const jornada = await prisma.$transaction((tx) =>
    crearJornadaDeCampo(tx, {
      proyectoId,
      supervisorId: responsableId,
      creadoPorId: session.user.id,
      fechaTrabajo,
      estado: 'iniciado',
      personalPlanificado: [],
      asistenciaId: asistencia.id,
    }, session.user.id),
  )

  // Si la asistencia se quedó sin jornada principal (nunca la tuvo, o se eliminó),
  // esta pasa a serlo: es la que recibe el alta automática de quien marca por QR.
  if (!asistencia.registroHorasCampoId) {
    await prisma.jornadaAsistencia.update({
      where: { id: asistencia.id },
      data: { registroHorasCampoId: jornada.id },
    })
  }

  return NextResponse.json({ id: jornada.id, proyecto, yaExistia: false }, { status: 201 })
}
