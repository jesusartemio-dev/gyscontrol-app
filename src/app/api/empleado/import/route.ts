import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
// El mismo tipo que produce el lector del Excel. Acá había una copia a mano
// que ya se había quedado atrás: marcaba `activo` como obligatorio, que es
// justo la diferencia que hacía que un archivo sin columna Estado reactivara
// a los cesados.
import type { EmpleadoImportado } from '@/lib/utils/empleadoExcel'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tieneRol } from '@/lib/auth/roles'
import { ROLES_FICHA_COMPLETA } from '@/lib/auth/empleadoAcceso'

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ROLES_FICHA_COMPLETA)) {
      return NextResponse.json({ error: 'Sin permisos para importar personal' }, { status: 403 })
    }

    const { empleados } = await request.json() as { empleados: EmpleadoImportado[] }

    if (!Array.isArray(empleados) || empleados.length === 0) {
      return NextResponse.json(
        { error: 'No se proporcionaron empleados para importar' },
        { status: 400 }
      )
    }

    // Obtener todos los cargos y departamentos para buscar por nombre
    const [cargos, departamentos] = await Promise.all([
      prisma.cargo.findMany({ where: { activo: true } }),
      prisma.departamento.findMany({ where: { activo: true } })
    ])

    const resultados = {
      creados: 0,
      actualizados: 0,
      errores: [] as string[]
    }

    for (const emp of empleados) {
      try {
        // Validar email requerido
        if (!emp.email || emp.email.trim() === '') {
          resultados.errores.push('Empleado sin email')
          continue
        }

        // Buscar usuario por email
        const usuario = await prisma.user.findUnique({
          where: { email: emp.email.toLowerCase().trim() }
        })

        if (!usuario) {
          resultados.errores.push(`Usuario no encontrado: ${emp.email}`)
          continue
        }

        // Buscar cargo por nombre (case insensitive)
        let cargoId: string | undefined
        if (emp.cargo) {
          const cargo = cargos.find(c =>
            c.nombre.toLowerCase() === emp.cargo!.toLowerCase()
          )
          if (cargo) {
            cargoId = cargo.id
          } else {
            resultados.errores.push(`Cargo no encontrado para ${emp.email}: ${emp.cargo}`)
          }
        }

        // Buscar departamento por nombre (case insensitive)
        let departamentoId: string | undefined
        if (emp.departamento) {
          const depto = departamentos.find(d =>
            d.nombre.toLowerCase() === emp.departamento!.toLowerCase()
          )
          if (depto) {
            departamentoId = depto.id
          } else {
            resultados.errores.push(`Departamento no encontrado para ${emp.email}: ${emp.departamento}`)
          }
        }

        // Verificar si ya existe como empleado
        const empleadoExiste = await prisma.empleado.findUnique({
          where: { userId: usuario.id }
        })

        // Solo los campos que el archivo trae. Antes se armaba el objeto
        // completo y lo ausente iba como `null`, así que subir un Excel con
        // dos columnas le borraba a cada fila el teléfono, la dirección, las
        // observaciones y el sueldo, y reactivaba a los cesados. Prisma
        // ignora las claves `undefined`, así que dejarlas fuera deja el dato
        // como estaba. Es el mismo criterio del PUT de /api/empleado/[id].
        const dataEmpleado = {
          ...(cargoId !== undefined && { cargoId }),
          ...(departamentoId !== undefined && { departamentoId }),
          ...(emp.apellidos !== undefined && { apellidos: emp.apellidos.trim() || null }),
          ...(emp.nombres !== undefined && { nombres: emp.nombres.trim() || null }),
          ...(emp.sueldoPlanilla !== undefined && { sueldoPlanilla: emp.sueldoPlanilla || null }),
          ...(emp.sueldoHonorarios !== undefined && { sueldoHonorarios: emp.sueldoHonorarios || null }),
          ...(emp.asignacionFamiliar !== undefined && { asignacionFamiliar: emp.asignacionFamiliar }),
          ...(emp.emo !== undefined && { emo: emp.emo }),
          ...(emp.fechaIngreso !== undefined && { fechaIngreso: new Date(emp.fechaIngreso) }),
          ...(emp.documentoIdentidad !== undefined && { documentoIdentidad: emp.documentoIdentidad.trim() || null }),
          ...(emp.telefono !== undefined && { telefono: emp.telefono.trim() || null }),
          ...(emp.direccion !== undefined && { direccion: emp.direccion.trim() || null }),
          ...(emp.observaciones !== undefined && { observaciones: emp.observaciones.trim() || null }),
          ...(emp.activo !== undefined && { activo: emp.activo }),
        }

        if (empleadoExiste) {
          // Actualizar empleado existente
          await prisma.empleado.update({
            where: { id: empleadoExiste.id },
            data: dataEmpleado
          })
          resultados.actualizados++
        } else {
          // Al crear sí hacen falta los valores por defecto del modelo: una
          // ficha nueva sin estado se da por activa, que es lo esperable.
          await prisma.empleado.create({
            data: {
              userId: usuario.id,
              activo: emp.activo ?? true,
              ...dataEmpleado
            }
          })
          resultados.creados++
        }
      } catch (error) {
        console.error(`Error al procesar empleado ${emp.email}:`, error)
        resultados.errores.push(`Error al procesar empleado: ${emp.email}`)
      }
    }

    const mensaje = [
      resultados.creados > 0 ? `${resultados.creados} creados` : null,
      resultados.actualizados > 0 ? `${resultados.actualizados} actualizados` : null
    ].filter(Boolean).join(', ')

    return NextResponse.json({
      message: `Importación completada: ${mensaje || 'sin cambios'}`,
      creados: resultados.creados,
      actualizados: resultados.actualizados,
      total: empleados.length,
      errores: resultados.errores.length > 0 ? resultados.errores : undefined
    })
  } catch (error) {
    console.error('❌ Error en POST /empleado/import:', error)
    return NextResponse.json(
      { error: 'Error al procesar la importación' },
      { status: 500 }
    )
  }
}
