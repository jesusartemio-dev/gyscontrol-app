import { tieneRol } from '@/lib/auth/roles'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

// Almuerzo de campo del cliente: uno solo por cliente (el pasaje es por persona).
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

    const clienteId = new URL(req.url).searchParams.get('clienteId')
    if (!clienteId) return NextResponse.json({ error: 'clienteId es requerido' }, { status: 400 })

    const cliente = await prisma.cliente.findUnique({
      where: { id: clienteId },
      select: { id: true, costoAlmuerzoCampo: true },
    })
    if (!cliente) return NextResponse.json({ error: 'Cliente no encontrado' }, { status: 404 })
    return NextResponse.json(cliente)
  } catch (error) {
    console.error('Error al obtener almuerzo del cliente:', error)
    return NextResponse.json({ error: 'Error al obtener almuerzo del cliente' }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    if (!tieneRol(session, ['admin', 'gerente'])) return NextResponse.json({ error: 'Sin permisos' }, { status: 403 })

    const payload = await req.json()
    if (!payload.clienteId) return NextResponse.json({ error: 'clienteId es requerido' }, { status: 400 })

    const monto = payload.costoAlmuerzoCampo === null || payload.costoAlmuerzoCampo === '' ? null : Number(payload.costoAlmuerzoCampo)
    if (monto !== null && (!Number.isFinite(monto) || monto < 0)) {
      return NextResponse.json({ error: 'El almuerzo debe ser un número mayor o igual a 0' }, { status: 400 })
    }

    const existe = await prisma.cliente.findUnique({ where: { id: payload.clienteId }, select: { id: true } })
    if (!existe) return NextResponse.json({ error: 'Cliente no encontrado' }, { status: 404 })

    const cliente = await prisma.cliente.update({
      where: { id: payload.clienteId },
      data: { costoAlmuerzoCampo: monto, updatedAt: new Date() },
      select: { id: true, costoAlmuerzoCampo: true },
    })
    return NextResponse.json(cliente)
  } catch (error) {
    console.error('Error al guardar almuerzo del cliente:', error)
    return NextResponse.json({ error: 'Error al guardar almuerzo del cliente' }, { status: 500 })
  }
}
