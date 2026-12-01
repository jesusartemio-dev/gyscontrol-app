/**
 * Lo que hace falta para redactar un correo al cliente de este proyecto:
 * los datos que van en el asunto, a quién se le escribe y quién firma.
 */
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { nombreOficial, tieneNombreLegal } from '@/lib/personas/nombrePersona'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

    const { id } = await params
    const proyecto = await prisma.proyecto.findUnique({
      where: { id },
      select: {
        id: true, codigo: true, nombre: true, codigoPEP: true, ordenCompraCliente: true,
        cliente: { select: { id: true, nombre: true, correo: true } },
        gestor: { select: { name: true, email: true } },
        // El personal del proyecto, para la tabla del correo de ingreso a
        // sala eléctrica. El cargo sale del organigrama y no de la planilla:
        // Nelson es «TÉCNICO SEMI SENIOR B DE CONSTRUCCIÓN» en recursos
        // humanos y «Supervisor de Campo» en el proyecto, que es lo que el
        // cliente espera leer.
        orgNodos: {
          where: { userId: { not: null } },
          orderBy: { orden: 'asc' },
          select: {
            userId: true,
            cargoLabel: true,
            empresaOverride: true,
            user: {
              select: {
                name: true,
                empleado: { select: { documentoIdentidad: true, apellidos: true, nombres: true } },
              },
            },
          },
        },
        // Los contactos que ya están ligados a este proyecto van primero: son
        // los que de verdad reciben sus correos.
        contactosCliente: {
          select: {
            rolEnProyecto: true,
            crmContacto: { select: { id: true, nombre: true, cargo: true, email: true, esDecisionMaker: true } },
          },
        },
      },
    })
    if (!proyecto) return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 })

    const delProyecto = proyecto.contactosCliente
      .filter(c => c.crmContacto.email)
      .map(c => ({
        id: c.crmContacto.id,
        nombre: c.crmContacto.nombre,
        cargo: c.crmContacto.cargo,
        email: c.crmContacto.email!,
        rol: c.rolEnProyecto,
        enProyecto: true,
      }))

    // Los demás contactos del cliente: no están asignados a este proyecto
    // pero suelen ir en copia, así que se ofrecen sin marcar.
    const yaEstan = new Set(delProyecto.map(c => c.id))
    const otros = proyecto.cliente
      ? (await prisma.crmContactoCliente.findMany({
          where: { clienteId: proyecto.cliente.id, email: { not: null } },
          select: { id: true, nombre: true, cargo: true, email: true, esDecisionMaker: true },
          orderBy: { nombre: 'asc' },
        }))
          .filter(c => !yaEstan.has(c.id))
          .map(c => ({ ...c, email: c.email!, rol: null, enProyecto: false }))
      : []

    // El equipo de GYS que suele ir en copia.
    const interno = await prisma.user.findMany({
      where: { role: { in: ['admin', 'gerente', 'gestor', 'coordinador', 'proyectos'] }, email: { not: '' } },
      select: { id: true, name: true, email: true },
      orderBy: { name: 'asc' },
    })

    // Una persona puede ocupar varios nodos del organigrama; en la tabla de
    // ingreso va una sola vez, con el primer cargo que se le asignó.
    const vistos = new Set<string>()
    const personalProyecto = proyecto.orgNodos
      .filter(n => {
        if (!n.userId || !n.user?.name || vistos.has(n.userId)) return false
        vistos.add(n.userId)
        return true
      })
      .map(n => ({
        userId: n.userId!,
        // El corto para elegir a la persona en pantalla y el oficial para la
        // tabla que ve Nexa. Sin nombre legal cargado, el oficial cae al
        // corto: queda incompleto pero identifica a quién se refiere.
        nombre: n.user!.name!,
        nombreOficial: nombreOficial(n.user!.empleado, n.user!.name),
        tieneNombreLegal: tieneNombreLegal(n.user!.empleado),
        cargo: n.cargoLabel,
        empresa: n.empresaOverride ?? 'GYS CONTROL INDUSTRIAL',
        dni: n.user!.empleado?.documentoIdentidad ?? null,
      }))

    return NextResponse.json({
      personalProyecto,
      proyecto: {
        id: proyecto.id,
        codigo: proyecto.codigo,
        nombre: proyecto.nombre,
        codigoPEP: proyecto.codigoPEP,
        ordenCompraCliente: proyecto.ordenCompraCliente,
        clienteNombre: proyecto.cliente?.nombre ?? null,
        clienteCorreo: proyecto.cliente?.correo ?? null,
      },
      contactosCliente: [...delProyecto, ...otros],
      equipoGys: interno,
      yo: { nombre: session.user.name ?? null, email: session.user.email ?? null },
    })
  } catch (error) {
    console.error('Error al cargar el contexto del correo:', error)
    return NextResponse.json({ error: 'Error al cargar el contexto' }, { status: 500 })
  }
}
