import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tieneRol } from '@/lib/auth/roles'
import { prisma } from '@/lib/prisma'
import { costoDeCompra } from '@/lib/epp/costoCompra'
import { esItemEpp } from '@/lib/epp/esItemEpp'
import { leerDetalle, quitarPersonas } from '@/lib/epp/personaEnDetalle'
import type { PersonaBuscable } from '@/lib/epp/personaEnDetalle'
import { sugerirCatalogoEpp } from '@/lib/epp/sugerirCatalogoEpp'
import { nombreOficial, tieneNombreLegal } from '@/lib/personas/nombrePersona'

/**
 * GET /api/seguridad/epp/por-asignar?desde&hasta
 *
 * El EPP comprado al que todavía no se le asignó dueño.
 *
 * Existe porque las entregas de EPP nunca se registraron: hay 234 ítems de
 * pedido con 523 unidades compradas y cero entregas, así que el reporte de
 * consumo que pide Nexa — una fila por persona, con su DNI y su puesto — no
 * tiene de dónde salir. Lo que sí hay es el nombre de la persona escrito en el
 * detalle del pedido en dos de cada tres casos, y de ahí sale el precargado.
 *
 * Devuelve propuestas, nunca hechos: quién recibió un EPP lo confirma el SSOMA
 * en la pantalla de asignación, y recién ahí se graba la entrega.
 */
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ['admin', 'gerente', 'seguridad'])) {
      return NextResponse.json({ error: 'Sin permisos' }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const desde = searchParams.get('desde') ? new Date(searchParams.get('desde')!) : null
    const hasta = searchParams.get('hasta') ? new Date(searchParams.get('hasta')!) : null
    // Por defecto solo lo que falta; con `todo=1` también lo ya asignado, para
    // poder revisar lo cargado.
    const incluirAsignados = searchParams.get('todo') === '1'

    const [crudos, catalogo, planillaRaw] = await Promise.all([
      prisma.pedidoEquipoItem.findMany({
        where: {
          ...(desde || hasta
            ? {
                pedidoEquipo: {
                  fechaPedido: { ...(desde && { gte: desde }), ...(hasta && { lte: hasta }) },
                },
              }
            : {}),
        },
        select: {
          id: true, codigo: true, descripcion: true, unidad: true,
          cantidadPedida: true, cantidadAtendida: true,
          precioUnitario: true, precioUnitarioMoneda: true,
          costoRealUnitario: true, costoRealMoneda: true,
          catalogoEppId: true,
          catalogoEpp: { select: { id: true, codigo: true, subcategoria: true, requiereTalla: true } },
          // La imputación del ítem gana sobre la del pedido padre.
          proyecto: { select: { id: true, codigo: true, nombre: true, areaSeccion: true } },
          centroCosto: { select: { id: true, nombre: true } },
          pedidoEquipo: {
            select: {
              codigo: true, nombre: true, observacion: true, fechaPedido: true,
              proyecto: { select: { id: true, codigo: true, nombre: true, areaSeccion: true } },
              centroCosto: { select: { id: true, nombre: true } },
            },
          },
          entregasEppItems: { select: { cantidad: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.catalogoEPP.findMany({
        where: { activo: true },
        select: { id: true, codigo: true, descripcion: true, marca: true, subcategoria: true, requiereTalla: true },
        orderBy: { codigo: 'asc' },
      }),
      // Toda la planilla, no solo los activos: hay EPP entregado a gente que
      // después cesó, y el histórico tiene que poder nombrarla.
      prisma.empleado.findMany({
        select: {
          id: true, activo: true, tipoPersonal: true, documentoIdentidad: true,
          apellidos: true, nombres: true,
          user: { select: { name: true } },
          cargo: { select: { nombre: true } },
        },
      }),
    ])

    const planilla: PersonaBuscable[] = planillaRaw
      .filter(e => e.user?.name)
      .map(e => ({
        empleadoId: e.id,
        nombre: e.user!.name!,
        apellidos: e.apellidos,
        nombres: e.nombres,
      }))
    const fichaPorId = new Map(planillaRaw.map(e => [e.id, e]))

    const candidatos = crudos
      .filter(it => esItemEpp(it.descripcion, it.catalogoEppId))
      .map(it => {
        const cantidad = it.cantidadAtendida ?? it.cantidadPedida
        const yaAsignada = it.entregasEppItems.reduce((s, x) => s + x.cantidad, 0)

        // El nombre puede estar en el detalle del ítem o, si no, en el título u
        // observación del pedido («EPPs Rafael», «ADQUISICIÓN DE EPP LIMPE
        // RAUL y AGUILAR EDY»).
        const delItem = leerDetalle(it.descripcion, planilla)
        const contexto = [it.pedidoEquipo.nombre, it.pedidoEquipo.observacion].filter(Boolean).join(' | ')
        const lectura = delItem.personas.length || !contexto
          ? delItem
          : { ...leerDetalle(contexto, planilla), talla: delItem.talla }

        const proyecto = it.proyecto ?? it.pedidoEquipo.proyecto
        const centroCosto = it.centroCosto ?? it.pedidoEquipo.centroCosto

        return {
          pedidoItemId: it.id,
          codigo: it.codigo,
          descripcion: it.descripcion,
          unidad: it.unidad,
          pedido: {
            codigo: it.pedidoEquipo.codigo,
            titulo: it.pedidoEquipo.nombre,
            observacion: it.pedidoEquipo.observacion,
            fecha: it.pedidoEquipo.fechaPedido,
          },
          imputacion: proyecto
            ? { tipo: 'proyecto' as const, id: proyecto.id, label: proyecto.codigo, areaNexa: proyecto.areaSeccion }
            : centroCosto
            ? { tipo: 'centro' as const, id: centroCosto.id, label: centroCosto.nombre, areaNexa: null }
            : null,
          cantidad,
          yaAsignada,
          pendiente: Math.max(0, cantidad - yaAsignada),
          ...costoDeCompra(it),
          catalogo: it.catalogoEpp,
          sugerenciaCatalogo: it.catalogoEppId
            ? null
            : sugerirCatalogoEpp(quitarPersonas(it.descripcion, lectura), catalogo),
          talla: lectura.talla,
          marcadoTercero: lectura.marcadoTercero,
          personasSugeridas: lectura.personas.map(p => {
            const f = fichaPorId.get(p.empleadoId)
            return {
              empleadoId: p.empleadoId,
              nombre: p.nombre,
              nombreOficial: nombreOficial({ apellidos: f?.apellidos, nombres: f?.nombres }, p.nombre),
              confianza: p.confianza,
              coincidencia: p.coincidencia,
              dni: f?.documentoIdentidad ?? null,
              tieneNombreLegal: tieneNombreLegal({ apellidos: f?.apellidos, nombres: f?.nombres }),
              esTercero: f?.tipoPersonal === 'tercero',
              activo: f?.activo ?? false,
              cargo: f?.cargo?.nombre ?? null,
              otros: p.otros ?? [],
            }
          }),
        }
      })
      .filter(c => incluirAsignados || c.pendiente > 0)

    const unidadesPendientes = candidatos.reduce((s, c) => s + c.pendiente, 0)

    return NextResponse.json({
      candidatos,
      resumen: {
        items: candidatos.length,
        unidadesPendientes,
        conPersonaSugerida: candidatos.filter(c => c.personasSugeridas.length > 0).length,
        sinDestinoEnCatalogo: candidatos.filter(c => !c.catalogo && !c.sugerenciaCatalogo).length,
      },
      catalogo,
      planilla: planillaRaw
        .filter(e => e.user?.name)
        .map(e => ({
          empleadoId: e.id,
          nombre: e.user!.name!,
          nombreOficial: nombreOficial({ apellidos: e.apellidos, nombres: e.nombres }, e.user!.name!),
          dni: e.documentoIdentidad,
          cargo: e.cargo?.nombre ?? null,
          esTercero: e.tipoPersonal === 'tercero',
          activo: e.activo,
        }))
        .sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre)),
    })
  } catch (error: any) {
    console.error('Error en EPP por asignar:', error)
    return NextResponse.json({ error: error?.message || 'Error al listar EPP por asignar' }, { status: 500 })
  }
}
