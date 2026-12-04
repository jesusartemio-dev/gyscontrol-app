/**
 * POST /api/pedido-equipo/desde-archivo
 *
 * Lee una lista de materiales (foto de un cuaderno, captura de WhatsApp, PDF o
 * Excel) y devuelve las líneas ya emparejadas contra el catálogo de equipos.
 *
 * NO crea nada. Devuelve una propuesta para revisar; el alta va por
 * `desde-archivo/confirmar`. Separado a propósito: la lectura puede fallar o
 * leer mal un calibre, y un pedido que se manda a comprar sin que nadie lo
 * mire es más caro que teclear los ítems a mano.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tieneRol } from '@/lib/auth/roles'
import { prisma } from '@/lib/prisma'
import { isIAFeatureEnabled } from '@/lib/agente/featureFlags'
import { mensajeErrorIA } from '@/lib/ia/errorIA'
import {
  clasificarArchivo,
  extraerItemsPedido,
  MAX_TAMANO,
} from '@/lib/pedidos/extraerItemsPedido'
import { emparejarLineas, type EquipoCatalogo } from '@/lib/pedidos/matchCatalogo'
import { ROLES_ITEM_PEDIDO } from '@/lib/pedidos/rolesPedidoArchivo'

export const maxDuration = 120

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ROLES_ITEM_PEDIDO)) {
      return NextResponse.json(
        { error: 'No tienes permiso para agregar ítems a un pedido' },
        { status: 403 },
      )
    }
    if (!(await isIAFeatureEnabled('pedidoDesdeArchivo'))) {
      return NextResponse.json(
        { error: 'La lectura de pedidos desde foto o Excel está deshabilitada por el administrador.' },
        { status: 403 },
      )
    }

    const formData = await request.formData()
    const file = formData.get('file')
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Falta el archivo' }, { status: 400 })
    }
    if (file.size === 0) {
      return NextResponse.json({ error: 'El archivo está vacío' }, { status: 400 })
    }
    if (file.size > MAX_TAMANO) {
      return NextResponse.json(
        { error: `El archivo pesa ${(file.size / 1024 / 1024).toFixed(1)} MB. El máximo es 20 MB.` },
        { status: 400 },
      )
    }

    const fuente = clasificarArchivo(file.type, file.name)
    if (!fuente) {
      return NextResponse.json(
        { error: `Formato no soportado (${file.type || 'desconocido'}). Se aceptan fotos (JPG, PNG, WEBP), PDF y Excel.` },
        { status: 400 },
      )
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    // El catálogo se lee completo y sin filtrar por estado: solo 193 de 2961
    // ítems están en 'activo', así que filtrar esconde casi todo el catálogo.
    const catalogo = await prisma.catalogoEquipo.findMany({
      select: {
        id: true,
        codigo: true,
        descripcion: true,
        marca: true,
        precioInterno: true,
        precioLogistica: true,
        unidad: { select: { nombre: true } },
        categoriaEquipo: { select: { nombre: true } },
      },
    })

    const equipos: EquipoCatalogo[] = catalogo.map(c => ({
      id: c.id,
      codigo: c.codigo,
      descripcion: c.descripcion,
      marca: c.marca,
      unidadNombre: c.unidad?.nombre ?? 'und',
      categoriaNombre: c.categoriaEquipo?.nombre ?? '',
      precioInterno: c.precioInterno,
      precioLogistica: c.precioLogistica,
    }))

    const extraccion = await extraerItemsPedido({
      buffer,
      mime: file.type,
      nombre: file.name,
      fuente,
      userId: session.user.id,
    })

    if (extraccion.lineas.length === 0) {
      return NextResponse.json(
        { error: 'No se encontró ninguna lista de materiales en el archivo. Revisa que la foto esté enfocada y que se lea la lista completa.' },
        { status: 422 },
      )
    }

    const lineas = emparejarLineas(extraccion.lineas, equipos)

    const unidades = await prisma.unidad.findMany({
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
    })

    return NextResponse.json({
      fuente,
      modelo: extraccion.modelo,
      archivo: file.name,
      lineas,
      unidades,
      resumen: {
        total: lineas.length,
        enCatalogo: lineas.filter(l => l.sugeridoId !== null).length,
        porRevisar: lineas.filter(l => l.sugeridoId === null).length,
        lecturaDudosa: lineas.filter(l => l.confianzaLectura === 'baja').length,
      },
    })
  } catch (error) {
    console.error('[pedido-desde-archivo] error:', error)
    return NextResponse.json(
      { error: mensajeErrorIA(error, 'Error al leer el archivo') },
      { status: 500 },
    )
  }
}
