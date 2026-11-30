/**
 * El listado de entregables de un proyecto.
 *
 * GET devuelve las filas ya agrupadas por gestión / seguridad / ingeniería /
 * planos, junto con lo que la pantalla necesita para proponer códigos: el
 * estándar que aplica al cliente y qué datos del proyecto faltan para poder
 * componerlos.
 */
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { grupoDe } from '@/lib/documentos/estandarDocumental'
import {
  estandarDelProyecto,
  siguienteCorrelativo,
  sugerirCodigo,
  type ProyectoParaCodigo,
} from '@/lib/documentos/codigoEntregable'

const seleccionProyecto = {
  id: true, codigo: true, nombre: true, codigoPEP: true, etapa: true, areaSeccion: true,
  ordenCompraCliente: true,
  cliente: { select: { nombre: true } },
} as const

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

    const { id } = await params
    const proyecto = await prisma.proyecto.findUnique({ where: { id }, select: seleccionProyecto })
    if (!proyecto) return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 })

    const entregables = await prisma.proyectoEntregable.findMany({
      where: { proyectoId: id },
      orderBy: [{ tipo: 'asc' }, { disciplina: 'asc' }, { correlativo: 'asc' }],
    })

    const estandar = estandarDelProyecto(proyecto as ProyectoParaCodigo)
    // Una prueba en seco con un tipo cualquiera basta para saber si al
    // proyecto le faltan datos: los faltantes son del proyecto, no del tipo.
    const prueba = sugerirCodigo({
      proyecto: proyecto as ProyectoParaCodigo,
      tipo: 'OR', disciplina: 'COR', correlativo: '1', revision: 'A',
    })

    return NextResponse.json({
      proyecto,
      estandar,
      faltantes: prueba.faltantes,
      avisos: prueba.avisos,
      entregables: entregables.map(e => ({ ...e, grupo: grupoDe(e.tipo, e.disciplina) })),
    })
  } catch (error) {
    console.error('Error al listar entregables:', error)
    return NextResponse.json({ error: 'Error al listar entregables' }, { status: 500 })
  }
}

interface NuevoEntregable {
  tipo: string
  disciplina: string
  titulo: string
  correlativo?: string
  revision?: string
  formato?: string | null
  fechaProgramada?: string | null
  origenSeccion?: string | null
}

/**
 * Crea uno o varios entregables de golpe — la pantalla deja marcar con check
 * varios documentos del catálogo y agregarlos juntos.
 *
 * El correlativo y el código se calculan acá y no en el navegador: dos
 * personas marcando a la vez tienen que recibir correlativos distintos, y eso
 * solo lo puede garantizar quien ve la tabla completa.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

    const { id } = await params
    const body = await req.json()
    const nuevos: NuevoEntregable[] = Array.isArray(body.entregables) ? body.entregables : [body]
    if (!nuevos.length) return NextResponse.json({ error: 'No hay entregables que agregar' }, { status: 400 })

    for (const n of nuevos) {
      if (!n.tipo?.trim() || !n.disciplina?.trim() || !n.titulo?.trim()) {
        return NextResponse.json({ error: 'Cada entregable necesita tipo, disciplina y título' }, { status: 400 })
      }
    }

    const proyecto = await prisma.proyecto.findUnique({ where: { id }, select: seleccionProyecto })
    if (!proyecto) return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 })

    const estandar = estandarDelProyecto(proyecto as ProyectoParaCodigo)
    const existentes = await prisma.proyectoEntregable.findMany({
      where: { proyectoId: id },
      select: { tipo: true, disciplina: true, correlativo: true, orden: true },
    })
    let orden = existentes.reduce((max, e) => Math.max(max, e.orden), 0)
    // Se va acumulando para que dos del mismo tipo en la misma tanda no
    // reciban el mismo correlativo.
    const usados = existentes.map(e => ({ tipo: e.tipo, disciplina: e.disciplina, correlativo: e.correlativo }))

    const creados = []
    for (const n of nuevos) {
      const correlativo = n.correlativo?.trim()
        || siguienteCorrelativo(usados, n.tipo, n.disciplina, estandar)
      const revision = n.revision?.trim() || 'A'
      const { codigo } = sugerirCodigo({
        proyecto: proyecto as ProyectoParaCodigo,
        tipo: n.tipo, disciplina: n.disciplina, correlativo, revision,
      })

      creados.push(await prisma.proyectoEntregable.create({
        data: {
          proyectoId: id,
          tipo: n.tipo.trim(),
          disciplina: n.disciplina.trim(),
          correlativo,
          codigo,
          revision,
          titulo: n.titulo.trim(),
          formato: n.formato ?? 'Digital',
          fechaProgramada: n.fechaProgramada ? new Date(n.fechaProgramada) : null,
          origenSeccion: n.origenSeccion ?? null,
          orden: ++orden,
        },
      }))
      usados.push({ tipo: n.tipo, disciplina: n.disciplina, correlativo })
    }

    return NextResponse.json(creados, { status: 201 })
  } catch (error) {
    console.error('Error al crear entregables:', error)
    return NextResponse.json({ error: 'Error al crear entregables' }, { status: 500 })
  }
}
