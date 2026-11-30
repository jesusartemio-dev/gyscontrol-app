import type { GrupoEntregable } from '@/lib/documentos/estandarDocumental'

export interface Entregable {
  id: string
  proyectoId: string
  tipo: string
  disciplina: string
  correlativo: string
  codigo: string | null
  revision: string
  titulo: string
  formato: string | null
  fechaProgramada: string | null
  fechaEmision: string | null
  transmittal: string | null
  estadoCliente: string
  fechaRespuesta: string | null
  observaciones: string | null
  origenSeccion: string | null
  orden: number
  grupo: GrupoEntregable
}

export interface ListadoEntregables {
  proyecto: {
    id: string
    codigo: string
    nombre: string
    codigoPEP: string | null
    etapa: string | null
    areaSeccion: string | null
    ordenCompraCliente: string | null
    cliente: { nombre: string } | null
  }
  estandar: 'nexa' | 'gys'
  /** Datos del proyecto que faltan para poder componer códigos. */
  faltantes: string[]
  avisos: string[]
  entregables: Entregable[]
}

export interface NuevoEntregable {
  tipo: string
  disciplina: string
  titulo: string
  correlativo?: string
  revision?: string
  formato?: string | null
  fechaProgramada?: string | null
  origenSeccion?: string | null
}

const base = (proyectoId: string) => `/api/proyectos/${proyectoId}/entregables`

export async function getEntregables(proyectoId: string): Promise<ListadoEntregables> {
  const res = await fetch(base(proyectoId))
  if (!res.ok) throw new Error((await res.json()).error || 'Error al cargar los entregables')
  return res.json()
}

export async function crearEntregables(proyectoId: string, entregables: NuevoEntregable[]): Promise<Entregable[]> {
  const res = await fetch(base(proyectoId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entregables }),
  })
  if (!res.ok) throw new Error((await res.json()).error || 'Error al agregar los entregables')
  return res.json()
}

export async function actualizarEntregable(
  proyectoId: string, entregableId: string, cambios: Partial<Entregable>,
): Promise<Entregable> {
  const res = await fetch(`${base(proyectoId)}/${entregableId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cambios),
  })
  if (!res.ok) throw new Error((await res.json()).error || 'Error al actualizar el entregable')
  return res.json()
}

export async function eliminarEntregable(proyectoId: string, entregableId: string): Promise<void> {
  const res = await fetch(`${base(proyectoId)}/${entregableId}`, { method: 'DELETE' })
  if (!res.ok) throw new Error((await res.json()).error || 'Error al eliminar el entregable')
}
