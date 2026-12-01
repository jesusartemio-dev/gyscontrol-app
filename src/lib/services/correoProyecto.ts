export interface ContactoCorreo {
  id: string
  nombre: string
  cargo: string | null
  email: string
  rol: string | null
  enProyecto: boolean
  esDecisionMaker?: boolean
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
  yo: { nombre: string | null; email: string | null }
}

export async function getContextoCorreo(proyectoId: string): Promise<ContextoCorreo> {
  const res = await fetch(`/api/proyectos/${proyectoId}/correo-contexto`)
  if (!res.ok) throw new Error((await res.json()).error || 'Error al cargar los contactos')
  return res.json()
}
