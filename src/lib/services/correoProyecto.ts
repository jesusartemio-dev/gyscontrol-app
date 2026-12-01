export interface ContactoCorreo {
  id: string
  nombre: string
  cargo: string | null
  email: string
  rol: string | null
  enProyecto: boolean
  esDecisionMaker?: boolean
}

/** Alguien del organigrama del proyecto, para la tabla de ingreso a sala. */
export interface PersonaProyecto {
  userId: string
  /** `User.name`, que es la forma corta: «NELSON LLONTOP». */
  nombre: string
  /** Apellidos y nombres completos, que es lo que va en la tabla de Nexa. */
  nombreOficial: string
  /** Si el nombre legal está cargado; si no, `nombreOficial` es el corto. */
  tieneNombreLegal: boolean
  /** `ProyectoOrgNodo.cargoLabel` — el del proyecto, no el de planilla. */
  cargo: string
  empresa: string
  /** `Empleado.documentoIdentidad`; falta en más de la mitad del personal. */
  dni: string | null
}

export interface ContextoCorreo {
  proyecto: {
    id: string
    codigo: string
    nombre: string
    codigoPEP: string | null
    ordenCompraCliente: string | null
    clienteNombre: string | null
    clienteCorreo: string | null
  }
  contactosCliente: ContactoCorreo[]
  equipoGys: Array<{ id: string; name: string | null; email: string }>
  personalProyecto: PersonaProyecto[]
  yo: { nombre: string | null; email: string | null }
}

export async function getContextoCorreo(proyectoId: string): Promise<ContextoCorreo> {
  const res = await fetch(`/api/proyectos/${proyectoId}/correo-contexto`)
  if (!res.ok) throw new Error((await res.json()).error || 'Error al cargar los contactos')
  return res.json()
}
