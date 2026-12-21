'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useSession } from 'next-auth/react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import {
  MapPin,
  QrCode,
  LogIn,
  LogOut,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Camera,
  X,
  Home,
  Briefcase,
  Info,
  Users,
  UserX,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatearTardanza } from '@/lib/utils/formatTardanza'
import { agruparPorPersona, horaLima, duracion } from '@/lib/utils/marcajesPorPersona'

// Leaflet usa window/document en su inicialización. Lo cargamos client-side
// para evitar SSR errors y para que su bundle no pese en el primer render.
const MapaSedesCercanas = dynamic(
  () => import('@/components/asistencia/MapaSedesCercanas'),
  { ssr: false, loading: () => <div className="h-[280px] w-full animate-pulse rounded-md bg-muted" /> },
)
import { getDeviceInfo } from '@/lib/utils/deviceFingerprint'
import { useGeolocation } from '@/lib/hooks/useGeolocation'
import { haversineMetros } from '@/lib/utils/geofence'
import { useQrScanner } from '@/lib/hooks/useQrScanner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { TipoMarcaje } from '@prisma/client'

type TipoBotón = TipoMarcaje

const TIPOS: Array<{ value: TipoBotón; label: string; icon: any; color: string }> = [
  { value: 'ingreso', label: 'Ingreso', icon: LogIn, color: 'bg-emerald-600 hover:bg-emerald-700' },
  { value: 'salida', label: 'Salida', icon: LogOut, color: 'bg-blue-600 hover:bg-blue-700' },
]

interface ModoHoy {
  esRemoto: boolean
  esConfianza?: boolean
  origen?: 'solicitud' | 'modalidad_fija' | 'modalidad_hibrida'
  razon?: string
}

interface JornadaCampo {
  id: string
  fecha: string
  iniciadaEn: string
  horaIngresoOverride: string | null
  horaSalidaOverride: string | null
  ubicacion: {
    id: string
    nombre: string
    horaIngreso: string | null
    horaSalida: string | null
    latitud: number
    longitud: number
    radioMetros: number
  }
  proyecto: { codigo: string; nombre: string } | null
  /** Todos los proyectos del día bajo esta asistencia, no solo el principal. */
  proyectos: Array<{ codigo: string; nombre: string }>
  /** Quien está en obra con el QR: el responsable de la jornada de trabajo. */
  responsable: { id: string; name: string | null }
  /** Quien la abrió. Puede no ser el mismo (se abre desde la oficina). */
  creador: { id: string; name: string | null }
  supervisor: { id: string; name: string | null }
}

interface MarcajeCampo {
  id: string
  userId: string
  tipo: string
  fechaHora: string
  estado: string
  dentroGeofence: boolean
  distanciaMetros: number | null
  minutosTarde: number
  user: { id: string; name: string | null; email: string }
}

export default function MarcarPage() {
  const { data: session, status } = useSession()
  const miId = session?.user?.id ?? ''
  const geo = useGeolocation()
  const [tipoSel, setTipoSel] = useState<TipoBotón | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [modoHoy, setModoHoy] = useState<ModoHoy | null>(null)
  const [jornadasCampo, setJornadasCampo] = useState<JornadaCampo[]>([])
  const [marcajesPorJornada, setMarcajesPorJornada] = useState<Record<string, MarcajeCampo[]>>({})
  const [expandidas, setExpandidas] = useState<Set<string>>(new Set())
  const [cargandoMarcajes, setCargandoMarcajes] = useState<string | null>(null)
  const [permisoGps, setPermisoGps] = useState<'prompt' | 'granted' | 'denied' | 'unknown'>('unknown')
  const [dialogGpsBloqueado, setDialogGpsBloqueado] = useState(false)
  const [cercanas, setCercanas] = useState<null | {
    sedeEnZona: { id: string; nombre: string; tipo: string; latitud: number; longitud: number; distanciaMetros: number; radioMetros: number } | null
    sedesCercanas: Array<{ id: string; nombre: string; tipo: string; latitud: number; longitud: number; distanciaMetros: number; radioMetros: number; dentro: boolean }>
    sedeRemota: { id: string; nombre: string; latitud: number; longitud: number; distanciaMetros: number; radioMetros: number; dentro: boolean } | null
  }>(null)
  const [cargandoCercanas, setCargandoCercanas] = useState(false)
  const [dialogVisitaExterna, setDialogVisitaExterna] = useState(false)
  const [dialogYaDentro, setDialogYaDentro] = useState<null | {
    desde: string; jornadaAsistenciaId?: string
  }>(null)
  const [visitaTipo, setVisitaTipo] = useState<TipoBotón>('ingreso')
  const [visitaLugar, setVisitaLugar] = useState('')
  const [ultimoResultado, setUltimoResultado] = useState<null | {
    ok: boolean
    titulo?: string
    lineas?: string[]
    mensaje: string
    estado?: string
  }>(null)
  const scannerElemId = 'qr-scanner-target'
  const deviceRef = useRef<Awaited<ReturnType<typeof getDeviceInfo>> | null>(null)

  const { scanning, error: scanError, iniciar, detener } = useQrScanner(async qrPayload => {
    await detener()
    setScannerOpen(false)
    if (tipoSel) await enviarMarcaje(tipoSel, qrPayload)
  })

  // Carga los marcajes de una jornada de campo (quién ha registrado ingreso/salida).
  // El endpoint en-vivo está abierto a cualquier trabajador autenticado, así que
  // todos pueden ver la lista — en campo se busca justamente esa transparencia.
  const cargarMarcajes = async (jornadaId: string) => {
    setCargandoMarcajes(jornadaId)
    try {
      const r = await fetch(`/api/asistencia/jornada/${jornadaId}/en-vivo`)
      if (r.ok) {
        const data = await r.json()
        setMarcajesPorJornada(prev => ({ ...prev, [jornadaId]: data.asistencias || [] }))
      }
    } catch {
      /* silencioso: el conteo simplemente no aparece */
    } finally {
      setCargandoMarcajes(null)
    }
  }

  const toggleMarcajes = (jornadaId: string) => {
    setExpandidas(prev => {
      const next = new Set(prev)
      if (next.has(jornadaId)) next.delete(jornadaId)
      else { next.add(jornadaId); cargarMarcajes(jornadaId) }
      return next
    })
  }

  useEffect(() => {
    getDeviceInfo().then(d => {
      deviceRef.current = d
    })
    fetch('/api/asistencia/modo-hoy')
      .then(r => r.json())
      .then(setModoHoy)
      .catch(() => setModoHoy({ esRemoto: false }))

    fetch('/api/asistencia/jornada/activas')
      .then(r => r.ok ? r.json() : [])
      .then((js: JornadaCampo[]) => {
        setJornadasCampo(js)
        // Los marcajes se cargan solos: el conteo y el "ya marcaste aquí" tienen
        // que verse sin tocar nada. Esperar a que alguien despliegue la ficha fue
        // justo lo que hizo que se marcara en la asistencia equivocada.
        js.forEach(j => cargarMarcajes(j.id))
      })
      .catch(() => {})

    // Consultar el estado del permiso de geolocalización para detectar de antemano
    // si el navegador lo tiene bloqueado y poder mostrar instrucciones de recuperación.
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then(p => {
          setPermisoGps(p.state)
          p.onchange = () => setPermisoGps(p.state)
        })
        .catch(() => setPermisoGps('unknown'))
    }
  }, [])

  // Cargar sedes cercanas cuando obtenemos GPS. Para confianza también — el mapa es
  // informativo (puede marcar igual estando fuera) pero sirve para ubicarse en zona.
  useEffect(() => {
    if (!geo.coords) return
    setCargandoCercanas(true)
    fetch(`/api/asistencia/ubicaciones/cercanas?lat=${geo.coords.latitud}&lon=${geo.coords.longitud}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => setCercanas(d))
      .catch(() => setCercanas(null))
      .finally(() => setCargandoCercanas(false))
  }, [geo.coords])

  // Pre-solicitar GPS al cargar para que aparezca el mapa de sedes sin que el usuario
  // tenga que tocar "Marcar" primero. Aplica a todos (incluido confianza, donde el
  // mapa es informativo).
  // Ojo: NO nos guiamos por `permisoGps === 'denied'` para decidir si intentar —
  // `navigator.permissions.query({name:'geolocation'})` es conocido por reportar
  // estados incorrectos/obsoletos en Safari/iOS (puede decir "denied" aunque el
  // permiso real esté concedido). Intentamos siempre; si de verdad está denegado,
  // el navegador falla rápido sin mostrar un prompt nuevo (ya lo recuerda por origen).
  useEffect(() => {
    if (geo.coords) return
    geo.solicitar()
  }, [geo.coords, geo.solicitar])

  async function enviarMarcaje(
    tipo: TipoBotón,
    qrPayload?: string,
    visitaExterna?: { lugar: string },
    jornadaAsistenciaId?: string,
    confirmarIngresoRepetido?: boolean,
  ) {
    if (!deviceRef.current) deviceRef.current = await getDeviceInfo()
    setLoading(true)
    setUltimoResultado(null)
    try {
      const res = await fetch('/api/asistencia/marcar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo,
          qrPayload,
          latitud: geo.coords?.latitud,
          longitud: geo.coords?.longitud,
          precisionGps: geo.coords?.precision,
          device: deviceRef.current,
          visitaExterna,
          jornadaAsistenciaId,
          confirmarIngresoRepetido,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        // Si el server detecta que está fuera de toda sede (oficial o remota),
        // abrimos el flujo de visita externa para que el trabajador describa
        // dónde está realmente — funciona para presenciales y remotos.
        // Ya está dentro. Casi siempre quiso marcar su salida, así que se lo
        // ofrecemos en vez de dejarle un segundo ingreso que luego hay que reparar.
        if (res.status === 409 && json.codigo === 'ya_tiene_ingreso') {
          setDialogYaDentro({ desde: json.desde, jornadaAsistenciaId })
          return
        }
        if (res.status === 409 && json.codigo === 'fuera_de_toda_sede') {
          setVisitaTipo(tipo)
          setVisitaLugar('')
          setDialogVisitaExterna(true)
          return
        }
        setUltimoResultado({ ok: false, mensaje: json.message || 'Error al marcar' })
        toast.error(json.message || 'Error al marcar')
      } else {
        setUltimoResultado({
          ok: true,
          titulo: json.titulo,
          lineas: json.lineas,
          mensaje: json.mensaje,
          estado: json.asistencia.estado,
        })
        toast.success(`Marcaje guardado a las ${json.hora}`)
      }
    } catch (e) {
      toast.error('Error de red')
    } finally {
      setLoading(false)
    }
  }

  async function abrirDialogVisitaExterna(tipo: TipoBotón) {
    setTipoSel(tipo)
    // permisoGps viene de navigator.permissions.query, que en Safari/iOS puede
    // reportar 'denied' de forma incorrecta incluso con geo.coords ya obtenido
    // (bug conocido de WebKit) — por eso solo bloqueamos si además no hay coords.
    if (permisoGps === 'denied' && !geo.coords) {
      setDialogGpsBloqueado(true)
      return
    }
    const c = geo.coords || (await geo.solicitar())
    if (!c) {
      setDialogGpsBloqueado(true)
      return
    }
    setVisitaTipo(tipo)
    setVisitaLugar('')
    setDialogVisitaExterna(true)
  }

  async function confirmarVisitaExterna() {
    const lugar = visitaLugar.trim()
    if (lugar.length < 5) {
      toast.error('Describe el lugar (mínimo 5 caracteres)')
      return
    }
    setDialogVisitaExterna(false)
    await enviarMarcaje(visitaTipo, undefined, { lugar })
  }

  async function onClickTipo(tipo: TipoBotón) {
    setTipoSel(tipo)
    // Personal de confianza: marcaje voluntario sin GPS ni QR
    if (modoHoy?.esConfianza) {
      await enviarMarcaje(tipo)
      return
    }
    // Modo remoto declarado: intentar GPS primero. Si el GPS detecta que están dentro de una
    // sede oficial (planta/oficina/campo), el servidor anula la modalidad remota y el marcaje
    // queda como presencial en esa sede. Si no hay GPS o no están en sede, marca como remoto.
    if (modoHoy?.esRemoto) {
      if (!geo.coords && permisoGps !== 'denied') {
        await geo.solicitar()
      }
      await enviarMarcaje(tipo)
      return
    }
    // Presencial: si el navegador tiene GPS bloqueado, no tiene sentido intentar.
    // (permisoGps puede reportar 'denied' incorrectamente en Safari/iOS aunque el GPS
    // sí funcione — por eso no bloqueamos si ya tenemos coords reales)
    if (permisoGps === 'denied' && !geo.coords) {
      setDialogGpsBloqueado(true)
      return
    }
    // Si ya tenemos coords (normalmente ya están por el pre-fetch al cargar la página),
    // podemos decidir de una vez si corresponde "visita externa" o abrir el scanner.
    if (geo.coords) {
      if (cercanas && !cercanas.sedeEnZona && !cercanas.sedeRemota?.dentro) {
        setVisitaTipo(tipo)
        setVisitaLugar('')
        setDialogVisitaExterna(true)
        return
      }
      setScannerOpen(true)
      setTimeout(() => iniciar(scannerElemId), 100)
      return
    }
    // Aún no hay coords: abrimos la cámara YA, en el mismo gesto de este click, y
    // pedimos el GPS en paralelo (no lo esperamos antes de abrir la cámara).
    // En iOS/Safari, esperar (await) un permiso nativo del sistema (ubicación) antes
    // de solicitar otro permiso distinto (cámara) dentro del mismo handler de click
    // puede hacer que Safari considere "perdido" el gesto del usuario y bloquee
    // getUserMedia — por eso la cámara no debe esperar a que el GPS se resuelva.
    setScannerOpen(true)
    setTimeout(() => iniciar(scannerElemId), 100)
    geo.solicitar().then(c => {
      if (!c) {
        void detener()
        setScannerOpen(false)
        setDialogGpsBloqueado(true)
      }
    })
  }

  async function marcarSinQr() {
    if (!tipoSel) return
    await enviarMarcaje(tipoSel)
  }

  // Para remotos y personal de confianza (admin, gestor, coordinador...) que están
  // en una jornada de campo u oficina: abrir el scanner aunque su modalidad no lo pida.
  // El QR (de sede o de jornada) es evidencia física y prevalece en el servidor.
  // No exigimos GPS: el QR de la jornada ya fija la ubicación; el GPS se pide en
  // paralelo solo como evidencia adicional.
  async function abrirScannerDesdeRemoto(tipo: TipoBotón) {
    setTipoSel(tipo)
    // Abrir la cámara sin esperar al GPS para no perder el gesto del usuario en iOS/Safari.
    setScannerOpen(true)
    setTimeout(() => iniciar(scannerElemId), 100)
    if (!geo.coords && permisoGps !== 'denied') void geo.solicitar()
  }

  if (status === 'loading') {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="container mx-auto max-w-xl px-4 py-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Marcar Asistencia</h1>
        <p className="text-sm text-muted-foreground">
          Control administrativo de ingreso y salida
        </p>
      </div>

      {modoHoy?.esConfianza && (
        <div className="mb-3 flex items-center gap-2 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <Home className="h-4 w-4 shrink-0 text-slate-600" />
          <span>
            <strong className="text-slate-900">Personal de confianza:</strong>{' '}
            marcaje voluntario, sin QR ni GPS.
          </span>
        </div>
      )}

      {modoHoy?.esRemoto && !modoHoy?.esConfianza && (
        <div className="mb-3 flex items-center gap-2 rounded-md border border-purple-300 bg-purple-50 px-3 py-2 text-xs text-purple-800">
          <Home className="h-4 w-4 shrink-0 text-purple-600" />
          <span>
            <strong className="text-purple-900">Modalidad remota hoy:</strong>{' '}
            {modoHoy.razon || 'autorizado'}.
            {' '}Si estás en planta u oficina, tu marcaje quedará como presencial automáticamente.
          </span>
        </div>
      )}

      {jornadasCampo.length > 0 && (
        <div className="mb-3 space-y-2">
          {jornadasCampo.map(j => {
            const marcajes = marcajesPorJornada[j.id] || []
            const expandida = expandidas.has(j.id)
            const cargando = cargandoMarcajes === j.id
            const cargado = j.id in marcajesPorJornada
            // Una fila por persona con su ingreso y su salida. La lista cruda
            // repetía a quien marcó dos veces y no dejaba ver quién sigue dentro.
            const filas = agruparPorPersona(marcajes)
            const personas = filas.length
            const dentro = filas.filter(f => f.dentro).length
            // Lo único que el trabajador necesita saber de un vistazo: si está
            // o no en ESTA asistencia. Sin esto se marca en la equivocada.
            const yo = filas.find(f => f.userId === miId) ?? null
            // Una sesión abierta sigue listándose hasta 36 h, así que la de
            // ayer convive con la de hoy. Sin avisarlo, el trabajador lee los
            // marcajes de ayer creyendo que son los suyos de hoy.
            const fechaJornada = j.fecha ? new Date(j.fecha).toISOString().slice(0, 10) : null
            const hoyLima = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
            const esDeOtroDia = !!fechaJornada && fechaJornada !== hoyLima
            // Marcar sin QR solo si el GPS te pone DENTRO de la zona de esa sede.
            // Hay que elegir la asistencia porque dos supervisores pueden tener una
            // abierta aquí mismo hoy; el servidor no puede adivinar cuál es la tuya.
            // Si el GPS no da, queda el QR, que no depende de él.
            const distanciaASede = geo.coords
              ? haversineMetros(
                  geo.coords.latitud, geo.coords.longitud,
                  j.ubicacion.latitud, j.ubicacion.longitud,
                )
              : null
            const dentroDeZona = distanciaASede != null && distanciaASede <= j.ubicacion.radioMetros
            // Entrar a una asistencia de otro día no tiene sentido. Salir sí: un
            // turno de parada empieza un día y termina al siguiente, y el sábado
            // la cuadrilla de noche se quedó sin poder cerrar su jornada porque
            // el domingo el botón ya no aparecía. Mientras tengas el ingreso
            // abierto ahí, puedes marcar tu salida el día que sea.
            const puedeMarcarIngreso = dentroDeZona && !esDeOtroDia
            const puedeMarcarSalida = dentroDeZona && (!esDeOtroDia || !!yo?.dentro)
            const soloSalida = puedeMarcarSalida && !puedeMarcarIngreso
            return (
              <div
                key={j.id}
                className="rounded-md border border-blue-300 bg-blue-50 px-3 py-2 text-xs text-blue-800"
              >
                <div className="flex items-start gap-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-blue-900 flex flex-wrap items-center gap-x-1.5">
                      <span>
                        Asistencia de campo activa en {j.ubicacion.nombre}
                        {j.fecha && (
                          <span className="ml-1 font-normal text-blue-700">
                            · {new Date(j.fecha).toLocaleDateString('es-PE', {
                              weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC',
                            })}
                          </span>
                        )}
                      </span>
                      {(j.proyectos?.length ? j.proyectos : j.proyecto ? [j.proyecto] : []).map(p => (
                        <span
                          key={p.codigo}
                          className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
                          title={p.nombre}
                        >
                          {p.codigo}
                        </span>
                      ))}
                      {esDeOtroDia && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${
                            yo?.dentro ? 'bg-emerald-600' : 'bg-amber-500'
                          }`}
                          title={
                            yo?.dentro
                              ? 'Tu turno empezó el día anterior y sigue abierto: puedes cerrarlo aquí.'
                              : 'Esta asistencia quedó abierta de un día anterior. Los marcajes que veas aquí son de ese día.'
                          }
                        >
                          {yo?.dentro ? 'TU TURNO SIGUE ABIERTO' : 'DE OTRO DÍA'}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5">
                      {(() => {
                        // Marcar es UNA vez en la sede, cubra los proyectos que cubra:
                        // sin decirlo, quien ve dos códigos cree que tiene que marcar dos veces.
                        const lista = j.proyectos?.length ? j.proyectos : j.proyecto ? [j.proyecto] : []
                        if (lista.length > 1) {
                          return `Proyectos de hoy: ${lista.map(p => p.nombre).join(' y ')} — Marcas una sola vez, cubre los dos — `
                        }
                        return lista.length === 1 ? `Proyecto: ${lista[0].nombre} — ` : ''
                      })()}
                      {j.responsable?.name
                        ? `Responsable: ${j.responsable.name} — `
                        : ''}
                      Pide el QR a tu responsable o encargado para registrar tu ingreso/salida.
                    </p>
                    {/* Quien la abrió solo se menciona si no es quien está en obra:
                        así nadie confunde su propia asistencia con la de otro. */}
                    {j.creador?.id && j.responsable?.id && j.creador.id !== j.responsable.id && (
                      <p className="mt-0.5 text-[11px] text-blue-600">
                        Abierta por {j.creador.name} para {j.responsable.name}.
                      </p>
                    )}
                    {(() => {
                      const ing = j.horaIngresoOverride || j.ubicacion.horaIngreso
                      const sal = j.horaSalidaOverride || j.ubicacion.horaSalida
                      if (!ing && !sal) return null
                      const especial = !!(j.horaIngresoOverride || j.horaSalidaOverride)
                      const nocturno = !!(ing && sal && sal <= ing)
                      return (
                        <p className={`mt-0.5 font-medium ${especial ? 'text-amber-700' : 'text-blue-700'}`}>
                          🕐 {especial ? 'Horario especial: ' : 'Horario: '}
                          {ing || '—'} a {sal || '—'}{nocturno ? ' (día siguiente)' : ''}
                        </p>
                      )
                    })()}
                    {/* Mi estado en ESTA asistencia, antes que nada. Alejandro
                        marcó su salida en la asistencia equivocada porque nada
                        en pantalla decía que no había entrado en esta. */}
                    {cargado && (
                      <div
                        className={`mt-2 flex items-start gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium ${
                          !yo
                            ? 'bg-slate-100 text-slate-700'
                            : yo.soloSalida
                              ? 'bg-red-100 text-red-800'
                              : yo.salida
                                ? 'bg-slate-200 text-slate-800'
                                : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {!yo ? (
                          <>
                            <UserX className="mt-px h-3.5 w-3.5 shrink-0" />
                            <span>No has marcado en esta asistencia.</span>
                          </>
                        ) : yo.soloSalida ? (
                          <>
                            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                            <span>
                              Marcaste salida aquí ({horaLima(yo.salida!.fechaHora)}) pero
                              nunca entraste en esta asistencia. Puede que tu ingreso esté en otra.
                            </span>
                          </>
                        ) : yo.salida ? (
                          <>
                            <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" />
                            <span>
                              Tu día aquí: entraste {horaLima(yo.ingreso!.fechaHora)} y
                              saliste {horaLima(yo.salida.fechaHora)}.
                            </span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" />
                            <span>
                              Estás dentro desde las {horaLima(yo.ingreso!.fechaHora)}. Te
                              falta marcar la salida.
                            </span>
                          </>
                        )}
                      </div>
                    )}
                    {/* Botón de verdad, ancho y alto de dedo: como enlace de texto
                        nadie lo veía en el celular. */}
                    <button
                      type="button"
                      onClick={() => toggleMarcajes(j.id)}
                      className="mt-2 flex w-full items-center justify-between gap-2 rounded-md border border-blue-300 bg-white px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                    >
                      <span className="flex items-center gap-1.5">
                        <Users className="h-4 w-4" />
                        {cargando && !cargado
                          ? 'Cargando…'
                          : cargado
                            ? `${personas} ${personas === 1 ? 'persona' : 'personas'}${dentro > 0 ? ` · ${dentro} dentro` : ''}`
                            : 'Ver quién ha marcado'}
                      </span>
                      <span className="flex items-center gap-1 font-normal text-blue-600">
                        {expandida ? 'Ocultar' : 'Ver lista'}
                        {expandida ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </span>
                    </button>

                    {(puedeMarcarIngreso || puedeMarcarSalida) && (
                      <div className="mt-2 border-t border-blue-200 pt-2">
                        <p className="mb-1.5 text-[11px] text-blue-700">
                          {soloSalida ? (
                            <>
                              Tu turno de esta asistencia sigue abierto desde{' '}
                              {yo?.ingreso ? horaLima(yo.ingreso.fechaHora) : 'ayer'}. Estás dentro
                              de la zona ({Math.round(distanciaASede!)} m): cierra aquí tu salida
                              aunque ya sea otro día.
                            </>
                          ) : (
                            <>
                              Estás dentro de la zona ({Math.round(distanciaASede!)} m). Puedes marcar
                              en esta asistencia sin escanear el QR.
                            </>
                          )}
                        </p>
                        <div className="flex gap-2">
                          {puedeMarcarIngreso && (
                            <Button
                              size="sm"
                              className="h-8 flex-1 bg-emerald-600 text-xs hover:bg-emerald-700"
                              disabled={loading}
                              onClick={() => enviarMarcaje('ingreso', undefined, undefined, j.id)}
                            >
                              <LogIn className="mr-1 h-3.5 w-3.5" />
                              Marcar ingreso aquí
                            </Button>
                          )}
                          {puedeMarcarSalida && (
                            <Button
                              size="sm"
                              variant={soloSalida ? 'default' : 'outline'}
                              className={
                                soloSalida
                                  ? 'h-8 flex-1 bg-blue-600 text-xs hover:bg-blue-700'
                                  : 'h-8 flex-1 border-blue-300 bg-white text-xs text-blue-800 hover:bg-blue-100'
                              }
                              disabled={loading}
                              onClick={() => enviarMarcaje('salida', undefined, undefined, j.id)}
                            >
                              <LogOut className="mr-1 h-3.5 w-3.5" />
                              {soloSalida ? 'Cerrar mi turno (salida)' : 'Salida'}
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {expandida && (
                  <div className="mt-2 border-t border-blue-200 pt-2">
                    <div className="mb-1.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => cargarMarcajes(j.id)}
                        disabled={cargando}
                        className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-900 hover:underline disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${cargando ? 'animate-spin' : ''}`} />
                        Actualizar
                      </button>
                    </div>
                    {cargando && marcajes.length === 0 ? (
                      <p className="flex items-center gap-1 py-2 text-blue-700">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando marcajes…
                      </p>
                    ) : filas.length === 0 ? (
                      <p className="py-2 text-blue-700">Aún nadie ha marcado en esta asistencia.</p>
                    ) : (
                      <>
                        {/* Lo primero que el supervisor necesita: a quién le falta
                            cerrar. Con la lista sola había que contarlos a ojo. */}
                        <p className="mb-1.5 flex flex-wrap items-center gap-x-2 text-[11px]">
                          <span className="font-semibold text-blue-900">
                            {filas.length} {filas.length === 1 ? 'persona' : 'personas'}
                          </span>
                          {dentro > 0 ? (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">
                              {dentro} sin marcar salida
                            </span>
                          ) : (
                            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-700">
                              todos cerraron
                            </span>
                          )}
                        </p>
                        <div className="overflow-hidden rounded-md border border-blue-200 bg-white">
                          <div className="grid grid-cols-[1fr_3.2rem_3.2rem_3.6rem] gap-1 border-b border-blue-200 bg-blue-100/70 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-blue-800">
                            <span>Persona</span>
                            <span className="text-center">Entró</span>
                            <span className="text-center">Salió</span>
                            <span className="text-center">Horas</span>
                          </div>
                          {filas.map(f => {
                            const soyYo = f.userId === miId
                            const d = duracion(f)
                            return (
                              <div
                                key={f.userId}
                                className={`grid grid-cols-[1fr_3.2rem_3.2rem_3.6rem] items-center gap-1 border-b border-blue-100 px-2 py-1.5 last:border-0 ${
                                  soyYo ? 'bg-blue-50' : f.dentro ? 'bg-emerald-50/70' : ''
                                }`}
                              >
                                <span className="min-w-0">
                                  <span className="block truncate font-medium text-blue-900">
                                    {f.nombre}
                                    {soyYo && <span className="font-normal text-blue-600"> (tú)</span>}
                                  </span>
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
                                </span>
                                <span className={`text-center font-mono ${f.ingreso ? 'text-blue-900' : 'text-red-500'}`}>
                                  {f.ingreso ? horaLima(f.ingreso.fechaHora) : '—'}
                                </span>
                                <span className={`text-center font-mono ${f.salida ? 'text-blue-900' : 'text-emerald-700 font-bold'}`}>
                                  {f.salida ? horaLima(f.salida.fechaHora) : '—'}
                                </span>
                                <span className="text-center">
                                  {d ? (
                                    <>
                                      <span className={`block font-mono font-semibold ${d.enCurso ? 'text-emerald-700' : 'text-blue-900'}`}>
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
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {ultimoResultado && (
        <div
          className={`mb-3 rounded-md border px-3 py-2 text-xs ${
            ultimoResultado.ok
              ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
              : 'border-red-400 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {ultimoResultado.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            )}
            <strong className="text-sm">
              {ultimoResultado.titulo ||
                (ultimoResultado.ok ? 'Marcaje guardado' : 'No se pudo marcar')}
            </strong>
            {ultimoResultado.estado && (
              <Badge className="ml-auto h-5" variant="outline">
                {ultimoResultado.estado.replace('_', ' ')}
              </Badge>
            )}
          </div>
          {ultimoResultado.ok && ultimoResultado.lineas?.length ? (
            <ul className="mt-1 ml-6 list-disc space-y-0.5">
              {ultimoResultado.lineas.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          ) : !ultimoResultado.ok ? (
            <p className="ml-6 mt-1 whitespace-pre-line">{ultimoResultado.mensaje}</p>
          ) : null}
        </div>
      )}

      {!scannerOpen && geo.coords && cercanas && (
        <Card className={`mb-4 border-2 ${
          cercanas.sedeEnZona
            ? 'border-emerald-400'
            : cercanas.sedeRemota?.dentro
              ? 'border-purple-400'
              : modoHoy?.esConfianza
                ? 'border-slate-300'
                : 'border-amber-400'
        }`}>
          <CardContent className="space-y-3 py-3">
            {cercanas.sedeEnZona ? (
              <div className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                <div>
                  <p className="font-bold text-emerald-900">
                    Estás en {cercanas.sedeEnZona.nombre}
                  </p>
                  <p className="text-xs text-emerald-800">
                    A {cercanas.sedeEnZona.distanciaMetros}m del centro · radio {cercanas.sedeEnZona.radioMetros}m
                  </p>
                </div>
              </div>
            ) : cercanas.sedeRemota?.dentro ? (
              <div className="flex items-start gap-2 text-sm">
                <Home className="h-5 w-5 shrink-0 text-purple-600" />
                <div>
                  <p className="font-bold text-purple-900">
                    En tu sede remota: {cercanas.sedeRemota.nombre}
                  </p>
                  <p className="text-xs text-purple-800">
                    A {cercanas.sedeRemota.distanciaMetros}m del centro
                  </p>
                </div>
              </div>
            ) : modoHoy?.esConfianza ? (
              <div className="flex items-start gap-2 text-sm">
                <MapPin className="h-5 w-5 shrink-0 text-slate-600" />
                <div>
                  <p className="font-bold text-slate-900">Vista informativa</p>
                  <p className="text-xs text-slate-700">
                    Puedes marcar desde donde estés. El mapa te ubica respecto a las sedes.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2 text-sm">
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <p className="font-bold text-amber-900">No estás en ninguna sede registrada</p>
                  <p className="text-xs text-amber-800">
                    Acércate al círculo verde para marcar presencial, o usa visita externa
                  </p>
                </div>
              </div>
            )}

            <MapaSedesCercanas
              usuarioLat={geo.coords.latitud}
              usuarioLon={geo.coords.longitud}
              precisionGps={geo.coords.precision}
              sedes={cercanas.sedesCercanas}
              sedeRemota={cercanas.sedeRemota}
              alturaPx={260}
            />

            <p className="text-center text-[10px] text-muted-foreground">
              🔵 Tu posición · 🟢 sede en zona · 🟠 sede fuera de tu radio · 🟣 sede remota personal
            </p>
          </CardContent>
        </Card>
      )}

      {!scannerOpen && cargandoCercanas && !cercanas && (
        <Card className="mb-4">
          <CardContent className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Buscando sedes cercanas...
          </CardContent>
        </Card>
      )}

      {!scannerOpen && permisoGps === 'denied' && !geo.coords && !modoHoy?.esConfianza && !modoHoy?.esRemoto && (
        <Card className="mb-4 border-2 border-red-500 bg-red-50">
          <CardContent className="flex items-start gap-3 py-4">
            <AlertTriangle className="h-6 w-6 shrink-0 text-red-600" />
            <div className="flex-1 text-sm">
              <p className="text-base font-bold text-red-900">
                Tu navegador tiene bloqueado el GPS
              </p>
              <p className="mt-1 text-red-800">
                No puedes marcar asistencia presencial sin permiso de ubicación.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => setDialogGpsBloqueado(true)}
              >
                Ver cómo activarlo
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {!scannerOpen && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {modoHoy?.esRemoto ? (
                cercanas?.sedeEnZona ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>Presencial en <strong>{cercanas.sedeEnZona.nombre}</strong></span>
                  </>
                ) : (
                  <>
                    <Home className="h-4 w-4" />
                    Marcaje remoto
                  </>
                )
              ) : (
                <>
                  <MapPin className="h-4 w-4" />
                  {geo.coords
                    ? `GPS listo (±${Math.round(geo.coords.precision)}m)`
                    : 'Se solicitará GPS al marcar'}
                </>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {TIPOS.map(t => {
              const Icon = t.icon
              const gpsBloqueadoYRequerido =
                permisoGps === 'denied' && !geo.coords && !modoHoy?.esConfianza && !modoHoy?.esRemoto
              return (
                <Button
                  key={t.value}
                  className={`h-16 w-full text-base ${t.color}`}
                  disabled={loading || gpsBloqueadoYRequerido}
                  onClick={() => onClickTipo(t.value)}
                >
                  <Icon className="mr-2 h-5 w-5" />
                  {t.label}
                </Button>
              )
            })}
            {modoHoy?.esRemoto && (
              <div
                className={`rounded border border-dashed p-3 text-center text-xs ${
                  jornadasCampo.length > 0
                    ? 'border-blue-400 bg-blue-50/60 text-blue-900'
                    : 'border-muted-foreground/30 text-muted-foreground'
                }`}
              >
                <p className="mb-2">
                  {jornadasCampo.length > 0
                    ? '¿Estás en la asistencia de campo? Escanea el QR que muestra el supervisor.'
                    : '¿Hoy estás en oficina o en campo? Escanea el QR de la sede o del supervisor.'}
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    disabled={loading}
                    onClick={() => abrirScannerDesdeRemoto('ingreso')}
                  >
                    <QrCode className="mr-2 h-4 w-4" />
                    Ingreso con QR
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    disabled={loading}
                    onClick={() => abrirScannerDesdeRemoto('salida')}
                  >
                    <QrCode className="mr-2 h-4 w-4" />
                    Salida con QR
                  </Button>
                </div>
              </div>
            )}
            {!modoHoy?.esConfianza && (
              <div className="rounded border border-dashed border-amber-300 bg-amber-50/50 p-3 text-center text-xs">
                <p className="mb-2 text-amber-900">
                  ¿Estás de visita en planta de cliente, obra externa o viaje?
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={loading || (permisoGps === 'denied' && !geo.coords)}
                  onClick={() => abrirDialogVisitaExterna('ingreso')}
                >
                  <Briefcase className="mr-2 h-4 w-4" />
                  Marcar visita externa
                </Button>
              </div>
            )}
            {geo.error && (
              <p className="pt-2 text-center text-sm text-red-600">{geo.error}</p>
            )}
          </CardContent>
        </Card>
      )}

      {scannerOpen && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              <span className="flex items-center gap-2">
                <QrCode className="h-4 w-4" />
                Escanea el QR de tu ubicación o supervisor
              </span>
              <Button
                size="icon"
                variant="ghost"
                onClick={async () => {
                  await detener()
                  setScannerOpen(false)
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              id={scannerElemId}
              className="aspect-square w-full overflow-hidden rounded-lg bg-black"
            />
            {scanError && (
              <p className="mt-3 flex items-center gap-2 text-sm text-red-600">
                <Camera className="h-4 w-4" /> {scanError}
              </p>
            )}
            {!scanning && !scanError && (
              <p className="mt-3 text-center text-sm text-muted-foreground">
                Iniciando cámara...
              </p>
            )}
            <Button
              variant="outline"
              className="mt-4 w-full"
              onClick={async () => {
                await detener()
                setScannerOpen(false)
                await marcarSinQr()
              }}
              disabled={loading}
            >
              Marcar sin QR (solo GPS)
            </Button>
          </CardContent>
        </Card>
      )}

      {loading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
          <Loader2 className="h-8 w-8 animate-spin text-white" />
        </div>
      )}

      <Dialog open={dialogVisitaExterna} onOpenChange={setDialogVisitaExterna}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Briefcase className="h-5 w-5" />
              Marcar visita externa
            </DialogTitle>
            <DialogDescription>
              Describe brevemente dónde estás (planta de cliente, obra, sede de proveedor, etc.).
              Se registrará tu GPS como evidencia para que tu supervisor pueda auditar la visita.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Tipo de marcaje</Label>
              <div className="mt-1 flex gap-2">
                <Button
                  size="sm"
                  variant={visitaTipo === 'ingreso' ? 'default' : 'outline'}
                  className="flex-1"
                  onClick={() => setVisitaTipo('ingreso')}
                >
                  <LogIn className="mr-1 h-3 w-3" /> Ingreso
                </Button>
                <Button
                  size="sm"
                  variant={visitaTipo === 'salida' ? 'default' : 'outline'}
                  className="flex-1"
                  onClick={() => setVisitaTipo('salida')}
                >
                  <LogOut className="mr-1 h-3 w-3" /> Salida
                </Button>
              </div>
            </div>
            <div>
              <Label className="text-xs">Lugar de la visita</Label>
              <Input
                autoFocus
                placeholder="Ej. Planta Antamina - Cajamarca"
                value={visitaLugar}
                onChange={e => setVisitaLugar(e.target.value)}
                maxLength={120}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                {visitaLugar.trim().length} / mín. 5 caracteres
              </p>
            </div>
            {geo.coords && (
              <div className="rounded bg-muted/40 p-2 text-xs text-muted-foreground">
                <MapPin className="mr-1 inline h-3 w-3" />
                GPS capturado (±{Math.round(geo.coords.precision)}m)
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogVisitaExterna(false)}>
              Cancelar
            </Button>
            <Button
              onClick={confirmarVisitaExterna}
              disabled={loading || visitaLugar.trim().length < 5}
            >
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Registrar visita
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!dialogYaDentro} onOpenChange={v => !v && setDialogYaDentro(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Ya estás dentro desde las {dialogYaDentro?.desde}
            </DialogTitle>
            <DialogDescription>
              Tienes un ingreso abierto y todavía no marcaste tu salida. Si te estás
              retirando, marca tu salida aquí. Un segundo ingreso dejaría tus horas
              del día mal contadas.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => setDialogYaDentro(null)} disabled={loading}>
              Cancelar
            </Button>
            <Button
              variant="ghost"
              disabled={loading}
              onClick={() => {
                const d = dialogYaDentro
                setDialogYaDentro(null)
                if (d) void enviarMarcaje('ingreso', undefined, undefined, d.jornadaAsistenciaId, true)
              }}
            >
              Marcar otro ingreso igual
            </Button>
            <Button
              className="bg-blue-600 hover:bg-blue-700"
              disabled={loading}
              onClick={() => {
                const d = dialogYaDentro
                setDialogYaDentro(null)
                if (d) void enviarMarcaje('salida', undefined, undefined, d.jornadaAsistenciaId)
              }}
            >
              <LogOut className="mr-2 h-4 w-4" />
              Marcar salida
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogGpsBloqueado} onOpenChange={setDialogGpsBloqueado}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-red-600" />
              Activa el GPS para poder marcar
            </DialogTitle>
            <DialogDescription>
              Sin permiso de ubicación no se puede validar tu asistencia presencial.
              Sigue los pasos según tu navegador:
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="rounded-md border bg-muted/40 p-3">
              <p className="font-semibold">📱 Chrome / Edge (Android y PC)</p>
              <ol className="ml-4 mt-1 list-decimal space-y-0.5 text-muted-foreground">
                <li>Toca el candado 🔒 a la izquierda de la URL</li>
                <li>Entra a "Permisos del sitio" o "Configuración del sitio"</li>
                <li>Cambia "Ubicación" a <strong>Permitir</strong></li>
                <li>Recarga la página</li>
              </ol>
            </div>
            <div className="rounded-md border bg-muted/40 p-3">
              <p className="font-semibold">🍎 Safari (iPhone)</p>
              <ol className="ml-4 mt-1 list-decimal space-y-0.5 text-muted-foreground">
                <li>Ajustes → Safari → Ubicación → <strong>Permitir</strong></li>
                <li>Ajustes → Privacidad → Localización → activado</li>
                <li>Vuelve a Safari y recarga</li>
              </ol>
              <p className="mt-2 text-xs text-muted-foreground">
                💡 Si agregaste esta página a tu pantalla de inicio (ícono propio, no Safari),
                busca los permisos en <strong>Ajustes → [nombre de esta app]</strong> en vez de
                Ajustes → Safari — iPhone los maneja por separado.
              </p>
            </div>
            <div className="rounded-md border bg-muted/40 p-3">
              <p className="font-semibold">🦊 Firefox</p>
              <ol className="ml-4 mt-1 list-decimal space-y-0.5 text-muted-foreground">
                <li>Toca el candado 🔒 → "Conexión segura" → "Más información"</li>
                <li>Permisos → "Acceder a tu ubicación" → quita el bloqueo</li>
                <li>Recarga la página</li>
              </ol>
            </div>
            <p className="rounded bg-amber-50 p-2 text-xs text-amber-900">
              💡 Si trabajas remoto autorizado o eres personal de confianza, no necesitas GPS para marcar.
              Si crees que tu modalidad no es la correcta, contacta a Recursos Humanos.
            </p>
          </div>
          <DialogFooter>
            <Button onClick={() => setDialogGpsBloqueado(false)}>Entendido</Button>
            <Button
              variant="outline"
              onClick={() => {
                setDialogGpsBloqueado(false)
                window.location.reload()
              }}
            >
              Recargar página
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
