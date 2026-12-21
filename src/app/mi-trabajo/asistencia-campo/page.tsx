'use client'

import { useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { Loader2, MapPin, Play, StopCircle, Users, Wifi, LogIn, LogOut, CheckCircle2, AlertTriangle, Settings, Clock, Trash2, Plus, Briefcase } from 'lucide-react'
import QRCode from 'qrcode'
import { useGeolocation } from '@/lib/hooks/useGeolocation'
import { formatearTardanza } from '@/lib/utils/formatTardanza'
import { agruparPorPersona, horaLima, duracion } from '@/lib/utils/marcajesPorPersona'
import { getDeviceInfo } from '@/lib/utils/deviceFingerprint'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface Ubicacion {
  id: string
  nombre: string
  tipo: string
  clienteId: string | null
  horaIngreso?: string | null
  horaSalida?: string | null
}

interface ProyectoOption {
  id: string
  codigo: string
  nombre: string
  clienteId: string | null
  /** Proyecto interno: no es de un cliente, imputa a un centro de costo. */
  esInterno?: boolean
  centroCosto?: { id: string; nombre: string } | null
}

interface Jornada {
  id: string
  ubicacionId: string
  proyectoId: string | null
  registroHorasCampoId: string | null
  fecha: string
  activa: boolean
  horaIngresoOverride: string | null
  horaSalidaOverride: string | null
  motivoOverride: string | null
  ubicacion: Ubicacion
  proyecto: ProyectoOption | null
}

/** Persona con ingreso y sin salida al intentar cerrar la asistencia. */
interface PendienteSalida {
  userId: string
  nombre: string
  horaIngreso: string
}

interface Asistencia {
  id: string
  userId: string
  tipo: string
  fechaHora: string
  estado: string
  minutosTarde: number
  dentroGeofence: boolean
  distanciaMetros: number | null
  user: { id: string; name: string | null; email: string }
  dispositivo: { nombre: string | null; modelo: string | null; plataforma: string; aprobado: boolean }
}

export default function AsistenciaCampoPage() {
  const { data: session, status } = useSession()
  const geo = useGeolocation()
  const [ubicaciones, setUbicaciones] = useState<Ubicacion[]>([])
  const [proyectos, setProyectos] = useState<ProyectoOption[]>([])
  const [ubicacionSel, setUbicacionSel] = useState('')
  const [proyectoSel, setProyectoSel] = useState('')

  // Responsable de la jornada (RegistroHorasCampo). Por defecto el creador.
  type UsuarioOpt = { id: string; name: string | null; email: string }
  const miId = session?.user?.id ?? ''
  // admin/gerente pueden eliminar cualquier asistencia; el resto solo la activa.
  const esAdmin = ['admin', 'gerente'].includes((session?.user as { role?: string } | undefined)?.role ?? '')
  const [responsableSel, setResponsableSel] = useState('')
  const [equipoUsuarios, setEquipoUsuarios] = useState<UsuarioOpt[]>([])
  const [otrosUsuarios, setOtrosUsuarios] = useState<UsuarioOpt[]>([])

  // Proyectos filtrados por el cliente de la ubicación seleccionada
  const clienteIdUbicacion = ubicaciones.find(u => u.id === ubicacionSel)?.clienteId ?? null
  const proyectosDeCliente = proyectos.filter(p => !p.esInterno)
  const proyectosFiltrados = clienteIdUbicacion
    ? proyectosDeCliente.filter(p => p.clienteId === clienteIdUbicacion)
    : proyectosDeCliente
  // Los internos no son de ningún cliente, así que el filtro por sede no les
  // aplica: se puede trabajar para almacén o SGI estando en planta del cliente.
  const proyectosInternos = proyectos.filter(p => p.esInterno)
  const [jornada, setJornada] = useState<Jornada | null>(null)
  const [asistencias, setAsistencias] = useState<Asistencia[]>([])
  const [qrImg, setQrImg] = useState('')
  const [expiraEn, setExpiraEn] = useState<number>(0)
  const [now, setNow] = useState(Date.now())
  const [loading, setLoading] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const deviceRef = useRef<Awaited<ReturnType<typeof getDeviceInfo>> | null>(null)
  const [loadingMiMarcaje, setLoadingMiMarcaje] = useState(false)
  const [miMarcaje, setMiMarcaje] = useState<{ ok: boolean; mensaje: string; estado?: string } | null>(null)
  const [yaDentroDesde, setYaDentroDesde] = useState<string | null>(null)
  const [dialogHorario, setDialogHorario] = useState(false)
  const [horarioForm, setHorarioForm] = useState({ horaIngresoOverride: '', horaSalidaOverride: '', motivoOverride: '' })
  const [guardandoHorario, setGuardandoHorario] = useState(false)
  // Personal con ingreso y sin salida al intentar cerrar: el supervisor pone
  // la hora a la que se fue cada uno en vez de dejar el ingreso huérfano.
  const [dialogSalidas, setDialogSalidas] = useState(false)
  const [cerrandoId, setCerrandoId] = useState<string | null>(null)
  const [pendientesSalida, setPendientesSalida] = useState<PendienteSalida[]>([])
  const [horasSalida, setHorasSalida] = useState<Record<string, string>>({})
  // Cambiar el responsable de UNA jornada del dia. Es distinto de transferir la
  // asistencia: el QR puede seguir con el mismo, pero quien carga las horas de
  // ese proyecto cambia. Reusa el endpoint de Mi Jornada.
  const [jornadaAReasignar, setJornadaAReasignar] = useState<ProyectoDia | null>(null)
  const [reasignarSel, setReasignarSel] = useState('')
  const [reasignando, setReasignando] = useState(false)
  const [dialogTransferir, setDialogTransferir] = useState(false)
  const [transferSel, setTransferSel] = useState('')
  const [transfiriendo, setTransfiriendo] = useState(false)

  // Proyectos trabajados bajo esta asistencia. La cuadrilla marca una vez pero
  // puede tocar dos proyectos el mismo día; cada uno tiene su propia jornada de
  // trabajo (con sus horas y sus evidencias) colgando de la misma asistencia.
  type ProyectoDia = {
    id: string
    estado: string
    proyecto: ProyectoOption | null
    supervisor: { id: string; name: string | null } | null
    horas: number
  }
  const [proyectosDia, setProyectosDia] = useState<ProyectoDia[]>([])
  const [dialogProyecto, setDialogProyecto] = useState(false)
  const [proyectoExtraSel, setProyectoExtraSel] = useState('')
  const [responsableExtraSel, setResponsableExtraSel] = useState('')
  const [agregandoProyecto, setAgregandoProyecto] = useState(false)

  type HistorialItem = {
    id: string; fecha: string; activa: boolean; ubicacion: string
    proyectoCodigo: string | null; marcajes: number
    esMia: boolean; supervisor: string
  }
  const [historial, setHistorial] = useState<HistorialItem[]>([])
  // Un admin tiene que poder llegar a la asistencia de otro para borrarla: una
  // prueba abierta por otra persona no tenía dónde verse.
  const [verTodas, setVerTodas] = useState(false)
  const [eliminarObjetivo, setEliminarObjetivo] = useState<HistorialItem | null>(null)
  const [eliminando, setEliminando] = useState(false)

  useEffect(() => {
    if (status !== 'authenticated') return
    fetch('/api/asistencia/ubicaciones')
      .then(r => r.json())
      .then((u: Ubicacion[]) => setUbicaciones(u.filter((x: any) => x.activo !== false)))

    // Con los internos: son el destino de las horas cuando el día no es de
    // ningún proyecto de cliente (paradas administrativas, almacén, SGI...).
    fetch('/api/proyectos?estadosActivos=true&includeInternos=true')
      .then(r => r.ok ? r.json() : [])
      .then(data => {
        const lista = Array.isArray(data) ? data : (data.proyectos || data.data || [])
        setProyectos(lista.map((p: any) => ({
          id: p.id,
          codigo: p.codigo,
          nombre: p.nombre,
          clienteId: p.clienteId ?? null,
          esInterno: !!p.esInterno,
          centroCosto: p.centroCosto ?? null,
        })))
      })
      .catch(() => {})

    fetch('/api/asistencia/jornada/activa')
      .then(r => r.json())
      .then((j: Jornada | null) => {
        if (j) {
          setJornada(j)
          setUbicacionSel(j.ubicacionId)
          if (j.proyectoId) setProyectoSel(j.proyectoId)
        }
      })

    cargarHistorial()
  }, [status])

  function cargarHistorial(todas = verTodas) {
    fetch(`/api/asistencia/jornada/mias${todas ? '?todas=1' : ''}`)
      .then(r => (r.ok ? r.json() : []))
      .then(setHistorial)
      .catch(() => {})
  }

  async function eliminarAsistencia() {
    if (!eliminarObjetivo) return
    setEliminando(true)
    try {
      const r = await fetch(`/api/asistencia/jornada/${eliminarObjetivo.id}`, { method: 'DELETE' })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) {
        toast.error(data.error || 'No se pudo eliminar la asistencia')
        return
      }
      toast.success(`Asistencia eliminada · ${data.marcajesBorrados ?? 0} marcaje(s) borrados`)
      // Si era la asistencia activa actual, limpiar la vista.
      if (jornada?.id === eliminarObjetivo.id) {
        setJornada(null)
        setQrImg('')
        setAsistencias([])
      }
      setEliminarObjetivo(null)
      cargarHistorial()
    } catch {
      toast.error('No se pudo eliminar la asistencia')
    } finally {
      setEliminando(false)
    }
  }

  // Responsable por defecto = el creador (usuario actual).
  useEffect(() => {
    if (miId && !responsableSel) setResponsableSel(miId)
  }, [miId, responsableSel])

  // Al elegir proyecto, cargar el equipo del proyecto + el resto de usuarios.
  useEffect(() => {
    if (!proyectoSel) {
      setEquipoUsuarios([])
      setOtrosUsuarios([])
      return
    }
    fetch(`/api/asistencia/jornada/responsables?proyectoId=${proyectoSel}`)
      .then(r => r.ok ? r.json() : { equipo: [], otros: [] })
      .then((d: { equipo: UsuarioOpt[]; otros: UsuarioOpt[] }) => {
        setEquipoUsuarios(d.equipo ?? [])
        setOtrosUsuarios(d.otros ?? [])
      })
      .catch(() => {})
  }, [proyectoSel])

  // Poll token cada 10s y live cada 5s
  useEffect(() => {
    if (!jornada) return
    let cancel = false

    async function cargarToken() {
      if (!jornada) return
      const r = await fetch(`/api/asistencia/jornada/${jornada.id}/token`)
      if (!r.ok) return
      const { payload, expiraEn } = await r.json()
      const dataUrl = await QRCode.toDataURL(payload, { width: 400, margin: 2 })
      if (!cancel) {
        setQrImg(dataUrl)
        setExpiraEn(expiraEn)
      }
    }

    async function cargarLive() {
      if (!jornada) return
      const r = await fetch(`/api/asistencia/jornada/${jornada.id}/en-vivo`)
      if (!r.ok) return
      const data = await r.json()
      if (!cancel) setAsistencias(data.asistencias || [])
    }

    cargarToken()
    cargarLive()
    cargarProyectosDia(jornada.id)
    const tTok = setInterval(cargarToken, 10000)
    const tLive = setInterval(cargarLive, 5000)
    const tNow = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      cancel = true
      clearInterval(tTok)
      clearInterval(tLive)
      clearInterval(tNow)
    }
  }, [jornada])

  async function iniciarJornada() {
    if (!ubicacionSel) {
      toast.error('Selecciona una ubicación')
      return
    }
    // El GPS no bloquea: si lo exigimos, nadie puede dejar el QR listo desde la
    // oficina y la cuadrilla que llega temprano marca tarde esperando. Se pide
    // igual porque, cuando lo hay, queda como evidencia de dónde se abrió.
    const coords = geo.coords || (await geo.solicitar())
    setLoading(true)
    try {
      const r = await fetch('/api/asistencia/jornada/iniciar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ubicacionId: ubicacionSel,
          latitud: coords?.latitud,
          longitud: coords?.longitud,
          proyectoId: proyectoSel || undefined,
          responsableId: proyectoSel ? (responsableSel || undefined) : undefined,
        }),
      })
      const j = await r.json()
      if (!r.ok) {
        toast.error(j.message || 'Error al abrir asistencia')
        return
      }
      const jornadaRes = await fetch('/api/asistencia/jornada/activa').then(rr => rr.json())
      setJornada(jornadaRes)
      cargarHistorial()
      if (j.yaEraResponsable) {
        toast.info(
          `Ya eras responsable de una asistencia abierta hoy aquí${j.abiertaPor ? ` (la abrió ${j.abiertaPor})` : ''}. ` +
          'Es la que tienes en pantalla: usa ese QR en vez de abrir otra.',
          { duration: 12000 },
        )
      } else {
        toast.success('Asistencia de campo activa. Comparte el QR con tu equipo.')
      }

      // Otra asistencia abierta hoy en la misma sede. No es error — dos
      // proyectos a la vez en la misma planta es normal — pero si nadie lo
      // dice, el personal escanea el QR que le toque y la asistencia del día
      // queda repartida entre dos sesiones.
      const otras = (j.otrasActivas ?? []) as Array<{
        supervisor: string; proyectoCodigo: string | null; marcajes: number
      }>
      if (otras.length > 0) {
        const detalle = otras
          .map(o => `${o.supervisor}${o.proyectoCodigo ? ` (${o.proyectoCodigo})` : ' (sin proyecto)'}`)
          .join(', ')
        toast.warning(
          `Ya hay ${otras.length === 1 ? 'otra asistencia abierta' : `${otras.length} asistencias abiertas`} hoy en esta sede: ${detalle}. ` +
          'Ponte de acuerdo sobre cuál QR usa cada cuadrilla.',
          { duration: 12000 },
        )
      }
    } finally {
      setLoading(false)
    }
  }

  function abrirDialogHorario() {
    if (!jornada) return
    setHorarioForm({
      horaIngresoOverride: jornada.horaIngresoOverride || '',
      horaSalidaOverride: jornada.horaSalidaOverride || '',
      motivoOverride: jornada.motivoOverride || '',
    })
    setDialogHorario(true)
  }

  async function guardarHorario() {
    if (!jornada) return
    setGuardandoHorario(true)
    try {
      const r = await fetch(`/api/asistencia/jornada/${jornada.id}/horario`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          horaIngresoOverride: horarioForm.horaIngresoOverride || null,
          horaSalidaOverride: horarioForm.horaSalidaOverride || null,
          motivoOverride: horarioForm.motivoOverride || null,
        }),
      })
      const j = await r.json()
      if (!r.ok) {
        toast.error(j.error || 'Error')
        return
      }
      setJornada(prev => prev ? { ...prev, ...j } : prev)
      toast.success('Horario actualizado')
      setDialogHorario(false)
    } finally {
      setGuardandoHorario(false)
    }
  }

  function cargarProyectosDia(asistenciaId: string) {
    fetch(`/api/asistencia/jornada/${asistenciaId}/proyectos`)
      .then(r => (r.ok ? r.json() : []))
      .then(setProyectosDia)
      .catch(() => {})
  }

  function abrirAgregarProyecto() {
    if (!jornada) return
    setProyectoExtraSel('')
    setResponsableExtraSel('')
    fetch('/api/asistencia/jornada/responsables')
      .then(r => (r.ok ? r.json() : { equipo: [], otros: [] }))
      .then((d: { equipo: UsuarioOpt[]; otros: UsuarioOpt[] }) => {
        setEquipoUsuarios(d.equipo ?? [])
        setOtrosUsuarios(d.otros ?? [])
      })
      .catch(() => {})
    setDialogProyecto(true)
  }

  async function agregarProyectoDia() {
    if (!jornada || !proyectoExtraSel) return
    setAgregandoProyecto(true)
    try {
      const r = await fetch(`/api/asistencia/jornada/${jornada.id}/proyectos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proyectoId: proyectoExtraSel,
          responsableId: responsableExtraSel || undefined,
        }),
      })
      const data = await r.json()
      if (!r.ok) {
        toast.error(data.message || 'No se pudo agregar el proyecto')
        return
      }
      toast.success(
        data.yaExistia
          ? `${data.proyecto?.codigo} ya estaba en esta asistencia`
          : `${data.proyecto?.codigo} agregado: su jornada ya está en Mi Jornada`,
      )
      setDialogProyecto(false)
      cargarProyectosDia(jornada.id)
    } catch {
      toast.error('No se pudo agregar el proyecto')
    } finally {
      setAgregandoProyecto(false)
    }
  }

  function abrirReasignar(p: ProyectoDia) {
    setReasignarSel('')
    setJornadaAReasignar(p)
    const pid = p.proyecto?.id
    fetch(`/api/asistencia/jornada/responsables${pid ? `?proyectoId=${pid}` : ''}`)
      .then(r => (r.ok ? r.json() : { equipo: [], otros: [] }))
      .then((d: { equipo: UsuarioOpt[]; otros: UsuarioOpt[] }) => {
        setEquipoUsuarios(d.equipo ?? [])
        setOtrosUsuarios(d.otros ?? [])
      })
      .catch(() => {})
  }

  async function reasignarJornada() {
    if (!jornadaAReasignar || !reasignarSel) return
    setReasignando(true)
    try {
      const r = await fetch(`/api/horas-hombre/jornada/${jornadaAReasignar.id}/reasignar`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ supervisorId: reasignarSel }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) {
        toast.error(data.error || 'No se pudo cambiar el responsable')
        return
      }
      toast.success(
        `${jornadaAReasignar.proyecto?.codigo ?? 'La jornada'} ahora es de ` +
        `${[...equipoUsuarios, ...otrosUsuarios].find(u => u.id === reasignarSel)?.name ?? 'esa persona'}.`,
      )
      setJornadaAReasignar(null)
      if (jornada) cargarProyectosDia(jornada.id)
    } catch {
      toast.error('No se pudo cambiar el responsable')
    } finally {
      setReasignando(false)
    }
  }

  function abrirTransferir() {
    if (!jornada) return
    setTransferSel('')
    // Cargar el equipo del proyecto (si lo hay) + el resto de usuarios.
    const pid = jornada.proyectoId
    fetch(`/api/asistencia/jornada/responsables${pid ? `?proyectoId=${pid}` : ''}`)
      .then(r => r.ok ? r.json() : { equipo: [], otros: [] })
      .then((d: { equipo: UsuarioOpt[]; otros: UsuarioOpt[] }) => {
        setEquipoUsuarios(d.equipo ?? [])
        setOtrosUsuarios(d.otros ?? [])
      })
      .catch(() => {})
    setDialogTransferir(true)
  }

  async function transferirAsistencia() {
    if (!jornada || !transferSel) return
    setTransfiriendo(true)
    try {
      const r = await fetch(`/api/asistencia/jornada/${jornada.id}/transferir`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ supervisorId: transferSel }),
      })
      const data = await r.json()
      if (!r.ok) {
        toast.error(data.error || 'No se pudo transferir la asistencia')
        return
      }
      toast.success(`Asistencia transferida a ${data.responsable?.name || data.responsable?.email}`)
      setDialogTransferir(false)
      setJornada(null)
      setQrImg('')
      setAsistencias([])
      cargarHistorial()
    } catch {
      toast.error('No se pudo transferir la asistencia')
    } finally {
      setTransfiriendo(false)
    }
  }

  /**
   * Cierra una asistencia por id, no solo la que está en pantalla: las de más
   * de 36 h ya no salen arriba con el QR, pero sí en el historial, y el dueño
   * es quien sabe a qué hora se fue su gente.
   */
  async function cerrarJornada(
    salidas?: Array<{ userId: string; hora: string }>,
    sesionId?: string,
  ) {
    const id = sesionId ?? cerrandoId ?? jornada?.id
    if (!id) return
    if (!salidas && !confirm('¿Cerrar asistencia de campo? Los trabajadores ya no podrán marcar con este QR.')) return
    setCerrandoId(id)
    setLoading(true)
    try {
      const r = await fetch(`/api/asistencia/jornada/${id}/cerrar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(salidas ? { salidas } : {}),
      })
      const data = await r.json().catch(() => ({}))

      // Queda gente con ingreso y sin salida: el supervisor indica la hora.
      if (r.status === 409 && Array.isArray(data.pendientes)) {
        setPendientesSalida(data.pendientes)
        setHorasSalida(
          Object.fromEntries(
            data.pendientes.map((p: PendienteSalida) => [p.userId, data.horaSugerida || '']),
          ),
        )
        setDialogSalidas(true)
        return
      }
      if (!r.ok) {
        toast.error(data.message || 'No se pudo cerrar la asistencia')
        return
      }

      setDialogSalidas(false)
      setPendientesSalida([])
      setCerrandoId(null)
      // Solo limpiar el QR si lo que se cerró es la sesión en pantalla.
      if (id === jornada?.id) {
        setJornada(null)
        setQrImg('')
        setAsistencias([])
      }
      cargarHistorial()
      toast.success(
        data.salidasCreadas > 0
          ? `Asistencia cerrada · ${data.salidasCreadas} salida(s) registradas por ti`
          : 'Asistencia cerrada',
      )
    } finally {
      setLoading(false)
    }
  }

  async function marcarPropio(tipo: 'ingreso' | 'salida', confirmarIngresoRepetido = false) {
    if (!jornada) return
    if (!deviceRef.current) deviceRef.current = await getDeviceInfo()
    setLoadingMiMarcaje(true)
    setMiMarcaje(null)
    try {
      const tokenRes = await fetch(`/api/asistencia/jornada/${jornada.id}/token`)
      const { payload } = await tokenRes.json()
      const coords = geo.coords || (await geo.solicitar())
      const res = await fetch('/api/asistencia/marcar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo,
          qrPayload: payload,
          latitud: coords?.latitud,
          longitud: coords?.longitud,
          precisionGps: coords?.precision,
          device: deviceRef.current,
          confirmarIngresoRepetido,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        // Ya está dentro: lo normal es que quisiera marcar su salida.
        if (res.status === 409 && json.codigo === 'ya_tiene_ingreso') {
          setYaDentroDesde(json.desde)
          return
        }
        setMiMarcaje({ ok: false, mensaje: json.message || 'Error al marcar' })
        toast.error(json.message || 'Error al marcar')
      } else {
        setMiMarcaje({ ok: true, mensaje: json.mensaje, estado: json.asistencia?.estado })
        toast.success(`Marcaje guardado a las ${json.hora}`)
      }
    } catch {
      toast.error('Error de red')
    } finally {
      setLoadingMiMarcaje(false)
    }
  }

  if (status === 'loading') {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  const segundosRestantes = Math.max(0, Math.floor((expiraEn - now) / 1000))

  return (
    <div className="container mx-auto max-w-4xl px-4 py-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Asistencia de Campo</h1>
        <p className="text-sm text-muted-foreground">
          Activa el QR del día en tu ubicación para que tu equipo (y tú) pueda marcar ingreso y salida
        </p>
      </div>

      {!jornada && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Play className="h-5 w-5" /> Abrir asistencia de campo
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="mb-2 block text-sm font-medium">Ubicación</label>
              <Select value={ubicacionSel} onValueChange={v => { setUbicacionSel(v); setProyectoSel('') }}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona oficina o planta" />
                </SelectTrigger>
                <SelectContent>
                  {ubicaciones.map(u => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.nombre} ({u.tipo})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">
                Proyecto del día
              </label>
              <Select value={proyectoSel || '__none__'} onValueChange={v => setProyectoSel(v === '__none__' ? '' : v)}>
                <SelectTrigger className={!proyectoSel ? 'border-amber-400 text-amber-700' : undefined}>
                  <SelectValue placeholder="Selecciona proyecto del día" />
                </SelectTrigger>
                <SelectContent>
                  {proyectosFiltrados.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Proyectos de cliente</SelectLabel>
                      {proyectosFiltrados.map(p => (
                        <SelectItem key={p.id} value={p.id}>
                          <span className="font-mono text-xs text-muted-foreground mr-1">{p.codigo}</span>
                          {p.nombre}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {proyectosInternos.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Sin proyecto de cliente — va a un centro de costo</SelectLabel>
                      {proyectosInternos.map(p => (
                        <SelectItem key={p.id} value={p.id}>
                          <span className="font-mono text-xs text-muted-foreground mr-1">{p.codigo}</span>
                          {p.nombre}
                          {p.centroCosto && (
                            <span className="ml-1 text-xs text-muted-foreground">· {p.centroCosto.nombre}</span>
                          )}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  <SelectGroup>
                    <SelectLabel>Otro</SelectLabel>
                    <SelectItem value="__none__">Sin proyecto</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              {proyectoSel ? (
                <p className="mt-1 text-xs text-blue-600">
                  Se creará automáticamente una jornada de trabajo para este proyecto
                </p>
              ) : (
                // Abrir sin proyecto deja el día sin jornada: la gente marca, pero
                // sus horas no llegan a ningún lado y nadie se entera hasta que se
                // revisa. Ya pasó 42 veces. Si no hay proyecto de cliente, el
                // destino correcto es un proyecto interno, no "sin proyecto".
                <div className="mt-2 flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-medium">No estás eligiendo proyecto.</p>
                    <p className="mt-0.5">
                      La cuadrilla podrá marcar, pero el día no tendrá jornada de trabajo y sus horas
                      no se cargarán a ningún proyecto ni centro de costo. Si hoy no es de un cliente,
                      elige uno de los internos de la lista{proyectosInternos.length > 0 && (
                        <> (<span className="font-mono">{proyectosInternos.map(p => p.codigo).join(', ')}</span>)</>
                      )}.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {proyectoSel && (
              <div>
                <label className="mb-2 block text-sm font-medium">Responsable de la jornada</label>
                <Select value={responsableSel} onValueChange={setResponsableSel}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona responsable" />
                  </SelectTrigger>
                  <SelectContent>
                    {equipoUsuarios.length > 0 && (
                      <SelectGroup>
                        <SelectLabel>Equipo del proyecto</SelectLabel>
                        {equipoUsuarios.map(u => (
                          <SelectItem key={u.id} value={u.id}>
                            {u.name || u.email}{u.id === miId ? ' (yo)' : ''}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                    <SelectGroup>
                      <SelectLabel>Otros usuarios</SelectLabel>
                      {otrosUsuarios.map(u => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name || u.email}{u.id === miId ? ' (yo)' : ''}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {!responsableSel || responsableSel === miId ? (
                    <>Tú serás el responsable: esta jornada de trabajo te aparecerá en <span className="font-medium">Mi Jornada</span> para registrar horas, tareas y avance, y cerrarla.</>
                  ) : (
                    <><span className="font-medium">{[...equipoUsuarios, ...otrosUsuarios].find(u => u.id === responsableSel)?.name || 'La persona seleccionada'}</span> será el responsable: la jornada le aparecerá en su <span className="font-medium">Mi Jornada</span> para procesarla. Tú sigues controlando la asistencia/QR y quedas registrado como creador.</>
                  )}
                </p>
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              <MapPin className="mr-1 inline h-3 w-3" />
              {geo.coords
                ? `GPS listo (±${Math.round(geo.coords.precision)}m)`
                : 'Sin GPS — puedes abrirla igual'}
            </p>
            {/* Lo que se abre es el QR, no la asistencia de nadie. Decirlo evita
                que el supervisor espere a estar en obra para dejarlo listo. */}
            <p className="rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-800">
              No hace falta que estés en la zona para abrirla. Déjala lista antes y
              tu cuadrilla marca a la hora que llega, sin esperarte. El GPS sí se
              valida a cada persona cuando marca.
            </p>
            <Button
              className="w-full"
              size="lg"
              disabled={loading || !ubicacionSel}
              onClick={iniciarJornada}
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Play className="mr-2 h-4 w-4" />
              )}
              Abrir Asistencia
            </Button>
          </CardContent>
        </Card>
      )}

      {jornada && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wifi className="h-5 w-5 text-emerald-600" />
                {jornada.ubicacion.nombre}
              </CardTitle>
              {jornada.proyecto && (
                <p className="text-xs font-medium text-blue-700 bg-blue-50 rounded px-2 py-1 mt-1">
                  Proyecto: <span className="font-mono">{jornada.proyecto.codigo}</span> · {jornada.proyecto.nombre}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Rota en {segundosRestantes}s
              </p>
              {(() => {
                const ing = jornada.horaIngresoOverride || jornada.ubicacion.horaIngreso
                const sal = jornada.horaSalidaOverride || jornada.ubicacion.horaSalida
                const esEspecial = !!(jornada.horaIngresoOverride || jornada.horaSalidaOverride)
                const tieneHorario = !!(ing || sal)
                const nocturno = !!(ing && sal && sal <= ing)
                return (
                  <div className={`mt-1 rounded px-2 py-1 text-xs ${esEspecial ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
                    <Clock className="mr-1 inline h-3 w-3" />
                    {tieneHorario ? (
                      <>
                        {esEspecial ? 'Horario especial: ' : 'Horario: '}
                        <span className="font-medium">{ing || '—'} a {sal || '—'}{nocturno ? ' (día siguiente)' : ''}</span>
                        {esEspecial && jornada.motivoOverride ? ` · ${jornada.motivoOverride}` : ''}
                      </>
                    ) : (
                      <>Horario según calendario laboral</>
                    )}
                  </div>
                )
              })()}
            </CardHeader>
            <CardContent className="flex flex-col items-center">
              {qrImg ? (
                <img src={qrImg} alt="QR" className="w-full max-w-xs" />
              ) : (
                <div className="flex h-64 w-full items-center justify-center">
                  <Loader2 className="h-8 w-8 animate-spin" />
                </div>
              )}
              {/* Proyectos trabajados bajo esta asistencia. Si la cuadrilla toca
                  dos proyectos el mismo día, cada uno tiene su jornada de trabajo
                  colgando de esta misma asistencia: ya no hace falta crearla a
                  mano, suelta y sin evidencias. */}
              <div className="mt-4 w-full rounded-md border p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                  <Briefcase className="h-3.5 w-3.5" />
                  Proyectos de hoy ({proyectosDia.length})
                </div>
                {proyectosDia.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Esta asistencia se abrió sin proyecto. Agrega uno para que la jornada
                    de trabajo aparezca en Mi Jornada con sus evidencias.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {proyectosDia.map(p => (
                      <li key={p.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0">
                          <span className="font-mono font-medium">{p.proyecto?.codigo || '—'}</span>
                          <span className="text-muted-foreground"> · {p.supervisor?.name || 'sin responsable'}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          <span className="text-muted-foreground">
                            {p.horas > 0 ? `${p.horas} HH` : 'sin horas'}
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-1.5 text-[11px]"
                            title="Pasar esta jornada a otro responsable"
                            onClick={() => abrirReasignar(p)}
                          >
                            <Users className="mr-1 h-3 w-3" />
                            Cambiar
                          </Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 w-full"
                  onClick={abrirAgregarProyecto}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Trabajar otro proyecto hoy
                </Button>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 w-full"
                onClick={abrirDialogHorario}
              >
                <Settings className="mr-2 h-4 w-4" />
                {(jornada.horaIngresoOverride || jornada.horaSalidaOverride)
                  ? 'Editar horario especial'
                  : 'Cambiar horario (turno especial)'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 w-full"
                onClick={abrirTransferir}
              >
                <Users className="mr-2 h-4 w-4" />
                Transferir asistencia
              </Button>
              <Button
                variant="destructive"
                className="mt-2 w-full"
                onClick={() => cerrarJornada()}
                disabled={loading}
              >
                <StopCircle className="mr-2 h-4 w-4" />
                Cerrar asistencia
              </Button>
            </CardContent>
          </Card>

          <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Mi asistencia</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {miMarcaje && (
                <div className={`flex items-start gap-2 rounded-md border p-3 text-sm ${miMarcaje.ok ? 'border-emerald-400 bg-emerald-50' : 'border-red-400 bg-red-50'}`}>
                  {miMarcaje.ok
                    ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                    : <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />}
                  <span>{miMarcaje.mensaje}</span>
                </div>
              )}
              <div className="flex gap-2">
                <Button
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700"
                  disabled={loadingMiMarcaje}
                  onClick={() => marcarPropio('ingreso')}
                >
                  {loadingMiMarcaje ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogIn className="mr-2 h-4 w-4" />}
                  Marcar ingreso
                </Button>
                <Button
                  className="flex-1 bg-blue-600 hover:bg-blue-700"
                  disabled={loadingMiMarcaje}
                  onClick={() => marcarPropio('salida')}
                >
                  {loadingMiMarcaje ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogOut className="mr-2 h-4 w-4" />}
                  Marcar salida
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" /> Marcajes en tiempo real
              </CardTitle>
            </CardHeader>
            <CardContent>
              {asistencias.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Aún nadie ha marcado. Comparte el QR con tu equipo.
                  {/* Abrir la asistencia no marca a quien la abre: el supervisor
                      puede activar el QR desde la oficina sin estar en obra. */}
                  <span className="mt-2 block text-xs">
                    Tú tampoco: abrir la asistencia no te marca, usa{' '}
                    <span className="font-medium">Marcar ingreso</span> aquí arriba.
                  </span>
                </p>
              ) : (() => {
                const filas = agruparPorPersona(asistencias)
                const dentro = filas.filter(f => f.dentro).length
                return (
                  <>
                    {/* Antes de la lista, lo que decide si se puede cerrar la
                        asistencia: a cuánta gente le falta marcar su salida. */}
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold">{filas.length} {filas.length === 1 ? 'persona' : 'personas'}</span>
                      {dentro > 0 ? (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                          {dentro} sin marcar salida
                        </span>
                      ) : (
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-slate-700">todos cerraron</span>
                      )}
                    </div>
                    <div className="overflow-hidden rounded-md border">
                      <div className="grid grid-cols-[1fr_3.4rem_3.4rem_3.8rem] gap-1 border-b bg-muted/60 px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        <span>Persona</span>
                        <span className="text-center">Entró</span>
                        <span className="text-center">Salió</span>
                        <span className="text-center">Horas</span>
                      </div>
                      {filas.map(f => {
                        const d = duracion(f)
                        return (
                          <div
                            key={f.userId}
                            className={`grid grid-cols-[1fr_3.4rem_3.4rem_3.8rem] items-center gap-1 border-b px-2 py-1.5 text-xs last:border-0 ${f.dentro ? 'bg-emerald-50/70' : ''}`}
                          >
                            <span className="min-w-0">
                              <span className="block truncate font-medium">{f.nombre}</span>
                              {f.ingreso && f.ingreso.minutosTarde > 0 && (
                                <span className="block text-[10px] text-red-600">
                                  {formatearTardanza(f.ingreso.minutosTarde)} tarde
                                </span>
                              )}
                              {f.soloSalida && (
                                <span className="block text-[10px] font-medium text-red-600">
                                  marcó salida sin haber entrado aquí
                                </span>
                              )}
                              {[f.ingreso, f.salida].some(m => m && m.distanciaMetros != null && !m.dentroGeofence) && (
                                <span className="block text-[10px] text-red-600">
                                  <MapPin className="mr-0.5 inline h-2.5 w-2.5" />fuera de sede
                                </span>
                              )}
                            </span>
                            <span className={`text-center font-mono ${f.ingreso ? '' : 'text-red-500'}`}>
                              {f.ingreso ? horaLima(f.ingreso.fechaHora) : '—'}
                            </span>
                            <span className={`text-center font-mono ${f.salida ? '' : 'font-bold text-emerald-700'}`}>
                              {f.salida ? horaLima(f.salida.fechaHora) : '—'}
                            </span>
                            <span className="text-center">
                              {d ? (
                                <>
                                  <span className={`block font-mono font-semibold ${d.enCurso ? 'text-emerald-700' : ''}`}>
                                    {d.texto}
                                  </span>
                                  {d.enCurso && (
                                    <span className="block text-[9px] uppercase text-emerald-700">en obra</span>
                                  )}
                                </>
                              ) : (
                                <span className="text-red-500">—</span>
                              )}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </>
                )
              })()}
            </CardContent>
          </Card>
          </div>
        </div>
      )}

      {/* Historial de mis asistencias */}
      {historial.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
              <span className="flex items-center gap-2">
                <Clock className="h-5 w-5" />
                {verTodas ? 'Asistencias de todos' : 'Mis asistencias'}
              </span>
              {esAdmin && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { const v = !verTodas; setVerTodas(v); cargarHistorial(v) }}
                >
                  {verTodas ? 'Ver solo las mías' : 'Ver las de todos'}
                </Button>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {historial.map(h => (
                <li key={h.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {h.ubicacion}
                      {h.proyectoCodigo && (
                        <span className="ml-1.5 font-mono text-xs text-blue-700">{h.proyectoCodigo}</span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {!h.esMia && (
                        <span className="mr-1 font-medium text-foreground">{h.supervisor} ·</span>
                      )}
                      {new Date(h.fecha).toLocaleDateString('es-PE', {
                        weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
                      })}
                      {' · '}{h.marcajes} marcaje{h.marcajes !== 1 ? 's' : ''}
                      {' · '}
                      {h.activa
                        ? <span className="font-medium text-emerald-600">activa</span>
                        : <span>cerrada</span>}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {h.activa && (h.esMia || esAdmin) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                        onClick={() => cerrarJornada(undefined, h.id)}
                        disabled={loading}
                        title="Cerrar esta asistencia. Si falta gente por marcar salida, te pedirá la hora."
                      >
                        <StopCircle className="mr-1 h-4 w-4" />
                        Cerrar
                      </Button>
                    )}
                    {(esAdmin || (h.esMia && h.activa)) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setEliminarObjetivo(h)}
                        title={h.activa ? 'Eliminar asistencia activa' : 'Eliminar asistencia'}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] text-muted-foreground">
              {esAdmin
                ? 'Como administrador puedes eliminar cualquier asistencia, también las de otros y las ya cerradas (p. ej. una prueba).'
                : 'Solo puedes eliminar tu asistencia activa (p. ej. si la abriste por error). Las asistencias pasadas las gestiona un administrador.'}
            </p>
          </CardContent>
        </Card>
      )}

      {/* Confirmar eliminación de asistencia */}
      <Dialog open={!!eliminarObjetivo} onOpenChange={v => !v && setEliminarObjetivo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar asistencia</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            <p>
              Vas a eliminar la asistencia de{' '}
              <span className="font-medium">{eliminarObjetivo?.ubicacion}</span>
              {eliminarObjetivo?.proyectoCodigo ? ` (${eliminarObjetivo.proyectoCodigo})` : ''}
              {eliminarObjetivo && (
                <> del {new Date(eliminarObjetivo.fecha).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })}</>
              )}.
            </p>
            <p className="rounded-md bg-red-50 px-3 py-2 text-red-700">
              Se borrarán <span className="font-semibold">{eliminarObjetivo?.marcajes ?? 0} marcaje(s)</span> registrados (ingresos/salidas).
              La jornada de trabajo asociada <span className="font-medium">se conserva</span> (puedes eliminarla aparte desde Mi Jornada).
              Esta acción no se puede deshacer.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEliminarObjetivo(null)} disabled={eliminando}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={eliminarAsistencia} disabled={eliminando}>
              {eliminando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!yaDentroDesde} onOpenChange={v => !v && setYaDentroDesde(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Ya estás dentro desde las {yaDentroDesde}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Tienes un ingreso abierto y todavía no marcaste tu salida. Si te estás
            retirando, marca tu salida. Un segundo ingreso dejaría tus horas del día
            mal contadas.
          </p>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => setYaDentroDesde(null)}>Cancelar</Button>
            <Button
              variant="ghost"
              onClick={() => { setYaDentroDesde(null); void marcarPropio('ingreso', true) }}
            >
              Marcar otro ingreso igual
            </Button>
            <Button
              className="bg-blue-600 hover:bg-blue-700"
              onClick={() => { setYaDentroDesde(null); void marcarPropio('salida') }}
            >
              <LogOut className="mr-2 h-4 w-4" />
              Marcar salida
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogHorario} onOpenChange={setDialogHorario}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Horario especial de la asistencia (turno tarde/noche)</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Sobrescribe el horario oficial de la ubicación solo para esta jornada (ej. turno tarde,
              reunión temprana, obra nocturna). Déjalo vacío para usar el horario normal.
              {' '}Si la salida es <span className="font-medium">al día siguiente</span> (ej. 19:00 a 07:00),
              ingrésala igual: el sistema la entiende como del día siguiente.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Hora de ingreso</Label>
                <Input
                  type="time"
                  value={horarioForm.horaIngresoOverride}
                  onChange={e => setHorarioForm(f => ({ ...f, horaIngresoOverride: e.target.value }))}
                />
              </div>
              <div>
                <Label className="text-xs">Hora de salida</Label>
                <Input
                  type="time"
                  value={horarioForm.horaSalidaOverride}
                  onChange={e => setHorarioForm(f => ({ ...f, horaSalidaOverride: e.target.value }))}
                />
              </div>
            </div>
            <div>
              <Label className="text-xs">Motivo del horario excepcional</Label>
              <Input
                placeholder="Ej. Turno B - tarde"
                value={horarioForm.motivoOverride}
                onChange={e => setHorarioForm(f => ({ ...f, motivoOverride: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogHorario(false)}>Cancelar</Button>
            <Button onClick={guardarHorario} disabled={guardandoHorario}>
              {guardandoHorario && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Salidas pendientes al cerrar */}
      <Dialog open={dialogSalidas} onOpenChange={setDialogSalidas}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Falta registrar salidas</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Est{pendientesSalida.length === 1 ? 'a persona marcó' : 'as personas marcaron'} su
              ingreso pero no su salida. Indica a qué hora se {pendientesSalida.length === 1 ? 'fue' : 'fueron'} y
              se registrará a tu nombre como salida manual.
            </p>
            <div className="space-y-2">
              {pendientesSalida.map(p => (
                <div key={p.userId} className="flex items-center justify-between gap-3 rounded-md border p-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{p.nombre}</p>
                    <p className="text-[11px] text-muted-foreground">
                      Ingresó{' '}
                      {new Date(p.horaIngreso).toLocaleTimeString('es-PE', {
                        hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima',
                      })}
                    </p>
                  </div>
                  <Input
                    type="time"
                    className="w-32"
                    value={horasSalida[p.userId] ?? ''}
                    onChange={e =>
                      setHorasSalida(prev => ({ ...prev, [p.userId]: e.target.value }))
                    }
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogSalidas(false)} disabled={loading}>
                Cancelar
              </Button>
              <Button
                onClick={() =>
                  cerrarJornada(
                    pendientesSalida.map(p => ({ userId: p.userId, hora: horasSalida[p.userId] })),
                    cerrandoId ?? undefined,
                  )
                }
                disabled={loading || pendientesSalida.some(p => !horasSalida[p.userId])}
              >
                Registrar salidas y cerrar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Cambiar el responsable de una jornada del dia */}
      <Dialog open={!!jornadaAReasignar} onOpenChange={v => !v && setJornadaAReasignar(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Cambiar responsable de {jornadaAReasignar?.proyecto?.codigo ?? 'la jornada'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Hoy es de{' '}
              <span className="font-medium">
                {jornadaAReasignar?.supervisor?.name ?? 'nadie'}
              </span>. Quien la reciba la verá en su{' '}
              <span className="font-medium">Mi Jornada</span> para cargar horas, tareas y
              avance, y aparecerá como responsable en la pantalla de marcar. Los marcajes
              de la gente no se mueven: la asistencia y el QR siguen igual.
            </p>
            <div>
              <label className="mb-2 block text-sm font-medium">Nuevo responsable</label>
              <Select value={reasignarSel} onValueChange={setReasignarSel}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona persona" />
                </SelectTrigger>
                <SelectContent>
                  {equipoUsuarios.filter(u => u.id !== jornadaAReasignar?.supervisor?.id).length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Equipo del proyecto</SelectLabel>
                      {equipoUsuarios
                        .filter(u => u.id !== jornadaAReasignar?.supervisor?.id)
                        .map(u => (
                          <SelectItem key={u.id} value={u.id}>
                            {u.name || u.email}{u.id === miId ? ' (yo)' : ''}
                          </SelectItem>
                        ))}
                    </SelectGroup>
                  )}
                  <SelectGroup>
                    <SelectLabel>Otros usuarios</SelectLabel>
                    {otrosUsuarios
                      .filter(u => u.id !== jornadaAReasignar?.supervisor?.id)
                      .map(u => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name || u.email}{u.id === miId ? ' (yo)' : ''}
                        </SelectItem>
                      ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setJornadaAReasignar(null)} disabled={reasignando}>
              Cancelar
            </Button>
            <Button onClick={reasignarJornada} disabled={!reasignarSel || reasignando}>
              {reasignando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Cambiar responsable
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Transferir asistencia */}
      <Dialog open={dialogTransferir} onOpenChange={setDialogTransferir}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transferir asistencia de campo</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Pasa el control de <span className="font-medium">esta asistencia</span> (QR y marcajes)
              a otra persona, por ejemplo si debes retirarte. El nuevo responsable la verá activa
              en su pantalla y tú dejarás de verla. La <span className="font-medium">jornada de
              trabajo</span> (horas, tareas y avance) no se mueve aquí: se reasigna por separado
              desde <span className="font-medium">Mi Jornada</span>.
            </p>
            <div>
              <label className="mb-2 block text-sm font-medium">Transferir a</label>
              <Select value={transferSel} onValueChange={setTransferSel}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona persona" />
                </SelectTrigger>
                <SelectContent>
                  {equipoUsuarios.filter(u => u.id !== miId).length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Equipo del proyecto</SelectLabel>
                      {equipoUsuarios.filter(u => u.id !== miId).map(u => (
                        <SelectItem key={u.id} value={u.id}>{u.name || u.email}</SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  <SelectGroup>
                    <SelectLabel>Otros usuarios</SelectLabel>
                    {otrosUsuarios.filter(u => u.id !== miId).map(u => (
                      <SelectItem key={u.id} value={u.id}>{u.name || u.email}</SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogTransferir(false)} disabled={transfiriendo}>
              Cancelar
            </Button>
            <Button onClick={transferirAsistencia} disabled={!transferSel || transfiriendo}>
              {transfiriendo && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Transferir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogProyecto} onOpenChange={setDialogProyecto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Trabajar otro proyecto hoy</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              La gente ya marcó: esta asistencia sirve para todos los proyectos del día.
              Se crea una <span className="font-medium">jornada de trabajo</span> aparte para
              este proyecto, con sus evidencias, colgando de la misma asistencia. Las horas de
              cada persona se <span className="font-medium">reparten</span> entre los proyectos
              del día, no se suman.
            </p>
            <div>
              <label className="mb-2 block text-sm font-medium">Proyecto</label>
              <Select value={proyectoExtraSel} onValueChange={setProyectoExtraSel}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona el otro proyecto" />
                </SelectTrigger>
                <SelectContent>
                  {proyectos
                    .filter(p => !proyectosDia.some(d => d.proyecto?.id === p.id))
                    .map(p => (
                      <SelectItem key={p.id} value={p.id}>
                        <span className="font-mono">{p.codigo}</span> · {p.nombre}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">
                Responsable <span className="font-normal text-muted-foreground">(opcional)</span>
              </label>
              <Select value={responsableExtraSel || '__yo__'} onValueChange={v => setResponsableExtraSel(v === '__yo__' ? '' : v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__yo__">Yo</SelectItem>
                  {equipoUsuarios.filter(u => u.id !== miId).length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Equipo del proyecto</SelectLabel>
                      {equipoUsuarios.filter(u => u.id !== miId).map(u => (
                        <SelectItem key={u.id} value={u.id}>{u.name || u.email}</SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  <SelectGroup>
                    <SelectLabel>Otros usuarios</SelectLabel>
                    {otrosUsuarios.filter(u => u.id !== miId).map(u => (
                      <SelectItem key={u.id} value={u.id}>{u.name || u.email}</SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Quien la verá en <span className="font-medium">Mi Jornada</span> para cargar
                horas, tareas y avance de este proyecto.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogProyecto(false)} disabled={agregandoProyecto}>
              Cancelar
            </Button>
            <Button onClick={agregarProyectoDia} disabled={!proyectoExtraSel || agregandoProyecto}>
              {agregandoProyecto && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Agregar proyecto
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
