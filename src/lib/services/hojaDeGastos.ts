import type { HojaDeGastos, HojaDeGastosPayload, HojaDeGastosUpdatePayload } from '@/types'

const BASE_URL = '/api/hoja-de-gastos'

export async function getHojasDeGastos(params?: {
  centroCostoId?: string
  proyectoId?: string
  estado?: string
  empleadoId?: string
  scope?: string
  tipoProposito?: string
}): Promise<HojaDeGastos[]> {
  const searchParams = new URLSearchParams()
  if (params?.centroCostoId) searchParams.set('centroCostoId', params.centroCostoId)
  if (params?.proyectoId) searchParams.set('proyectoId', params.proyectoId)
  if (params?.estado) searchParams.set('estado', params.estado)
  if (params?.empleadoId) searchParams.set('empleadoId', params.empleadoId)
  if (params?.scope) searchParams.set('scope', params.scope)
  if (params?.tipoProposito) searchParams.set('tipoProposito', params.tipoProposito)
  const query = searchParams.toString()
  const res = await fetch(`${BASE_URL}${query ? `?${query}` : ''}`)
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || 'Error al obtener hojas de gastos')
  }
  return res.json()
}

export async function getHojaDeGastosById(id: string): Promise<HojaDeGastos> {
  const res = await fetch(`${BASE_URL}/${id}`)
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || 'Error al obtener hoja de gastos')
  }
  return res.json()
}

export async function createHojaDeGastos(payload: HojaDeGastosPayload): Promise<HojaDeGastos> {
  const res = await fetch(BASE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || 'Error al crear hoja de gastos')
  }
  return res.json()
}

export async function updateHojaDeGastos(id: string, payload: HojaDeGastosUpdatePayload): Promise<HojaDeGastos> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || 'Error al actualizar hoja de gastos')
  }
  return res.json()
}

export async function deleteHojaDeGastos(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: 'DELETE' })
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || 'Error al eliminar')
  }
}

// State transitions
async function postAction(id: string, action: string, body?: any): Promise<HojaDeGastos> {
  const res = await fetch(`${BASE_URL}/${id}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : '{}',
  })
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || `Error al ${action}`)
  }
  return res.json()
}

// Items de pedidos elegibles para requerimiento de materiales
export interface ItemParaRequerimiento {
  id: string
  codigo: string
  descripcion: string
  unidad: string
  tipoItem: string
  cantidadPedida: number
  cantidadAtendida: number | null
  cantidadDisponible: number
  precioUnitario: number | null
  estadoEntrega: string
  pedidoId: string
  proveedorId: string | null
  proveedorNombre: string | null
  proveedor: { id: string; nombre: string } | null
  pedidoEquipo: {
    id: string
    codigo: string
    estado: string
    fechaNecesaria: string
    proyectoId: string | null
    proyecto: { id: string; codigo: string; nombre: string; estado: string } | null
  }
}

export interface PedidoParaRequerimiento {
  id: string
  codigo: string
  estado: string
  fechaNecesaria: string
  items: ItemParaRequerimiento[]
}

export interface ProyectoParaRequerimiento {
  id: string
  codigo: string
  nombre: string
  estado: string
  pedidos: PedidoParaRequerimiento[]
}

export async function getItemsParaRequerimiento(q?: string): Promise<ProyectoParaRequerimiento[]> {
  const params = q ? `?q=${encodeURIComponent(q)}` : ''
  const res = await fetch(`/api/pedidos/items-para-requerimiento${params}`)
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || 'Error al obtener items')
  }
  return res.json()
}

export const enviarHoja = (id: string) => postAction(id, 'enviar')
export const aprobarHoja = (id: string) => postAction(id, 'aprobar')
export const depositarHoja = (id: string, montoDepositado?: number, adjuntoIds?: string[], descripcion?: string) =>
  postAction(id, 'depositar', { montoDepositado, adjuntoIds, descripcion })
export const rendirHoja = (id: string) => postAction(id, 'rendir')
export const marcarSinAnticipoHoja = (id: string) => postAction(id, 'sin-anticipo')
export const revisarHoja = (id: string) => postAction(id, 'revisar')
export const validarHoja = (id: string) => postAction(id, 'validar')
export const cerrarHoja = (id: string) => postAction(id, 'cerrar')
export const rechazarHoja = (id: string, comentario: string) =>
  postAction(id, 'rechazar', { comentario })
export const retrocederHoja = (id: string) => postAction(id, 'retroceder')

// Requerimiento del día (desde una Jornada de Campo en curso)
export interface RequerimientoDelDiaPayload {
  registroCampoId: string
  montoAlmuerzo: number
  pasajes: Array<{ usuarioId: string; nombre: string; monto: number }>
  confirmarDuplicado?: boolean
}

export type RequerimientoDelDiaResult =
  | { ok: true; hoja: HojaDeGastos }
  | { ok: false; duplicado: true; mensaje: string }

export async function crearRequerimientoDelDia(
  payload: RequerimientoDelDiaPayload
): Promise<RequerimientoDelDiaResult> {
  const res = await fetch(`${BASE_URL}/requerimiento-del-dia`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json()
  if (!res.ok) {
    if (res.status === 409 && data.codigo === 'ya_existe_requerimiento') {
      return { ok: false, duplicado: true, mensaje: data.error }
    }
    throw new Error(data.error || 'Error al crear requerimiento del día')
  }
  return { ok: true, hoja: data }
}

// Liquidación de terceros: agrupa horas aprobadas de personal eventual por
// persona+proyecto+DÍA en un rango de fechas y genera un pago (HojaDeGastos
// con categoriaCosto='servicios', tipoPropósito='honorarios_terceros').
export type EstadoAsistenciaDia = 'completo' | 'sin_ingreso' | 'sin_salida' | 'sin_marcaje' | 'sin_sesion'

export interface LineaPagoTercero {
  usuarioId: string
  nombre: string
  proyectoId: string
  proyectoCodigo: string
  proyectoNombre: string
  /** YYYY-MM-DD — un día de trabajo, no todo el periodo. */
  fecha: string
  horas: number
  dias: number
  /** Qué hizo ese día: nombres de las tareas de la jornada, sin la de asistencia. */
  actividades: string[]
  tarifaDia: number | null
  monedaTarifa: string
  /** El día completo más sus horas extra. */
  subtotal: number
  /** Horas pasadas de 10.5 en planta ese día (marcaje, almuerzo incluido). */
  horasExtra: number
  /** Lo que suman esas horas extra — ya está dentro de `subtotal`. */
  montoExtra: number
  /** Marcaje de más de 16 h: se paga, pero hay que revisarlo. */
  marcajeLargo: boolean
  sinTarifa: boolean
  registroIds: string[]
  // Cruce con el marcaje real de esa jornada (QR de asistencia)
  estadoAsistencia: EstadoAsistenciaDia
  horaIngreso: string | null
  horaSalida: string | null
  horasMarcadas: number | null
  /** Jornada de campo aún sin aprobar: se paga 1 día por marcaje (pago provisional). */
  provisional: boolean
  jornadaEstado: string | null
  supervisorNombre: string | null
  /** La persona ya cobra ese mismo día en este otro proyecto: sale sin marcar. */
  mismoDiaEn: string | null
  /** campo = jornada de campo; oficina = 1 día por marcaje en sede de oficina. */
  tipoDia: 'campo' | 'oficina'
}

export interface PreviewPagoTercerosResult {
  lineas: LineaPagoTercero[]
  horasPorDia: number
  tipoCambio: number
  /** El usuario puede pagar días con jornada sin aprobar (admin, gerente, coordinador). */
  puedeProvisional?: boolean
  /** Terceros activos, para agregar días manuales (vacío si no tiene el rol). */
  terceros?: TerceroActivo[]
  /** Marcó en oficina sin cargar horas ese día: no hay proyecto, va como día manual. */
  oficinaSinHoras?: Array<{ usuarioId: string; nombre: string; fecha: string }>
}

export interface TerceroActivo {
  usuarioId: string
  nombre: string
  tarifaDiaPEN: number
}

/** Día que no sale de una jornada (capacitación…): se carga a un proyecto O a un centro de costo. */
export interface DiaManualPagoTercero {
  usuarioId: string
  fecha: string
  proyectoId: string | null
  centroCostoId: string | null
  monto: number
  motivo: string
}

export async function previsualizarPagoTerceros(params: {
  fechaDesde: string
  fechaHasta: string
  proyectoId?: string
}): Promise<PreviewPagoTercerosResult> {
  const searchParams = new URLSearchParams({ fechaDesde: params.fechaDesde, fechaHasta: params.fechaHasta })
  if (params.proyectoId) searchParams.set('proyectoId', params.proyectoId)
  const res = await fetch(`${BASE_URL}/pago-terceros/preview?${searchParams.toString()}`)
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'Error al calcular la liquidación')
  return data
}

export interface CrearPagoTercerosPayload {
  fechaDesde: string
  fechaHasta: string
  proyectoId?: string
  dias: Array<{ usuarioId: string; proyectoId: string; fecha: string; monto: number }>
  manuales?: DiaManualPagoTercero[]
  /** Descripción editada por persona+proyecto — clave `usuarioId::proyectoId`. */
  descripciones?: Record<string, string>
}

export interface HojaCreadaPagoTercero {
  id: string
  numero: string
  empleadoId: string
  nombre: string
  total: number
}

export async function crearPagoTerceros(
  payload: CrearPagoTercerosPayload
): Promise<{ hojas: HojaCreadaPagoTercero[]; omitidas: string[] }> {
  const res = await fetch(`${BASE_URL}/pago-terceros`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'Error al crear la liquidación de terceros')
  return data
}

/** Una persona a la que se le puede pedir un depósito. */
export interface Beneficiario {
  id: string
  name: string | null
  email: string
}

/**
 * Las personas elegibles como beneficiario de un requerimiento. Solo responde
 * a quien tiene permiso para crear hojas a nombre de otro.
 */
export async function getBeneficiarios(): Promise<Beneficiario[]> {
  const res = await fetch(`${BASE_URL}/beneficiarios`)
  if (!res.ok) throw new Error('Error al listar beneficiarios')
  return res.json()
}
