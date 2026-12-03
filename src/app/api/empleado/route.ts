import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tieneRol } from '@/lib/auth/roles'
import {
  INCLUDE_FICHA_COMPLETA, ROLES_FICHA_BASICA, ROLES_FICHA_COMPLETA, SELECT_FICHA_BASICA,
} from '@/lib/auth/empleadoAcceso'

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const userId = searchParams.get('userId')

    // Consultar la ficha propia siempre se puede, aunque el rol no tenga
    // acceso a la lista: es su dato.
    const esPropia = !!userId && userId === session.user.id
    if (!esPropia && !tieneRol(session, ROLES_FICHA_BASICA)) {
      return NextResponse.json({ error: 'Sin permisos para ver el personal' }, { status: 403 })
    }

    // La parte económica (sueldos, tarifa) y los datos de casa solo salen para
    // RRHH. El resto de la aplicación necesita la lista, no la planilla.
    const completa = tieneRol(session, ROLES_FICHA_COMPLETA)

    const where = userId ? { userId } : {}

    const data = await prisma.empleado.findMany({
      where,
      ...(completa ? { include: INCLUDE_FICHA_COMPLETA } : { select: SELECT_FICHA_BASICA }),
      orderBy: [
        { activo: 'desc' },
        { user: { name: 'asc' } }
      ]
    })
    return NextResponse.json(data)
  } catch (error) {
    console.error('❌ Error en GET /empleado:', error)
    return NextResponse.json({ error: 'Error al listar empleados' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ROLES_FICHA_COMPLETA)) {
      return NextResponse.json({ error: 'Sin permisos para crear fichas de personal' }, { status: 403 })
    }

    const body = await req.json()

    // Verificar si ya existe un empleado para este usuario
    const existente = await prisma.empleado.findUnique({
      where: { userId: body.userId }
    })

    if (existente) {
      return NextResponse.json(
        { message: 'Ya existe un registro de empleado para este usuario' },
        { status: 400 }
      )
    }

    const data = await prisma.empleado.create({
      data: {
        userId: body.userId,
        cargoId: body.cargoId || null,
        departamentoId: body.departamentoId || null,
        sueldoPlanilla: body.sueldoPlanilla ? parseFloat(body.sueldoPlanilla) : null,
        sueldoHonorarios: body.sueldoHonorarios ? parseFloat(body.sueldoHonorarios) : null,
        regimenLaboral: body.regimenLaboral === 'general' ? 'general' : 'mype',
        tipoPersonal: body.tipoPersonal === 'tercero' ? 'tercero' : 'planilla',
        tarifaDia: body.tarifaDia ? parseFloat(body.tarifaDia) : null,
        monedaTarifa: body.monedaTarifa === 'USD' ? 'USD' : 'PEN',
        fechaIngreso: body.fechaIngreso ? new Date(body.fechaIngreso) : null,
        fechaCese: body.fechaCese ? new Date(body.fechaCese) : null,
        activo: body.activo ?? true,
        apellidos: body.apellidos?.trim() || null,
        nombres: body.nombres?.trim() || null,
        documentoIdentidad: body.documentoIdentidad,
        cip: body.cip || null,
        telefono: body.telefono,
        direccion: body.direccion,
        contactoEmergencia: body.contactoEmergencia,
        telefonoEmergencia: body.telefonoEmergencia,
        observaciones: body.observaciones,
      },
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
    console.error('❌ Error en POST /empleado:', error)
    return NextResponse.json({ error: 'Error al crear empleado' }, { status: 500 })
  }
}
