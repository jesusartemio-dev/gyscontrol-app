import { tieneRol } from '@/lib/auth/roles'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'

const ROLES = ['admin', 'gerente', 'gestor', 'coordinador', 'proyectos']

const MESES_POR_DEFECTO = 6

/** Estados que NO cuentan como proyecto activo, igual que en /api/proyectos. */
const ESTADOS_NO_ACTIVOS: Prisma.EnumProyectoEstadoFilter['notIn'] = ['cerrado', 'cancelado']

/**
 * GET /api/gestion/cobertura-evidencias?meses=6&estado=activos
 *
 * Qué tan respaldado está el trabajo de campo, proyecto por proyecto. No mide avance
 * ni horas: mide si lo que se hizo en obra quedó documentado.
 *
 * Tres cosas distintas, que se confunden:
 *  - La jornada de trabajo existe (hubo gente en obra).
 *  - Cuelga de una asistencia (la gente marcó).
 *  - Su evidencia tiene algo dentro (hay registros y fotos de lo que se hizo).
 *
 * Una evidencia vacía es lo peor de los tres: el día se cobró en horas y no hay con
 * qué sustentarlo. `meses=0` mira todo el histórico y `estado=todos` incluye los
 * proyectos cerrados y cancelados, donde ya no hay nada que corregir.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    if (!tieneRol(session, ROLES))
      return NextResponse.json({ error: 'Sin permisos' }, { status: 403 })

    const pedidos = Number(req.nextUrl.searchParams.get('meses'))
    const nMeses = Number.isFinite(pedidos) && pedidos >= 0 && pedidos <= 60
      ? Math.trunc(pedidos)
      : MESES_POR_DEFECTO

    // Por defecto solo los proyectos donde todavía se puede hacer algo.
    const soloActivos = req.nextUrl.searchParams.get('estado') !== 'todos'

    const hoy = new Date()
    const desde = nMeses === 0
      ? undefined
      : new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - nMeses + 1, 1))

    const where: Prisma.RegistroHorasCampoWhereInput = {}
    if (desde) where.fechaTrabajo = { gte: desde }
    if (soloActivos) where.proyecto = { estado: { notIn: ESTADOS_NO_ACTIVOS } }

    const jornadas = await prisma.registroHorasCampo.findMany({
      where,
      select: {
        id: true,
        fechaTrabajo: true,
        asistenciaId: true,
        proyecto: { select: { id: true, codigo: true, nombre: true, estado: true } },
        evidenciaSeguridad: { select: { id: true } },
        evidenciaAvance: {
          select: {
            estado: true,
            registros: { select: { _count: { select: { fotos: true } } } },
          },
        },
        tareas: { select: { miembros: { select: { horas: true } } } },
      },
    })

    type Fila = {
      proyectoId: string
      codigo: string
      nombre: string
      estado: string
      jornadas: number
      conAsistencia: number
      evidencias: number
      sinEvidencia: number
      sinSeguridad: number
      vacias: number
      conRegistros: number
      cerradas: number
      registros: number
      fotos: number
      horas: number
      /** Días distintos con jornada, y de esos cuántos tienen algún registro. */
      dias: Set<string>
      diasDocumentados: Set<string>
    }

    const porProyecto = new Map<string, Fila>()

    for (const j of jornadas) {
      if (!j.proyecto) continue
      const p = j.proyecto
      let f = porProyecto.get(p.id)
      if (!f) {
        f = {
          proyectoId: p.id, codigo: p.codigo, nombre: p.nombre, estado: p.estado,
          jornadas: 0, conAsistencia: 0, evidencias: 0, sinEvidencia: 0, sinSeguridad: 0,
          vacias: 0, conRegistros: 0, cerradas: 0, registros: 0, fotos: 0, horas: 0,
          dias: new Set(), diasDocumentados: new Set(),
        }
        porProyecto.set(p.id, f)
      }

      const dia = j.fechaTrabajo.toISOString().slice(0, 10)
      f.jornadas++
      f.dias.add(dia)
      if (j.asistenciaId) f.conAsistencia++
      if (!j.evidenciaSeguridad) f.sinSeguridad++
      f.horas += j.tareas.reduce((s, t) => s + t.miembros.reduce((a, m) => a + m.horas, 0), 0)

      const ev = j.evidenciaAvance
      if (!ev) {
        f.sinEvidencia++
        continue
      }
      f.evidencias++
      if (ev.estado === 'cerrada') f.cerradas++
      const nRegistros = ev.registros.length
      f.registros += nRegistros
      f.fotos += ev.registros.reduce((s, r) => s + r._count.fotos, 0)
      if (nRegistros === 0) {
        f.vacias++
      } else {
        f.conRegistros++
        f.diasDocumentados.add(dia)
      }
    }

    const proyectos = [...porProyecto.values()]
      .map(({ dias, diasDocumentados, horas, ...resto }) => ({
        ...resto,
        horas: Math.round(horas * 10) / 10,
        dias: dias.size,
        diasDocumentados: diasDocumentados.size,
        cobertura: dias.size > 0 ? Math.round((diasDocumentados.size / dias.size) * 100) : null,
      }))
      .sort((a, b) => b.jornadas - a.jornadas)

    const suma = (k: keyof (typeof proyectos)[number]) =>
      proyectos.reduce((s, p) => s + (Number(p[k]) || 0), 0)

    const diasTotales = suma('dias')
    const resumen = {
      proyectos: proyectos.length,
      jornadas: suma('jornadas'),
      conAsistencia: suma('conAsistencia'),
      evidencias: suma('evidencias'),
      sinEvidencia: suma('sinEvidencia'),
      sinSeguridad: suma('sinSeguridad'),
      vacias: suma('vacias'),
      conRegistros: suma('conRegistros'),
      cerradas: suma('cerradas'),
      registros: suma('registros'),
      fotos: suma('fotos'),
      horas: Math.round(suma('horas') * 10) / 10,
      dias: diasTotales,
      diasDocumentados: suma('diasDocumentados'),
      cobertura: diasTotales > 0 ? Math.round((suma('diasDocumentados') / diasTotales) * 100) : null,
    }

    return NextResponse.json({
      meses: nMeses,
      soloActivos,
      desde: desde ? desde.toISOString().slice(0, 10) : null,
      hasta: new Date(hoy.getTime()).toISOString().slice(0, 10),
      resumen,
      proyectos,
    })
  } catch (error) {
    console.error('❌ Error en cobertura de evidencias:', error)
    return NextResponse.json({ error: 'Error al calcular la cobertura de evidencias' }, { status: 500 })
  }
}
