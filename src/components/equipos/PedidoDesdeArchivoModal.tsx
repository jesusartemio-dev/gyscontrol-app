'use client'

/**
 * Arma los ítems de un pedido a partir de una foto de la lista escrita a mano,
 * una captura de WhatsApp, un PDF o un Excel.
 *
 * Tres pasos, y el del medio es el que importa: la IA propone, la persona
 * confirma. Nada se guarda hasta que alguien mira la tabla. Lo que la IA hace
 * es escribir por ti; lo que no hace es decidir qué se compra.
 *
 *   modo 'agregar' → suma ítems a un pedido que ya existe.
 *   modo 'crear'   → crea el pedido urgente y le mete los ítems, de un tiro.
 */

import { useState, useRef, useMemo, useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Camera, FileSpreadsheet, Loader2, Check, AlertTriangle,
  Trash2, PackagePlus, Search, X, Sparkles, ArrowLeft, Split,
} from 'lucide-react'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { cn, normalizeStr } from '@/lib/utils'

// ── Tipos que devuelve la ruta de lectura ────────────────────

interface Candidato {
  equipoId: string
  codigo: string
  descripcion: string
  marca: string
  unidadNombre: string
  precioInterno: number
  score: number
}

type NivelMatch = 'exacto' | 'probable' | 'dudoso' | 'sin_match'

interface LineaLeida {
  descripcion: string
  cantidad: number
  unidad: string | null
  marca: string | null
  codigo: string | null
  confianzaLectura: 'alta' | 'media' | 'baja'
  nivel: NivelMatch
  sugeridoId: string | null
  candidatos: Candidato[]
  /** Si el renglón escrito pedía varios productos y se abrió en varias filas. */
  parte?: { numero: number; total: number }
}

interface RespuestaLectura {
  fuente: 'imagen' | 'pdf' | 'excel'
  modelo: string
  archivo: string
  lineas: LineaLeida[]
  unidades: { id: string; nombre: string }[]
  resumen: { total: number; enCatalogo: number; porRevisar: number; lecturaDudosa: number }
}

/** Línea con lo que la persona decidió encima de lo que la IA leyó. */
interface Fila extends LineaLeida {
  key: string
  elegidoId: string | null
  /** Catálogo elegido a mano por búsqueda, fuera de los candidatos propuestos. */
  extra: Candidato | null
  /**
   * La persona miró las opciones y eligió "Ninguno". Se distingue de "todavía
   * no eligió" a propósito: mientras no decida, el desplegable tiene que
   * invitar a elegir en vez de aparentar que ya está resuelto.
   */
  descartoCatalogo: boolean
  cantidadEdit: number
  descripcionEdit: string
  unidadEdit: string
  crearEnCatalogo: boolean
  categoriaId: string
  excluida: boolean
}

interface Props {
  open: boolean
  onClose: () => void
  onCreated: () => void
  /** 'agregar' exige pedidoId; 'crear' exige proyectoId. */
  modo: 'agregar' | 'crear'
  pedidoId?: string
  proyectoId?: string
  proyectoNombre?: string
  /** Base para redirigir al pedido nuevo en modo 'crear'. */
  redirectBase?: string
}

type Paso = 'subir' | 'revisar'

const UNIDAD_FALLBACK = 'und'

export function PedidoDesdeArchivoModal({
  open, onClose, onCreated, modo, pedidoId, proyectoId, proyectoNombre, redirectBase,
}: Props) {
  const { data: session } = useSession()
  const router = useRouter()
  const inputArchivo = useRef<HTMLInputElement>(null)
  const inputCamara = useRef<HTMLInputElement>(null)

  const [paso, setPaso] = useState<Paso>('subir')
  const [leyendo, setLeyendo] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [lectura, setLectura] = useState<RespuestaLectura | null>(null)
  const [filas, setFilas] = useState<Fila[]>([])
  const [categorias, setCategorias] = useState<{ id: string; nombre: string }[]>([])

  // Solo modo 'crear'
  const [fechaNecesaria, setFechaNecesaria] = useState('')
  const [motivoUrgencia, setMotivoUrgencia] = useState('')

  useEffect(() => {
    if (!open) return
    setPaso('subir')
    setLectura(null)
    setFilas([])
    setLeyendo(false)
    setGuardando(false)
    const hoy = new Date()
    setFechaNecesaria(
      `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`,
    )
    setMotivoUrgencia('')
    fetch('/api/categoria-equipo', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : []))
      .then(setCategorias)
      .catch(() => setCategorias([]))
  }, [open])

  // ── Paso 1: leer el archivo ───────────────────────────────

  const leerArchivo = async (file: File) => {
    setLeyendo(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/pedido-equipo/desde-archivo', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'No se pudo leer el archivo')

      const resp = data as RespuestaLectura
      setLectura(resp)
      setFilas(
        resp.lineas.map((l, i) => ({
          ...l,
          key: `l${i}`,
          elegidoId: l.sugeridoId,
          extra: null,
          descartoCatalogo: false,
          cantidadEdit: l.cantidad,
          descripcionEdit: l.descripcion,
          unidadEdit: normalizarUnidad(l.unidad, resp.unidades) ?? UNIDAD_FALLBACK,
          crearEnCatalogo: false,
          categoriaId: '',
          excluida: false,
        })),
      )
      setPaso('revisar')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo leer el archivo')
    } finally {
      setLeyendo(false)
      if (inputArchivo.current) inputArchivo.current.value = ''
      if (inputCamara.current) inputCamara.current.value = ''
    }
  }

  // ── Paso 2: guardar ───────────────────────────────────────

  const incluidas = useMemo(() => filas.filter(f => !f.excluida), [filas])

  const problemas = useMemo(() => {
    const p: string[] = []
    for (const f of incluidas) {
      const n = filas.indexOf(f) + 1
      if (!f.descripcionEdit.trim()) p.push(`Línea ${n}: falta la descripción`)
      if (!(f.cantidadEdit > 0)) p.push(`Línea ${n}: cantidad inválida`)
      if (!elegido(f) && !f.unidadEdit.trim()) p.push(`Línea ${n}: falta la unidad`)
      if (f.crearEnCatalogo && !f.categoriaId) p.push(`Línea ${n}: elige una categoría para el catálogo`)
    }
    return p
  }, [incluidas, filas])

  const guardar = async () => {
    if (incluidas.length === 0) {
      toast.error('No queda ningún ítem por agregar')
      return
    }
    if (problemas.length > 0) {
      toast.error(problemas[0])
      return
    }
    if (modo === 'crear' && !motivoUrgencia.trim()) {
      toast.error('Escribe el motivo de la urgencia')
      return
    }

    const lineas = incluidas.map(f => {
      const cat = elegido(f)
      return {
        descripcion: f.descripcionEdit.trim(),
        cantidad: f.cantidadEdit,
        unidad: f.unidadEdit.trim() || UNIDAD_FALLBACK,
        marca: f.marca,
        catalogoEquipoId: cat?.equipoId ?? null,
        codigo: cat ? null : f.codigo,
        crearEnCatalogo:
          !cat && f.crearEnCatalogo && f.categoriaId
            ? { categoriaId: f.categoriaId, unidadId: idUnidad(f.unidadEdit) }
            : null,
      }
    })

    setGuardando(true)
    try {
      let destino = pedidoId

      if (modo === 'crear') {
        // Dos pasos y no uno: el alta del pedido urgente ya existe y genera
        // código, trazabilidad y estado. Repetirla acá sería una segunda
        // versión de la misma regla.
        const resPedido = await fetch('/api/pedido-equipo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            proyectoId,
            responsableId: (session?.user as { id?: string } | undefined)?.id,
            listaId: null,
            esUrgente: true,
            prioridad: 'critica',
            fechaNecesaria,
            observacion: motivoUrgencia,
          }),
        })
        const dataPedido = await resPedido.json()
        if (!resPedido.ok) throw new Error(dataPedido.error || 'No se pudo crear el pedido')
        destino = dataPedido.pedido?.id || dataPedido.id
      }

      const res = await fetch('/api/pedido-equipo/desde-archivo/confirmar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pedidoId: destino, lineas }),
      })
      const data = await res.json()
      if (!res.ok) {
        // En modo 'crear' el pedido ya quedó creado; decirlo evita que la
        // persona lo cree otra vez y termine con dos pedidos urgentes.
        throw new Error(
          modo === 'crear'
            ? `${data.error || 'Error al agregar los ítems'}. El pedido sí se creó: ábrelo y vuelve a subir la foto.`
            : data.error || 'Error al agregar los ítems',
        )
      }

      const altas = data.altasCatalogo > 0 ? ` · ${data.altasCatalogo} al catálogo` : ''
      toast.success(`${data.itemsCreados} ítem(s) agregados${altas}`)
      onCreated()
      onClose()
      if (modo === 'crear' && destino) {
        router.push(`${redirectBase || '/logistica/pedidos'}/${destino}`)
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al guardar')
    } finally {
      setGuardando(false)
    }
  }

  // ── Helpers de fila ───────────────────────────────────────

  function elegido(f: Fila): Candidato | null {
    if (!f.elegidoId) return null
    if (f.extra?.equipoId === f.elegidoId) return f.extra
    return f.candidatos.find(c => c.equipoId === f.elegidoId) ?? null
  }

  function idUnidad(nombre: string): string {
    const u = lectura?.unidades.find(x => normalizeStr(x.nombre) === normalizeStr(nombre))
    return u?.id ?? lectura?.unidades[0]?.id ?? ''
  }

  const editar = (key: string, cambio: Partial<Fila>) =>
    setFilas(prev => prev.map(f => (f.key === key ? { ...f, ...cambio } : f)))

  const stats = useMemo(() => ({
    total: incluidas.length,
    deCatalogo: incluidas.filter(f => elegido(f) !== null).length,
    temporales: incluidas.filter(f => elegido(f) === null).length,
    alCatalogo: incluidas.filter(f => elegido(f) === null && f.crearEnCatalogo).length,
    // Filas donde hay opciones del catálogo esperando una decisión. No bloquean
    // el guardado —dejarlas como ítem temporal es una respuesta válida— pero sí
    // se anuncian, porque son lo único que de verdad pide atención.
    porElegir: incluidas.filter(
      f => elegido(f) === null && !f.descartoCatalogo && f.candidatos.length > 0,
    ).length,
    partidas: incluidas.filter(f => f.parte).length,
  }), [incluidas, lectura])

  // ── Render ────────────────────────────────────────────────

  const titulo = modo === 'crear' ? 'Pedido urgente con IA' : 'Agregar ítems con IA'

  return (
    <Dialog open={open} onOpenChange={o => !o && !leyendo && !guardando && onClose()}>
      <DialogContent className="max-w-5xl w-full max-h-[92dvh] overflow-hidden flex flex-col p-0 gap-0">
        {/* pr-9: el aspa de cerrar es absoluta y en móvil se le montaba al título. */}
        <DialogHeader className="px-4 sm:px-5 pt-4 sm:pt-5 pb-3 border-b pr-9 space-y-1 text-left">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className={cn('h-4 w-4 shrink-0', modo === 'crear' ? 'text-red-600' : 'text-violet-600')} />
            <DialogTitle className="text-sm font-semibold truncate">{titulo}</DialogTitle>
          </div>
          {proyectoNombre && (
            <p className="text-[10px] text-gray-500 font-medium truncate" title={proyectoNombre}>
              {proyectoNombre}
            </p>
          )}
          <DialogDescription className="text-xs text-gray-500">
            {paso === 'subir'
              ? 'Adjunta una imagen, un PDF o un Excel con la lista. La IA la transcribe y la busca en el catálogo; después la revisas línea por línea.'
              : 'Revisa lo que leyó la IA. Nada se guarda hasta que le des a Agregar.'}
          </DialogDescription>
        </DialogHeader>

        {paso === 'subir' && (
          <div className="px-5 py-6 space-y-5 overflow-y-auto">
            {modo === 'crear' && (
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium mb-1 block">Fecha necesaria *</label>
                  <Input
                    type="date"
                    value={fechaNecesaria}
                    onChange={e => setFechaNecesaria(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-medium mb-1 block">Motivo de urgencia *</label>
                  <Textarea
                    value={motivoUrgencia}
                    onChange={e => setMotivoUrgencia(e.target.value)}
                    placeholder="Por qué no puede esperar la lista técnica..."
                    className="text-xs min-h-[60px]"
                  />
                </div>
              </div>
            )}

            {/* Adjuntar va primero: la foto casi siempre ya está tomada y
                guardada (WhatsApp, galería), y abrir la cámara es el caso raro. */}
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={leyendo}
                onClick={() => inputArchivo.current?.click()}
                className="border-2 border-dashed rounded-lg p-5 sm:p-6 flex flex-col items-center gap-2 hover:border-blue-400 hover:bg-blue-50/50 transition disabled:opacity-50"
              >
                <FileSpreadsheet className="h-7 w-7 text-blue-600" />
                <span className="text-sm font-medium">Adjuntar archivo o imagen</span>
                <span className="text-[11px] text-gray-500 text-center">
                  De la galería o de WhatsApp · foto, captura, PDF o Excel · hasta 20 MB
                </span>
              </button>
              <button
                type="button"
                disabled={leyendo}
                onClick={() => inputCamara.current?.click()}
                className="border-2 border-dashed rounded-lg p-5 sm:p-6 flex flex-col items-center gap-2 hover:border-amber-400 hover:bg-amber-50/50 transition disabled:opacity-50"
              >
                <Camera className="h-7 w-7 text-amber-600" />
                <span className="text-sm font-medium">Tomar foto ahora</span>
                <span className="text-[11px] text-gray-500 text-center">
                  Abre la cámara: la hoja del cuaderno, la pizarra o la pantalla
                </span>
              </button>
            </div>

            <input
              ref={inputCamara}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) leerArchivo(f) }}
            />
            <input
              ref={inputArchivo}
              type="file"
              accept="image/*,application/pdf,.xlsx,.xls,.csv"
              className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) leerArchivo(f) }}
            />

            {leyendo && (
              <div className="flex items-center justify-center gap-2 text-xs text-gray-600 py-3">
                <Loader2 className="h-4 w-4 animate-spin" />
                Leyendo la lista y buscándola en el catálogo...
              </div>
            )}

            <p className="text-[11px] text-gray-500 leading-relaxed">
              La IA transcribe lo que está escrito, no adivina lo que falta; el emparejado
              con el catálogo lo hace el sistema, no la IA. Las líneas que no encuentre
              entran con un código temporal y las revisa logística.
            </p>
          </div>
        )}

        {paso === 'revisar' && lectura && (
          <>
            <div className="px-4 sm:px-5 py-2 border-b bg-gray-50 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <Badge variant="outline" className="h-5">{stats.total} ítems</Badge>
                <Badge variant="outline" className="h-5 border-emerald-200 bg-emerald-50 text-emerald-700">
                  {stats.deCatalogo} del catálogo
                </Badge>
                {stats.porElegir > 0 && (
                  <Badge variant="outline" className="h-5 border-amber-300 bg-amber-100 text-amber-800 font-semibold">
                    {stats.porElegir} por elegir
                  </Badge>
                )}
                {stats.temporales > 0 && (
                  <Badge variant="outline" className="h-5 border-amber-200 bg-amber-50 text-amber-700">
                    {stats.temporales} temporales
                  </Badge>
                )}
                {lectura.resumen.lecturaDudosa > 0 && (
                  <Badge variant="outline" className="h-5 border-red-200 bg-red-50 text-red-700">
                    {lectura.resumen.lecturaDudosa} de lectura dudosa
                  </Badge>
                )}
                <span className="text-gray-400 ml-auto truncate max-w-[45%]" title={lectura.archivo}>
                  {lectura.archivo}
                </span>
              </div>
              {stats.partidas > 0 && (
                <p className="text-[10px] text-blue-700 flex items-start gap-1 leading-snug">
                  <Split className="h-3 w-3 shrink-0 mt-px" />
                  Hay renglones que pedían más de un producto y se abrieron en varias filas
                  (marcadas abajo). La cantidad se copió igual en cada parte: revísala.
                </p>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3 space-y-2">
              {filas.map((f, i) => (
                <FilaRevision
                  key={f.key}
                  fila={f}
                  numero={i + 1}
                  unidades={lectura.unidades}
                  categorias={categorias}
                  elegido={elegido(f)}
                  onEditar={cambio => editar(f.key, cambio)}
                />
              ))}
            </div>

            {/* En móvil el botón de guardar va ancho y arriba: es el que se
                busca con el pulgar, y el de volver no debe competir con él. */}
            <div className="px-4 sm:px-5 py-3 border-t space-y-2">
              {problemas.length > 0 && (
                <p className="text-[11px] text-red-600">{problemas[0]}</p>
              )}
              <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 sm:h-8 text-xs"
                  disabled={guardando}
                  onClick={() => setPaso('subir')}
                >
                  <ArrowLeft className="h-3 w-3 mr-1" /> Otro archivo
                </Button>
                <Button
                  size="sm"
                  className="h-10 sm:h-8 text-xs w-full sm:w-auto sm:ml-auto"
                  disabled={guardando || incluidas.length === 0 || problemas.length > 0}
                  onClick={guardar}
                >
                  {guardando ? (
                    <><Loader2 className="h-3 w-3 animate-spin mr-1" /> Guardando...</>
                  ) : (
                    <><Check className="h-3 w-3 mr-1" /> Agregar {stats.total} ítem(s)</>
                  )}
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ── Una fila de la revisión ──────────────────────────────────

function FilaRevision({
  fila, numero, unidades, categorias, elegido, onEditar,
}: {
  fila: Fila
  numero: number
  unidades: { id: string; nombre: string }[]
  categorias: { id: string; nombre: string }[]
  elegido: Candidato | null
  onEditar: (cambio: Partial<Fila>) => void
}) {
  const [buscando, setBuscando] = useState(false)

  // Hay opciones del catálogo esperando una decisión. Es el estado que más se
  // le pasaba a la gente: el desplegable decía "Ninguno" y parecía que no
  // había nada que elegir, cuando lo que había era una pregunta sin responder.
  const porElegir = !elegido && !fila.descartoCatalogo && fila.candidatos.length > 0

  return (
    <div
      className={cn(
        'border rounded-lg p-3 space-y-2 transition',
        fila.excluida && 'opacity-45 bg-gray-50',
        !fila.excluida && fila.confianzaLectura === 'baja' && 'border-red-200 bg-red-50/40',
        !fila.excluida && fila.confianzaLectura !== 'baja' && porElegir && 'border-amber-400 bg-amber-50/70',
        !fila.excluida && fila.confianzaLectura !== 'baja' && !elegido && !porElegir && 'border-amber-200 bg-amber-50/40',
      )}
    >
      <div className="flex items-start gap-2">
        <span className="text-[10px] text-gray-400 font-mono pt-2 w-5 shrink-0">{numero}</span>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {fila.parte && (
              <Badge variant="outline" className="h-4 text-[9px] px-1 border-blue-300 bg-blue-50 text-blue-700">
                <Split className="h-2.5 w-2.5 mr-0.5" />
                renglón partido · parte {fila.parte.numero} de {fila.parte.total}
              </Badge>
            )}
            {fila.confianzaLectura === 'baja' && (
              <Badge variant="outline" className="h-4 text-[9px] px-1 border-red-300 text-red-700">
                <AlertTriangle className="h-2.5 w-2.5 mr-0.5" /> lectura dudosa
              </Badge>
            )}
            {elegido ? (
              <Badge variant="outline" className="h-4 text-[9px] px-1 border-emerald-300 text-emerald-700">
                {fila.nivel === 'exacto' ? 'catálogo' : 'catálogo (probable)'} · {elegido.codigo}
              </Badge>
            ) : porElegir ? (
              <Badge className="h-4 text-[9px] px-1 bg-amber-500 hover:bg-amber-500 text-white border-transparent">
                elige una de {fila.candidatos.length} opciones del catálogo
              </Badge>
            ) : (
              <Badge variant="outline" className="h-4 text-[9px] px-1 border-amber-300 text-amber-700">
                {fila.codigo ? `código ${fila.codigo}` : 'sin código · temporal'}
              </Badge>
            )}
          </div>

          <Input
            value={fila.descripcionEdit}
            onChange={e => onEditar({ descripcionEdit: e.target.value })}
            disabled={fila.excluida || !!elegido}
            className="h-9 sm:h-8 text-xs"
            placeholder="Descripción del material"
          />

          {(elegido || fila.parte) && (
            <p className="text-[10px] text-gray-500 leading-snug">
              {fila.parte ? 'Del renglón: ' : 'Se pidió: '}
              <span className="italic">{fila.descripcion}</span>
              {fila.parte && (
                <span className="text-blue-700">
                  {' '}· la cantidad se copió del renglón entero, confírmala
                </span>
              )}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-gray-500">Cant.</span>
              <Input
                type="number"
                min={0}
                step="any"
                value={fila.cantidadEdit}
                onChange={e => onEditar({ cantidadEdit: parseFloat(e.target.value) || 0 })}
                disabled={fila.excluida}
                className="h-9 sm:h-8 w-20 text-xs"
              />
            </div>

            <Select
              value={elegido ? elegido.unidadNombre : fila.unidadEdit}
              onValueChange={v => onEditar({ unidadEdit: v })}
              disabled={fila.excluida || !!elegido}
            >
              <SelectTrigger className="h-9 sm:h-8 w-24 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {unidades.map(u => (
                  <SelectItem key={u.id} value={u.nombre} className="text-xs">{u.nombre}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Candidatos del catálogo. 'Ninguno' deja la línea como ítem temporal.
                Mientras nadie elija, el control va vacío y en ámbar: mostrar
                "Ninguno" de entrada hacía pasar por decidido lo que no lo estaba. */}
            {(fila.candidatos.length > 0 || fila.extra) && (
              <Select
                value={fila.elegidoId ?? (fila.descartoCatalogo ? '__ninguno__' : '')}
                onValueChange={v =>
                  onEditar({
                    elegidoId: v === '__ninguno__' ? null : v,
                    descartoCatalogo: v === '__ninguno__',
                  })
                }
                disabled={fila.excluida}
              >
                <SelectTrigger
                  className={cn(
                    'h-9 sm:h-8 text-xs flex-1 min-w-[200px]',
                    porElegir && 'border-amber-400 bg-white ring-1 ring-amber-300',
                  )}
                >
                  <SelectValue
                    placeholder={`Elegir una de ${fila.candidatos.length} opciones del catálogo`}
                  />
                </SelectTrigger>
                <SelectContent className="max-w-[520px]">
                  <SelectItem value="__ninguno__" className="text-xs">
                    Ninguno — dejar como ítem temporal
                  </SelectItem>
                  {[...(fila.extra ? [fila.extra] : []), ...fila.candidatos].map(c => (
                    <SelectItem key={c.equipoId} value={c.equipoId} className="text-xs">
                      <span className="font-mono text-[10px] text-gray-500">{c.codigo}</span>
                      {' — '}
                      {primeraLinea(c.descripcion)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Button
              variant="ghost"
              size="sm"
              className="h-9 sm:h-8 px-2 text-[11px]"
              disabled={fila.excluida}
              onClick={() => setBuscando(b => !b)}
            >
              <Search className="h-3 w-3 mr-1" /> Buscar
            </Button>

            <Button
              variant="ghost"
              size="sm"
              className="h-9 sm:h-8 px-2 text-[11px] text-gray-500 hover:text-red-600"
              onClick={() => onEditar({ excluida: !fila.excluida })}
              title={fila.excluida ? 'Volver a incluir' : 'Quitar esta línea'}
            >
              {fila.excluida ? <X className="h-3 w-3" /> : <Trash2 className="h-3 w-3" />}
            </Button>
          </div>

          {buscando && !fila.excluida && (
            <BuscadorCatalogo
              inicial={fila.descripcionEdit}
              onElegir={c => {
                onEditar({ extra: c, elegidoId: c.equipoId, crearEnCatalogo: false, descartoCatalogo: false })
                setBuscando(false)
              }}
            />
          )}

          {!elegido && !fila.excluida && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <label className="flex items-center gap-1.5 text-[11px] text-gray-600 cursor-pointer">
                <Checkbox
                  checked={fila.crearEnCatalogo}
                  onCheckedChange={v => onEditar({ crearEnCatalogo: v === true })}
                />
                <PackagePlus className="h-3 w-3" /> Crear en el catálogo
              </label>
              {fila.crearEnCatalogo && (
                <>
                  <Select value={fila.categoriaId} onValueChange={v => onEditar({ categoriaId: v })}>
                    <SelectTrigger className="h-7 text-[11px] w-44">
                      <SelectValue placeholder="Categoría *" />
                    </SelectTrigger>
                    <SelectContent>
                      {categorias.map(c => (
                        <SelectItem key={c.id} value={c.id} className="text-xs">{c.nombre}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={fila.codigo ?? ''}
                    onChange={e => onEditar({ codigo: e.target.value })}
                    placeholder="Código GYS (opcional)"
                    className="h-7 text-[11px] w-44 font-mono"
                  />
                  <span className="text-[10px] text-gray-400">
                    Sin código se guarda como TEMP del día
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Búsqueda manual en el catálogo ───────────────────────────

function BuscadorCatalogo({ inicial, onElegir }: { inicial: string; onElegir: (c: Candidato) => void }) {
  const [q, setQ] = useState(inicial.split(/\s+/).slice(0, 3).join(' '))
  const [resultados, setResultados] = useState<Candidato[]>([])
  const [cargando, setCargando] = useState(false)

  useEffect(() => {
    if (q.trim().length < 2) { setResultados([]); return }
    let vivo = true
    const t = setTimeout(async () => {
      setCargando(true)
      try {
        const res = await fetch(`/api/catalogo-equipo/search?q=${encodeURIComponent(q)}&limit=12`, {
          cache: 'no-store',
        })
        if (!res.ok) return
        const data = await res.json()
        if (!vivo) return
        setResultados(
          (data as Array<Record<string, unknown>>).map(r => ({
            equipoId: String(r.id),
            codigo: String(r.codigo ?? ''),
            descripcion: String(r.descripcion ?? ''),
            marca: String(r.marca ?? ''),
            unidadNombre: String((r.unidad as { nombre?: string } | null)?.nombre ?? UNIDAD_FALLBACK),
            precioInterno: Number(r.precioInterno ?? 0),
            score: 1,
          })),
        )
      } finally {
        if (vivo) setCargando(false)
      }
    }, 300)
    return () => { vivo = false; clearTimeout(t) }
  }, [q])

  return (
    <div className="border rounded-md bg-white p-2 space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Search className="h-3 w-3 text-gray-400" />
        <Input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Buscar en el catálogo por código o descripción"
          className="h-7 text-[11px]"
          autoFocus
        />
        {cargando && <Loader2 className="h-3 w-3 animate-spin text-gray-400" />}
      </div>
      {resultados.length > 0 ? (
        <div className="max-h-44 overflow-y-auto divide-y">
          {resultados.map(r => (
            <button
              key={r.equipoId}
              type="button"
              onClick={() => onElegir(r)}
              className="w-full text-left py-1.5 px-1 hover:bg-blue-50 rounded"
            >
              <div className="font-mono text-[10px] text-gray-500">{r.codigo}</div>
              <div className="text-[11px] leading-snug">{primeraLinea(r.descripcion)}</div>
            </button>
          ))}
        </div>
      ) : (
        q.trim().length >= 2 && !cargando && (
          <p className="text-[10px] text-gray-400 px-1">Sin resultados en el catálogo.</p>
        )
      )}
    </div>
  )
}

// ── Utilidades de presentación ───────────────────────────────

/**
 * Las descripciones del catálogo traen varias líneas de especificaciones. En un
 * desplegable solo cabe la primera, que es la que identifica el equipo.
 */
function primeraLinea(texto: string): string {
  const linea = texto.split('\n')[0].trim()
  return linea.length > 110 ? `${linea.slice(0, 110)}…` : linea
}

/** Casa la unidad leída ("mts", "UND") con una de las del sistema. */
function normalizarUnidad(
  leida: string | null,
  unidades: { id: string; nombre: string }[],
): string | null {
  if (!leida) return null
  const n = normalizeStr(leida).replace(/\./g, '').trim()
  const exacta = unidades.find(u => normalizeStr(u.nombre) === n)
  if (exacta) return exacta.nombre
  const alias: Record<string, string[]> = {
    und: ['u', 'un', 'uni', 'unid', 'unidad', 'unidades', 'pza', 'pzas', 'pieza', 'piezas', 'ea'],
    m: ['mt', 'mts', 'metro', 'metros', 'ml'],
    kg: ['kilo', 'kilos', 'kgs'],
    gl: ['gal', 'galon', 'galones'],
  }
  for (const [destino, variantes] of Object.entries(alias)) {
    if (variantes.includes(n)) {
      const u = unidades.find(x => normalizeStr(x.nombre) === destino)
      if (u) return u.nombre
    }
  }
  return null
}
