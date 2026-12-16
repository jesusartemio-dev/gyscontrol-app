import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { tieneRol } from '@/lib/auth/roles'
import { esMiAsistencia } from '@/lib/services/permisosAsistencia'
import type { Prisma } from '@prisma/client'

/** Quienes pueden ver y borrar las asistencias de todos, no solo las suyas. */
const ROLES_ADMIN = ['admin', 'gerente']

// GET /api/asistencia/jornada/mias — historial de asistencias de campo creadas
// por el usuario (las últimas 60), con conteo de marcajes, para gestionarlas.
//
// ?todas=1 (admin/gerente): las de todos. El DELETE ya deja a un admin borrar
// cualquiera, pero sin esto no tenía dónde verla: una asistencia de prueba
// abierta por otra persona quedaba sin forma de llegar a ella.
export async function GET(req: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  const todas = new URL(req.url).searchParams.get('todas') === '1'
  const esAdmin = tieneRol(session, ROLES_ADMIN)
  if (todas && !esAdmin) {
    return NextResponse.json({ error: 'Solo un administrador ve las asistencias de todos' }, { status: 403 })
  }

  const where: Prisma.JornadaAsistenciaWhereInput = todas
    ? {}
    : esMiAsistencia(session.user.id)

  const jornadas = await prisma.jornadaAsistencia.findMany({
    where,
    orderBy: { iniciadaEn: 'desc' },
    take: 60,
    select: {
      id: true,
      fecha: true,
      activa: true,
      iniciadaEn: true,
      cerradaEn: true,
      supervisorId: true,
      supervisor: { select: { name: true, email: true } },
      registroHorasCampo: { select: { supervisorId: true } },
      jornadas: { select: { supervisorId: true } },
      ubicacion: { select: { nombre: true } },
      proyecto: { select: { codigo: true, nombre: true } },
      _count: { select: { asistencias: true } },
    },
  })

  return NextResponse.json(
    jornadas.map((j) => ({
      id: j.id,
      fecha: j.fecha,
      activa: j.activa,
      iniciadaEn: j.iniciadaEn,
      cerradaEn: j.cerradaEn,
      ubicacion: j.ubicacion?.nombre ?? '—',
      proyectoCodigo: j.proyecto?.codigo ?? null,
      proyectoNombre: j.proyecto?.nombre ?? null,
      marcajes: j._count.asistencias,
      // "Mía" es también la que abrió otro y me dejó de responsable: soy quien
      // está en obra con el QR, así que soy quien la cierra.
      esMia:
        j.supervisorId === session.user.id ||
        j.registroHorasCampo?.supervisorId === session.user.id ||
        j.jornadas.some((x) => x.supervisorId === session.user.id),
      supervisor: j.supervisor?.name ?? j.supervisor?.email ?? '—',
    })),
  )
}
