/**
 * El reporte de consumo de EPP que se le envía a Nexa.
 *
 * Son las once columnas de su formato, en su orden, una fila por entrega:
 *
 *   Cantidad | Importe ML | Moneda | DNI DEL PERSONAL | NOMBRE DE TRABAJADOR |
 *   PUESTO DE TRABAJO | EPP ENTREGADO | TIPO DE EPP | SUB TIPO DE EPP |
 *   AREA NEXA | EMPRESA
 *
 * Tres decisiones que no son obvias y conviene dejar escritas:
 *
 * 1. El NOMBRE va en apellidos y nombres, no en la forma corta del sistema. La
 *    fila de ejemplo de Nexa dice «CRUZ CHAVARRIA MIGUEL ANGEL» donde el
 *    sistema muestra «MIGUEL CRUZ» — es la misma persona, mismo DNI.
 *
 * 2. El PUESTO sale del organigrama del proyecto (`Puesto`), no del cargo de
 *    RRHH (`Cargo`). A esa misma persona Nexa la conoce como «SUPERVISOR DE
 *    PROYECTO» y en planilla es «INGENIERO DE GESTION DE PROYECTOS Y
 *    PRESUPUESTOS». El cargo queda como respaldo.
 *
 * 3. La EMPRESA es GYS para todos, también para el personal de contrata: para
 *    Nexa son trabajadores nuestros y así tienen que figurar. `tipoPersonal`
 *    sigue distinguiéndolos hacia adentro, que es para lo que existe.
 */
import { areaNexaPorCodigo } from '@/lib/documentos/areasNexa'
import { nombreOficial } from '@/lib/personas/nombrePersona'

export const EMPRESA_GYS = 'G Y S CONTROL INDUSTRIAL'

/** La columna TIPO DE EPP del formato; hoy todo lo que se reporta es EPP. */
export const TIPO_EPP = 'EPP'

/**
 * El sub tipo por defecto, derivado de la subcategoría del catálogo.
 *
 * Es solo el respaldo: lo que manda es `CatalogoEPP.subtipoNexa`, que seguridad
 * escribe por EPP con las palabras exactas del cliente. Hace falta ese campo
 * porque la subcategoría es más gruesa que la de Nexa — `respiratoria` cubre el
 * respirador y el cartucho, que para ellos son dos sub tipos distintos.
 *
 * De la planilla real solo están confirmados «CALZADO DE SEGURIDAD» y
 * «CARTUCHO»; el resto de esta tabla es la traducción razonable de nuestras
 * diez subcategorías, para que el reporte salga con algo sensato antes de que
 * seguridad complete el campo. Aparte, hay un ítem mal clasificado (RODILLERA
 * está en `pies`), así que el catálogo necesita una pasada.
 */
export const SUBTIPO_NEXA: Record<string, string> = {
  cabeza: 'CASCO DE SEGURIDAD',
  manos: 'GUANTES DE SEGURIDAD',
  ojos: 'LENTES DE SEGURIDAD',
  auditiva: 'PROTECCIÓN AUDITIVA',
  respiratoria: 'PROTECCIÓN RESPIRATORIA',
  pies: 'CALZADO DE SEGURIDAD',
  caida: 'PROTECCIÓN CONTRA CAÍDAS',
  ropa: 'ROPA DE TRABAJO',
  visibilidad: 'ROPA DE ALTA VISIBILIDAD',
  otro: 'OTROS EPP',
}

/** Lo que hace falta de una entrega para armar su fila. */
export interface ItemEntregado {
  cantidad: number
  costoUnitario: number | null
  costoMoneda: string
  talla: string | null
  fechaEntrega: Date
  catalogoEpp: {
    codigo: string
    descripcion: string
    marca: string | null
    subcategoria: string
    /** Lo que escribió seguridad con las palabras de Nexa; manda sobre la subcategoría. */
    subtipoNexa?: string | null
  }
  entrega: {
    numero: string
    empleado: {
      documentoIdentidad: string | null
      apellidos: string | null
      nombres: string | null
      user: { id: string; name: string | null } | null
      cargo: { nombre: string } | null
    }
    proyecto: { id: string; codigo: string; areaSeccion: string | null } | null
    centroCosto: { nombre: string } | null
  }
}

export interface FilaConsumoEpp {
  cantidad: number
  importeML: number | null
  moneda: string
  dni: string
  nombreTrabajador: string
  puestoTrabajo: string
  eppEntregado: string
  tipoEpp: string
  subTipoEpp: string
  areaNexa: string
  empresa: string
  // Fuera del formato de Nexa, para poder revisar y rastrear la fila.
  _fecha: Date
  _entrega: string
  _imputacion: string
  /** Lo que falta para que la fila esté completa, para avisar antes de enviar. */
  _faltantes: string[]
}

/**
 * El puesto que se le informa al cliente, por (proyecto, persona). Se arma
 * aparte porque sale del organigrama y no del empleado.
 */
export type PuestosPorProyecto = Map<string, string>

export const clavePuesto = (proyectoId: string | null, userId: string) =>
  `${proyectoId ?? '-'}|${userId}`

/**
 * La columna AREA NEXA, en las palabras de Nexa.
 *
 * Lleva la **sección**, no la planta: la fila de ejemplo dice «PURIFICACIÓN»,
 * que es la sección del código 0250, cuya planta es HIDROMETALURGIA. La
 * sección es el lugar concreto y es lo que seguridad reporta.
 *
 * La excepción son los códigos cuya sección es «General» (0200, 0300…): ahí no
 * dice nada y corresponde el nombre de la planta.
 */
export function areaParaReporte(areaSeccion: string | null | undefined): string {
  if (!areaSeccion?.trim()) return ''
  const bruta = areaSeccion.trim()
  const area = areaNexaPorCodigo(bruta)
  // Texto libre: hoy el único proyecto con el campo lleno dice «Monoestireno».
  if (!area) return bruta.toUpperCase()
  return (/^general$/i.test(area.seccion) ? area.area : area.seccion).toUpperCase()
}

/** El nombre del EPP como lo escribe la planilla: producto, marca y talla. */
export function nombreEppEntregado(
  catalogo: { codigo: string; marca: string | null },
  talla: string | null,
): string {
  return [catalogo.codigo, catalogo.marca, talla ? `T ${talla}` : null]
    .filter(Boolean)
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function armarFilasConsumoEpp(
  items: ItemEntregado[],
  puestos: PuestosPorProyecto = new Map(),
  empresa = EMPRESA_GYS,
): FilaConsumoEpp[] {
  return items.map(it => {
    const emp = it.entrega.empleado
    const corto = emp.user?.name ?? ''
    const nombre = nombreOficial({ apellidos: emp.apellidos, nombres: emp.nombres }, corto)

    const delOrganigrama = emp.user
      ? puestos.get(clavePuesto(it.entrega.proyecto?.id ?? null, emp.user.id))
        ?? puestos.get(clavePuesto(null, emp.user.id))
      : undefined
    const puesto = delOrganigrama ?? emp.cargo?.nombre ?? ''

    const area = areaParaReporte(it.entrega.proyecto?.areaSeccion)

    // Un costo en 0 es «no se cargó el precio», no «fue gratis»: 305 ítems de
    // pedido tienen precioUnitario = 0. Va como faltante y el importe queda
    // vacío, que es honesto; un 0 en la columna parece un dato y no lo es.
    const hayCosto = it.costoUnitario != null && it.costoUnitario > 0

    const faltantes: string[] = []
    if (!emp.documentoIdentidad) faltantes.push('DNI')
    if (!emp.apellidos || !emp.nombres) faltantes.push('apellidos y nombres')
    if (!puesto) faltantes.push('puesto')
    if (!area) faltantes.push('área Nexa')
    if (!hayCosto) faltantes.push('costo')

    return {
      cantidad: it.cantidad,
      importeML: hayCosto ? Number((it.costoUnitario! * it.cantidad).toFixed(2)) : null,
      moneda: it.costoMoneda || 'PEN',
      dni: emp.documentoIdentidad ?? '',
      nombreTrabajador: nombre,
      puestoTrabajo: puesto,
      eppEntregado: nombreEppEntregado(it.catalogoEpp, it.talla),
      tipoEpp: TIPO_EPP,
      subTipoEpp: it.catalogoEpp.subtipoNexa?.trim()
        || SUBTIPO_NEXA[it.catalogoEpp.subcategoria]
        || SUBTIPO_NEXA.otro,
      areaNexa: area,
      empresa,
      _fecha: it.fechaEntrega,
      _entrega: it.entrega.numero,
      _imputacion: it.entrega.proyecto?.codigo ?? it.entrega.centroCosto?.nombre ?? 'sin imputar',
      _faltantes: faltantes,
    }
  })
}

/** Las columnas del formato, en el orden en que las espera Nexa. */
export const COLUMNAS_NEXA = [
  'Cantidad', 'Importe ML', 'Moneda', 'DNI DEL PERSONAL', 'NOMBRE DE TRABAJADOR',
  'PUESTO DE TRABAJO', 'EPP ENTREGADO', 'TIPO DE EPP', 'SUB TIPO DE EPP',
  'AREA NEXA', 'EMPRESA',
] as const

export function filaComoArreglo(f: FilaConsumoEpp): Array<string | number | null> {
  return [
    f.cantidad, f.importeML, f.moneda, f.dni, f.nombreTrabajador,
    f.puestoTrabajo, f.eppEntregado, f.tipoEpp, f.subTipoEpp, f.areaNexa, f.empresa,
  ]
}
