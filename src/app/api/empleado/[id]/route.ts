import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tieneRol } from '@/lib/auth/roles'
import {
  CAMPOS_TALLA, INCLUDE_FICHA_COMPLETA, ROLES_FICHA_BASICA, ROLES_FICHA_COMPLETA,
  SELECT_FICHA_BASICA,
} from '@/lib/auth/empleadoAcceso'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ROLES_FICHA_BASICA)) {
      return NextResponse.json({ error: 'Sin permisos para ver el personal' }, { status: 403 })
    }
    const completa = tieneRol(session, ROLES_FICHA_COMPLETA)

    const { id } = await params
    const data = await prisma.empleado.findUnique({
      where: { id },
      ...(completa ? { include: INCLUDE_FICHA_COMPLETA } : { select: SELECT_FICHA_BASICA }),
    })

    if (!data) {
      return NextResponse.json({ error: 'Empleado no encontrado' }, { status: 404 })
    }

    return NextResponse.json(data)
  } catch (error) {
    console.error('❌ Error al obtener empleado:', error)
    return NextResponse.json({ error: 'Error al obtener empleado' }, { status: 500 })
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ROLES_FICHA_BASICA)) {
      return NextResponse.json({ error: 'Sin permisos para editar el personal' }, { status: 403 })
    }

    const { id } = await params
    const body = await req.json()

    // Seguridad mantiene las tallas desde /seguridad/empleados; el resto de la
    // ficha —sueldo, régimen, fechas, documentos— es solo de RRHH.
    if (!tieneRol(session, ROLES_FICHA_COMPLETA)) {
      const ajenos = Object.keys(body).filter(k => !CAMPOS_TALLA.includes(k as any))
      if (ajenos.length) {
        return NextResponse.json(
          { error: `Solo se pueden editar las tallas. Sobra: ${ajenos.join(', ')}` },
          { status: 403 }
        )
      }
    }

    const updateData: Record<string, unknown> = {}

    if (body.cargoId !== undefined) updateData.cargoId = body.cargoId || null
    if (body.departamentoId !== undefined) updateData.departamentoId = body.departamentoId || null
    if (body.sueldoPlanilla !== undefined) updateData.sueldoPlanilla = body.sueldoPlanilla ? parseFloat(body.sueldoPlanilla) : null
    if (body.sueldoHonorarios !== undefined) updateData.sueldoHonorarios = body.sueldoHonorarios ? parseFloat(body.sueldoHonorarios) : null
    if (body.regimenLaboral !== undefined) updateData.regimenLaboral = body.regimenLaboral === 'general' ? 'general' : 'mype'
    if (body.tipoPersonal !== undefined) updateData.tipoPersonal = body.tipoPersonal === 'tercero' ? 'tercero' : 'planilla'
    if (body.tarifaDia !== undefined) updateData.tarifaDia = body.tarifaDia ? parseFloat(body.tarifaDia) : null
    if (body.monedaTarifa !== undefined) updateData.monedaTarifa = body.monedaTarifa === 'USD' ? 'USD' : 'PEN'
    if (body.fechaIngreso !== undefined) updateData.fechaIngreso = body.fechaIngreso ? new Date(body.fechaIngreso) : null
    if (body.fechaCese !== undefined) updateData.fechaCese = body.fechaCese ? new Date(body.fechaCese) : null
    if (body.activo !== undefined) updateData.activo = body.activo
    if (body.apellidos !== undefined) updateData.apellidos = body.apellidos?.trim() || null
    if (body.nombres !== undefined) updateData.nombres = body.nombres?.trim() || null
    if (body.documentoIdentidad !== undefined) updateData.documentoIdentidad = body.documentoIdentidad
    if (body.cip !== undefined) updateData.cip = body.cip || null
    if (body.telefono !== undefined) updateData.telefono = body.telefono
    if (body.direccion !== undefined) updateData.direccion = body.direccion
    if (body.contactoEmergencia !== undefined) updateData.contactoEmergencia = body.contactoEmergencia
    if (body.telefonoEmergencia !== undefined) updateData.telefonoEmergencia = body.telefonoEmergencia
    if (body.observaciones !== undefined) updateData.observaciones = body.observaciones
    if (body.tallaCamisa !== undefined) updateData.tallaCamisa = body.tallaCamisa || null
    if (body.tallaPantalon !== undefined) updateData.tallaPantalon = body.tallaPantalon || null
    if (body.tallaCalzado !== undefined) updateData.tallaCalzado = body.tallaCalzado || null
    if (body.tallaCasco !== undefined) updateData.tallaCasco = body.tallaCasco || null

    const data = await prisma.empleado.update({
      where: { id },
      data: updateData,
      include: {
        cargo: true,
        departamento: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          }
        }
      }
    })
    return NextResponse.json(data)
  } catch (error) {
    console.error('❌ Error al actualizar empleado:', error)
    return NextResponse.json({ error: 'Error al actualizar empleado' }, { status: 500 })
  }
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ROLES_FICHA_COMPLETA)) {
      return NextResponse.json({ error: 'Sin permisos para borrar fichas de personal' }, { status: 403 })
    }

    const { id } = await params

    // Verificar si tiene composiciones de recurso asociadas
    const empleado = await prisma.empleado.findUnique({
      where: { id },
      include: { recursoComposiciones: true }
    })

    if (empleado?.recursoComposiciones.length) {
      return NextResponse.json(
        { message: 'No se puede eliminar: el empleado está asignado a recursos' },
        { status: 400 }
      )
    }

    await prisma.empleado.delete({
      where: { id },
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('❌ Error al eliminar empleado:', error)
    return NextResponse.json({ error: 'Error al eliminar empleado' }, { status: 500 })
  }
}
