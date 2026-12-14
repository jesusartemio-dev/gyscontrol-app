import { tieneRol } from '@/lib/auth/roles'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { crearEvidenciaSeguridadSchema, estadoEvidenciaSeguridadEnum } from '@/lib/validators/evidenciaSeguridad'
import { obtenerOCrearEvidencia } from '@/lib/services/evidenciaSeguridad'
import type { Prisma } from '@prisma/client'

const ROLES_PERMITIDOS = ['admin', 'gerente', 'gestor', 'seguridad']

/**
 * Lista las JORNADAS de campo del rango con su evidencia de seguridad, que puede
 * faltar — no al revés.
 *
 * Listando evidencias, una jornada sin evidencia simplemente no existía para esta
 * pantalla: nadie se enteraba de que ese día quedó sin documentar. Es el mismo
 * criterio que ya usa la lista de evidencias técnicas.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ROLES_PERMITIDOS)) {
      return NextResponse.json({ error: 'Sin permisos' }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const proyectoId = searchParams.get('proyectoId') ?? undefined
    const estadoParam = searchParams.get('estado')
    const fechaDesde = searchParams.get('fechaDesde')
    const fechaHasta = searchParams.get('fechaHasta')
    const creadoPorId = searchParams.get('creadoPorId') ?? undefined

    const estadoFiltro = estadoParam ? estadoEvidenciaSeguridadEnum.safeParse(estadoParam) : null
    if (estadoParam && !estadoFiltro?.success) {
      return NextResponse.json({ error: 'Estado inválido' }, { status: 400 })
    }

    const where: Prisma.RegistroHorasCampoWhereInput = {}
    if (proyectoId) where.proyectoId = proyectoId
    if (fechaDesde || fechaHasta) {
      where.fechaTrabajo = {}
      if (fechaDesde) where.fechaTrabajo.gte = new Date(fechaDesde)
      if (fechaHasta) {
        const hasta = new Date(fechaHasta)
        hasta.setHours(23, 59, 59, 999)
        where.fechaTrabajo.lte = hasta
      }
    }
    if (creadoPorId) where.evidenciaSeguridad = { creadoPorId }

    const jornadas = await prisma.registroHorasCampo.findMany({
      where,
      select: {
        id: true,
        fechaTrabajo: true,
        estado: true,
        ubicacion: true,
        proyecto: { select: { id: true, codigo: true, nombre: true } },
        supervisor: { select: { id: true, name: true } },
        evidenciaSeguridad: {
          select: {
            id: true,
            estado: true,
            observaciones: true,
            fechaCierre: true,
            createdAt: true,
            updatedAt: true,
            creadoPor: { select: { id: true, name: true } },
            registros: {
              select: { id: true, tipo: true, descripcion: true, _count: { select: { fotos: true } } },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
      orderBy: { fechaTrabajo: 'desc' },
      take: 300,
    })

    let resultado = jornadas.map((j) => {
      const ev = j.evidenciaSeguridad
      if (!ev) {
        return {
          jornada: {
            id: j.id,
            fechaTrabajo: j.fechaTrabajo,
            estado: j.estado,
            ubicacion: j.ubicacion,
            proyecto: j.proyecto,
            supervisor: j.supervisor,
          },
          evidencia: null,
        }
      }

      const tipoCount: Record<string, number> = {}
      let fotosCount = 0
      for (const r of ev.registros) {
        tipoCount[r.tipo] = (tipoCount[r.tipo] ?? 0) + 1
        fotosCount += r._count.fotos
      }

      return {
        jornada: {
          id: j.id,
          fechaTrabajo: j.fechaTrabajo,
          estado: j.estado,
          ubicacion: j.ubicacion,
          proyecto: j.proyecto,
          supervisor: j.supervisor,
        },
        evidencia: {
          id: ev.id,
          estado: ev.estado,
          observaciones: ev.observaciones,
          fechaCierre: ev.fechaCierre,
          createdAt: ev.createdAt,
          updatedAt: ev.updatedAt,
          creadoPor: ev.creadoPor,
          registrosCount: ev.registros.length,
          fotosCount,
          tipoCount,
          // Qué se documentó ese día: el nombre del proyecto se repetía idéntico
          // en todas las fichas y no dejaba distinguir una jornada de otra.
          descripciones: ev.registros
            .map((r) => r.descripcion?.trim())
            .filter((d): d is string => !!d)
            .slice(0, 3),
        },
      }
    })

    // El filtro de estado solo aplica a jornadas que SÍ tienen evidencia: las que
    // no tienen ninguna no calzan ni en "abierta" ni en "cerrada".
    if (estadoFiltro?.success) {
      resultado = resultado.filter((r) => r.evidencia?.estado === estadoFiltro.data)
    }

    return NextResponse.json(resultado)
  } catch (error) {
    console.error('Error al listar evidencias:', error)
    return NextResponse.json({ error: 'Error al listar evidencias' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ROLES_PERMITIDOS)) {
      return NextResponse.json({ error: 'Sin permisos' }, { status: 403 })
    }

    const body = await req.json()
    const parsed = crearEvidenciaSeguridadSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Datos inválidos', detalles: parsed.error.flatten() },
        { status: 400 },
      )
    }

    const yaExistia = await prisma.evidenciaSeguridad.findUnique({
      where: { registroHorasCampoId: parsed.data.registroHorasCampoId },
      select: { id: true },
    })

    try {
      const evidencia = await obtenerOCrearEvidencia(
        parsed.data.registroHorasCampoId,
        session.user.id,
        parsed.data.observaciones,
      )
      return NextResponse.json(evidencia, { status: yaExistia ? 200 : 201 })
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error al abrir evidencia'
      return NextResponse.json({ error: mensaje }, { status: 400 })
    }
  } catch (error) {
    console.error('Error al crear evidencia de seguridad:', error)
    return NextResponse.json({ error: 'Error al crear evidencia' }, { status: 500 })
  }
}
