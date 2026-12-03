import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tieneRol } from '@/lib/auth/roles'
import { prisma } from '@/lib/prisma'
import ExcelJS from 'exceljs'
import {
  armarFilasConsumoEpp, clavePuesto, COLUMNAS_NEXA, filaComoArreglo,
} from '@/lib/epp/reporteConsumoEpp'
import type { FilaConsumoEpp, PuestosPorProyecto } from '@/lib/epp/reporteConsumoEpp'

export const maxDuration = 60

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

/** `Julio.2026`, como nombra seguridad las hojas de su planilla. */
const nombreHoja = (fecha: Date) => `${MESES[fecha.getMonth()]}.${fecha.getFullYear()}`

async function cargarFilas(desde: Date, hasta: Date): Promise<FilaConsumoEpp[]> {
  const items = await prisma.entregaEPPItem.findMany({
    where: { fechaEntrega: { gte: desde, lte: hasta } },
    select: {
      cantidad: true, costoUnitario: true, costoMoneda: true, talla: true, fechaEntrega: true,
      catalogoEpp: {
        select: { codigo: true, descripcion: true, marca: true, subcategoria: true, subtipoNexa: true },
      },
      entrega: {
        select: {
          numero: true,
          empleado: {
            select: {
              documentoIdentidad: true, apellidos: true, nombres: true,
              user: { select: { id: true, name: true } },
              cargo: { select: { nombre: true } },
            },
          },
          proyecto: { select: { id: true, codigo: true, areaSeccion: true } },
          centroCosto: { select: { nombre: true } },
        },
      },
    },
    orderBy: { fechaEntrega: 'asc' },
  })

  // El puesto que se le informa al cliente vive en el organigrama, no en la
  // ficha: se arma el mapa (proyecto, persona) → puesto de una sola vez.
  const asignaciones = await prisma.personalProyecto.findMany({
    where: { puestoId: { not: null } },
    select: {
      proyectoId: true, userId: true, activo: true,
      puesto: { select: { nombre: true } },
    },
    orderBy: { fechaAsignacion: 'desc' },
  })
  const puestos: PuestosPorProyecto = new Map()
  for (const a of asignaciones) {
    if (!a.puesto) continue
    const clave = clavePuesto(a.proyectoId, a.userId)
    if (!puestos.has(clave)) puestos.set(clave, a.puesto.nombre.toUpperCase())
    // Respaldo para el EPP sin proyecto imputado: el puesto más reciente que
    // tenga la persona en cualquier organigrama.
    const suelta = clavePuesto(null, a.userId)
    if (!puestos.has(suelta) && a.activo) puestos.set(suelta, a.puesto.nombre.toUpperCase())
  }

  return armarFilasConsumoEpp(items, puestos)
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ['admin', 'gerente', 'gestor', 'seguridad'])) {
      return NextResponse.json({ error: 'Sin permisos' }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const hasta = searchParams.get('hasta') ? new Date(searchParams.get('hasta')!) : new Date()
    const desde = searchParams.get('desde')
      ? new Date(searchParams.get('desde')!)
      : new Date(hasta.getFullYear(), 0, 1)
    const formato = searchParams.get('formato') ?? 'json'

    const filas = await cargarFilas(desde, hasta)

    if (formato !== 'xlsx') {
      return NextResponse.json({
        desde, hasta,
        filas,
        resumen: {
          filas: filas.length,
          unidades: filas.reduce((s, f) => s + f.cantidad, 0),
          importePEN: Number(filas.filter(f => f.moneda !== 'USD').reduce((s, f) => s + (f.importeML ?? 0), 0).toFixed(2)),
          importeUSD: Number(filas.filter(f => f.moneda === 'USD').reduce((s, f) => s + (f.importeML ?? 0), 0).toFixed(2)),
          incompletas: filas.filter(f => f._faltantes.length > 0).length,
        },
      })
    }

    // Una hoja por mes, como la planilla que se envía hoy.
    const porMes = new Map<string, FilaConsumoEpp[]>()
    for (const f of filas) {
      const hoja = nombreHoja(f._fecha)
      porMes.set(hoja, [...(porMes.get(hoja) ?? []), f])
    }

    const libro = new ExcelJS.Workbook()
    libro.creator = 'GySControl'
    libro.created = new Date()

    if (porMes.size === 0) porMes.set(nombreHoja(hasta), [])

    for (const [hoja, deLMes] of porMes) {
      const ws = libro.addWorksheet(hoja)
      ws.addRow([...COLUMNAS_NEXA])
      const cabecera = ws.lastRow!
      cabecera.font = { bold: true }
      cabecera.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }
      const anchos = [10, 12, 9, 18, 34, 30, 38, 10, 26, 24, 26]
      anchos.forEach((a, i) => { ws.getColumn(i + 1).width = a })

      for (const f of deLMes) {
        ws.addRow(filaComoArreglo(f))
        // Lo que va incompleto se marca en ámbar: es más barato verlo acá que
        // que lo devuelva Nexa.
        if (f._faltantes.length) {
          ws.lastRow!.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } }
          ws.lastRow!.getCell(COLUMNAS_NEXA.length).note = `Falta: ${f._faltantes.join(', ')}`
        }
      }
      ws.getColumn(2).numFmt = '#,##0.00'
      ws.views = [{ state: 'frozen', ySplit: 1 }]
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNAS_NEXA.length } }
    }

    const buffer = await libro.xlsx.writeBuffer()
    const nombre = `REPORTE DE CONSUMO DE EPP - ${hasta.getFullYear()}.xlsx`
    return new NextResponse(buffer as any, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${encodeURIComponent(nombre)}"`,
      },
    })
  } catch (error: any) {
    console.error('Error en el reporte de consumo de EPP:', error)
    return NextResponse.json({ error: error?.message || 'Error al armar el reporte' }, { status: 500 })
  }
}
