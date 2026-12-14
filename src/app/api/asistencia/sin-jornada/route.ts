import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'

/**
 * GET /api/asistencia/sin-jornada?fechaDesde&fechaHasta&proyectoId
 *
 * Asistencias del rango que no tienen ninguna jornada de trabajo colgando.
 *
 * Es el eslabón que faltaba en la cadena asistencia → jornada → evidencia. Las dos
 * listas de evidencias avisan cuando hay jornada y falta la evidencia, pero si la
 * jornada no existe desaparecen las dos filas y la asistencia queda huérfana sin
 * que nadie lo note: la gente marcó y ese día no cuenta en ningún lado.
 *
 * Solo se devuelven las que tienen proyecto. Sin proyecto no se puede proponer una
 * jornada — el sistema no sabe de cuál sería, y adivinarlo sería peor que callarse.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const proyectoId = searchParams.get('proyectoId') ?? undefined
  const fechaDesde = searchParams.get('fechaDesde')
  const fechaHasta = searchParams.get('fechaHasta')

  const where: Prisma.JornadaAsistenciaWhereInput = {
    proyectoId: proyectoId ?? { not: null },
    // Ni la jornada principal del 1:1 ni ninguna de las del día.
    registroHorasCampoId: null,
    jornadas: { none: {} },
  }
  if (fechaDesde || fechaHasta) {
    where.fecha = {}
    if (fechaDesde) where.fecha.gte = new Date(fechaDesde)
    if (fechaHasta) {
      const hasta = new Date(fechaHasta)
      hasta.setHours(23, 59, 59, 999)
      where.fecha.lte = hasta
    }
  }

  const asistencias = await prisma.jornadaAsistencia.findMany({
    where,
    select: {
      id: true,
      fecha: true,
      activa: true,
      proyecto: { select: { id: true, codigo: true, nombre: true } },
      supervisor: { select: { id: true, name: true } },
      ubicacion: { select: { id: true, nombre: true } },
      _count: { select: { asistencias: true } },
    },
    orderBy: { fecha: 'desc' },
    take: 100,
  })

  return NextResponse.json(
    asistencias.map((a) => ({
      id: a.id,
      fecha: a.fecha,
      activa: a.activa,
      proyecto: a.proyecto,
      supervisor: a.supervisor,
      ubicacion: a.ubicacion,
      marcajes: a._count.asistencias,
    })),
  )
}
