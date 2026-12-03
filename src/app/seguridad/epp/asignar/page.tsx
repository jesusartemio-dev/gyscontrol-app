'use client'

/**
 * Le pone dueño al EPP que se compró y nunca se registró como entregado.
 *
 * Es la pantalla que convierte las 523 unidades compradas en 2026 en entregas
 * registradas, que es lo que el reporte de Nexa necesita leer. No es un reporte
 * aparte: al confirmar se graba la entrega de verdad, así que el trabajo del
 * SSOMA queda en el sistema y el mes siguiente no hay nada que reconstruir.
 *
 * Todo viene precargado de lo que el propio pedido ya dice — la persona en dos
 * de cada tres casos, la talla en uno de cada cuatro, el EPP del catálogo en la
 * mitad — y todo se puede corregir. Lo que no se puede es inventar: donde el
 * texto no alcanza, la fila queda vacía esperando los apuntes del SSOMA.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Combobox } from '@/components/ui/combobox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { RangosRapidosFecha } from '@/components/seguridad/RangosRapidosFecha'
import { diaIso } from '@/lib/epp/rangosFecha'
import {
  AlertTriangle, ArrowLeft, FileSpreadsheet, Loader2, Package, Plus, Save, Trash2, Users,
} from 'lucide-react'
import { toast } from 'sonner'

interface PersonaSugerida {
  empleadoId: string
  nombre: string
  nombreOficial: string
  confianza: 'exacto' | 'probable' | 'ambiguo'
  coincidencia: string
  dni: string | null
  tieneNombreLegal: boolean
  esTercero: boolean
  activo: boolean
  cargo: string | null
  otros: Array<{ empleadoId: string; nombre: string }>
}

interface Candidato {
  pedidoItemId: string
  codigo: string
  descripcion: string
  unidad: string
  pedido: { codigo: string; titulo: string | null; observacion: string | null; fecha: string }
  imputacion: { tipo: 'proyecto' | 'centro'; id: string; label: string; areaNexa: string | null } | null
  cantidad: number
  yaAsignada: number
  pendiente: number
  costoUnitario: number | null
  costoMoneda: string
  catalogo: { id: string; codigo: string; subcategoria: string; requiereTalla: boolean } | null
  sugerenciaCatalogo: { catalogoEppId: string; codigo: string; puntaje: number } | null
  talla: string | null
  marcadoTercero: boolean
  personasSugeridas: PersonaSugerida[]
}

interface Planilla {
  empleadoId: string
  nombre: string
  nombreOficial: string
  dni: string | null
  cargo: string | null
  esTercero: boolean
  activo: boolean
}

interface Respuesta {
  candidatos: Candidato[]
  resumen: { items: number; unidadesPendientes: number; conPersonaSugerida: number; sinDestinoEnCatalogo: number }
  catalogo: Array<{ id: string; codigo: string; descripcion: string; subcategoria: string }>
  planilla: Planilla[]
}

/** Una línea de reparto: a quién y cuántas unidades. */
interface Reparto {
  empleadoId: string
  cantidad: number
  talla: string
}

/** Una línea ya lista para grabarse como entrega. */
interface Asignacion {
  pedidoItemId: string
  catalogoEppId: string
  empleadoId: string
  cantidad: number
  talla: string | null
}

export default function AsignarEppPage() {
  const hoy = new Date()
  const [desde, setDesde] = useState(diaIso(new Date(hoy.getFullYear(), 0, 1)))
  const [hasta, setHasta] = useState(diaIso(hoy))

  // Las dos fechas juntas: React las agrupa en un solo render, así el atajo no
  // dispara dos consultas (una con el rango a medio cambiar).
  const fijarRango = (d: string, h: string) => { setDesde(d); setHasta(h) }
  const [data, setData] = useState<Respuesta | null>(null)
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  /** El ítem que se está grabando solo, para que la rueda salga en su tarjeta. */
  const [guardandoItem, setGuardandoItem] = useState<string | null>(null)

  /** El reparto editado, por ítem de pedido. */
  const [repartos, setRepartos] = useState<Record<string, Reparto[]>>({})
  /** El EPP del catálogo elegido, por ítem de pedido. */
  const [destinos, setDestinos] = useState<Record<string, string>>({})

  const cargar = async () => {
    setCargando(true)
    try {
      const res = await fetch(`/api/seguridad/epp/por-asignar?desde=${desde}&hasta=${hasta}`)
      if (!res.ok) throw new Error((await res.json()).error)
      const json: Respuesta = await res.json()
      setData(json)

      // Precargado: una línea por persona reconocida, repartiendo las unidades
      // entre ellas. Las ambiguas van sin persona, a que elija el SSOMA.
      const rep: Record<string, Reparto[]> = {}
      const dest: Record<string, string> = {}
      for (const c of json.candidatos) {
        const ciertas = c.personasSugeridas.filter(p => p.confianza !== 'ambiguo')
        if (ciertas.length) {
          const base = Math.floor(c.pendiente / ciertas.length) || 1
          rep[c.pedidoItemId] = ciertas.slice(0, c.pendiente).map((p, i) => ({
            empleadoId: p.empleadoId,
            // Al primero le toca el resto de la división, para no perder unidades.
            cantidad: i === 0 ? c.pendiente - base * (Math.min(ciertas.length, c.pendiente) - 1) : base,
            talla: c.talla ?? '',
          }))
        }
        const elegido = c.catalogo?.id ?? c.sugerenciaCatalogo?.catalogoEppId
        if (elegido) dest[c.pedidoItemId] = elegido
      }
      setRepartos(rep)
      setDestinos(dest)
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo cargar el EPP por asignar')
    } finally {
      setCargando(false)
    }
  }
  useEffect(() => { cargar() }, [desde, hasta])

  const opcionesPersona = useMemo(
    () => (data?.planilla ?? []).map(p => ({
      value: p.empleadoId,
      label: [
        p.nombre,
        p.dni ?? 'sin DNI',
        p.esTercero ? 'contrata' : null,
        p.activo ? null : 'cesado',
      ].filter(Boolean).join(' · '),
    })),
    [data?.planilla]
  )

  const setReparto = (itemId: string, i: number, campo: keyof Reparto, valor: string | number) =>
    setRepartos(prev => ({
      ...prev,
      [itemId]: (prev[itemId] ?? []).map((r, j) => (j === i ? { ...r, [campo]: valor } : r)),
    }))

  const agregarLinea = (c: Candidato) =>
    setRepartos(prev => ({
      ...prev,
      [c.pedidoItemId]: [...(prev[c.pedidoItemId] ?? []), { empleadoId: '', cantidad: 1, talla: c.talla ?? '' }],
    }))

  const quitarLinea = (itemId: string, i: number) =>
    setRepartos(prev => ({ ...prev, [itemId]: (prev[itemId] ?? []).filter((_, j) => j !== i) }))

  /** Las líneas listas de un ítem: con persona, con destino y con cantidad. */
  const asignacionesDe = useCallback(
    (c: Candidato): Asignacion[] => {
      const destino = destinos[c.pedidoItemId]
      if (!destino) return []
      return (repartos[c.pedidoItemId] ?? [])
        .filter(r => r.empleadoId && r.cantidad > 0)
        .map(r => ({
          pedidoItemId: c.pedidoItemId,
          catalogoEppId: destino,
          empleadoId: r.empleadoId,
          cantidad: r.cantidad,
          talla: r.talla.trim() || null,
        }))
    },
    [destinos, repartos]
  )

  /** Todo lo que está listo para mandar, de todas las tarjetas. */
  const listas = useMemo(
    () => (data ? data.candidatos.flatMap(asignacionesDe) : []),
    [data, asignacionesDe]
  )

  const excedidos = useMemo(() => {
    if (!data) return []
    return data.candidatos.filter(c => {
      const suma = (repartos[c.pedidoItemId] ?? []).reduce((s, r) => s + (r.cantidad || 0), 0)
      return suma > c.pendiente
    })
  }, [data, repartos])

  /**
   * Descuenta de la pantalla lo que acaba de grabarse, en vez de volver a pedir
   * la lista al servidor: recargar reconstruiría el precargado y le borraría al
   * SSOMA las personas que eligió a mano en las otras tarjetas, que es
   * justamente el trabajo que no se puede perder.
   */
  const aplicarGuardado = (asignaciones: Asignacion[]) => {
    const porItem = new Map<string, number>()
    for (const a of asignaciones) {
      porItem.set(a.pedidoItemId, (porItem.get(a.pedidoItemId) ?? 0) + a.cantidad)
    }
    setData(prev => {
      if (!prev) return prev
      const candidatos = prev.candidatos
        .map(c => {
          const n = porItem.get(c.pedidoItemId)
          return n ? { ...c, pendiente: c.pendiente - n, yaAsignada: c.yaAsignada + n } : c
        })
        .filter(c => c.pendiente > 0)
      return {
        ...prev,
        candidatos,
        resumen: {
          ...prev.resumen,
          items: candidatos.length,
          unidadesPendientes: candidatos.reduce((s, c) => s + c.pendiente, 0),
        },
      }
    })
    // Las líneas grabadas se van; lo que quede pendiente del ítem vuelve a
    // quedar sin dueño, a la espera de otra pasada.
    setRepartos(prev => {
      const sig = { ...prev }
      for (const id of porItem.keys()) sig[id] = []
      return sig
    })
  }

  const enviar = async (asignaciones: Asignacion[]) => {
    const res = await fetch('/api/seguridad/epp/asignar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ asignaciones }),
    })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error)
    toast.success(json.message)
    aplicarGuardado(asignaciones)
  }

  /** Registra una sola tarjeta, para ir revisando de a uno. */
  const guardarItem = async (c: Candidato) => {
    const asignaciones = asignacionesDe(c)
    if (!asignaciones.length) {
      toast.error(destinos[c.pedidoItemId] ? 'Falta elegir a la persona' : 'Falta elegir el EPP del catálogo')
      return
    }
    if (asignaciones.reduce((s, a) => s + a.cantidad, 0) > c.pendiente) {
      toast.error('Reparte más unidades de las que se compraron')
      return
    }
    setGuardandoItem(c.pedidoItemId)
    try {
      await enviar(asignaciones)
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo registrar la entrega')
    } finally {
      setGuardandoItem(null)
    }
  }

  const guardar = async () => {
    if (!listas.length) { toast.error('No hay ninguna asignación completa para registrar'); return }
    if (excedidos.length) {
      toast.error(`${excedidos.length} ${excedidos.length === 1 ? 'ítem reparte' : 'ítems reparten'} más unidades de las que se compraron`)
      return
    }
    setGuardando(true)
    try {
      await enviar(listas)
    } catch (e: any) {
      toast.error(e?.message || 'No se pudieron registrar las entregas')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="container mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/seguridad"><Button variant="ghost" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <div className="flex-1">
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Package className="h-5 w-5 text-blue-500" /> Asignar EPP comprado
          </h1>
          <p className="text-sm text-muted-foreground">
            Le pone dueño a lo que se compró y no quedó registrado como entregado.
            Al confirmar se graba la entrega, y de ahí sale el reporte de Nexa.
          </p>
        </div>
        <Link href="/seguridad/epp/reporte-nexa">
          <Button variant="outline" size="sm">
            <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Ver el reporte
          </Button>
        </Link>
      </div>

      <Card>
        <CardContent className="space-y-3 p-4">
          <RangosRapidosFecha desde={desde} hasta={hasta} onChange={fijarRango} />
          <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Desde</Label>
            <Input type="date" className="w-40" value={desde} onChange={e => setDesde(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Hasta</Label>
            <Input type="date" className="w-40" value={hasta} onChange={e => setHasta(e.target.value)} />
          </div>
          {data && (
            <div className="flex flex-wrap gap-1.5 pb-1 text-xs">
              <Badge variant="secondary">{data.resumen.items} ítems</Badge>
              <Badge variant="secondary">{data.resumen.unidadesPendientes} unidades por asignar</Badge>
              <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                {data.resumen.conPersonaSugerida} con persona precargada
              </Badge>
              {data.resumen.sinDestinoEnCatalogo > 0 && (
                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                  {data.resumen.sinDestinoEnCatalogo} sin EPP del catálogo
                </Badge>
              )}
            </div>
          )}
          </div>
        </CardContent>
      </Card>

      {cargando ? (
        <div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : !data?.candidatos.length ? (
        <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">
          No queda EPP comprado sin asignar en este rango.
        </CardContent></Card>
      ) : (
        <>
          <div className="space-y-3">
            {data.candidatos.map(c => {
              const lineas = repartos[c.pedidoItemId] ?? []
              const repartidas = lineas.reduce((s, r) => s + (r.cantidad || 0), 0)
              const sobra = c.pendiente - repartidas
              // Lo que esta tarjeta grabaría ahora mismo: las líneas completas.
              const listasDelItem = asignacionesDe(c).reduce((s, a) => s + a.cantidad, 0)
              const quedanFuera = c.pendiente - listasDelItem
              return (
                <Card key={c.pedidoItemId} className={sobra < 0 ? 'border-red-300' : undefined}>
                  <CardContent className="space-y-2.5 p-3">
                    {/* Lo que dice la compra */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium leading-snug">{c.descripcion}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                          <span className="font-mono">{c.pedido.codigo}</span>
                          <span>{new Date(c.pedido.fecha).toLocaleDateString('es-PE')}</span>
                          {c.imputacion && <span>{c.imputacion.label}</span>}
                          {c.costoUnitario != null && (
                            <span>{c.costoMoneda === 'USD' ? 'US$' : 'S/'} {c.costoUnitario.toFixed(2)} c/u</span>
                          )}
                          {c.marcadoTercero && <Badge variant="outline" className="h-4 px-1 text-[9px]">contrata</Badge>}
                        </p>
                        {c.pedido.observacion && (
                          <p className="mt-1 whitespace-pre-line rounded bg-muted/50 p-1.5 text-[10px] leading-snug text-muted-foreground">
                            {c.pedido.observacion}
                          </p>
                        )}
                      </div>
                      <div className="text-right text-xs">
                        <p className="font-semibold">{c.pendiente} {c.unidad}</p>
                        {c.yaAsignada > 0 && (
                          <p className="text-[10px] text-muted-foreground">{c.yaAsignada} ya asignadas</p>
                        )}
                        <p className={`text-[10px] ${sobra === 0 ? 'text-emerald-600' : sobra < 0 ? 'text-red-600' : 'text-amber-600'}`}>
                          {sobra === 0 ? 'cuadra' : sobra < 0 ? `${-sobra} de más` : `${sobra} sin dueño`}
                        </p>
                      </div>
                    </div>

                    {/* A qué EPP del catálogo corresponde */}
                    <div className="flex flex-wrap items-center gap-2">
                      <Label className="text-[10px] text-muted-foreground">EPP del catálogo</Label>
                      <Select
                        value={destinos[c.pedidoItemId] ?? ''}
                        onValueChange={v => setDestinos(p => ({ ...p, [c.pedidoItemId]: v }))}
                      >
                        <SelectTrigger className="h-7 w-72 text-xs">
                          <SelectValue placeholder="Elegir del catálogo…" />
                        </SelectTrigger>
                        <SelectContent>
                          {data.catalogo.map(x => (
                            <SelectItem key={x.id} value={x.id} className="text-xs">{x.codigo}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {c.catalogo
                        ? <Badge variant="outline" className="h-5 text-[9px]">venía del pedido</Badge>
                        : c.sugerenciaCatalogo
                        ? <Badge
                            variant="outline"
                            className={`h-5 text-[9px] ${c.sugerenciaCatalogo.puntaje < 0.7 ? 'border-amber-300 text-amber-700' : ''}`}
                          >
                            sugerido {c.sugerenciaCatalogo.puntaje < 0.7 ? '(revisar)' : ''}
                          </Badge>
                        : <span className="flex items-center gap-1 text-[10px] text-amber-700">
                            <AlertTriangle className="h-3 w-3" /> no está en el catálogo — elígelo o créalo primero
                          </span>}
                    </div>

                    {/* El reparto */}
                    {lineas.length > 0 && (
                      <div className="space-y-1">
                        <div className="grid grid-cols-[1fr_70px_70px_28px] gap-1 text-[9px] font-semibold uppercase text-muted-foreground">
                          <span>Persona</span><span>Cantidad</span><span>Talla</span><span />
                        </div>
                        {lineas.map((r, i) => {
                          const sug = c.personasSugeridas.find(p => p.empleadoId === r.empleadoId)
                          return (
                            <div key={i} className="space-y-0.5">
                              <div className="grid grid-cols-[1fr_70px_70px_28px] items-center gap-1">
                                <Combobox
                                  value={r.empleadoId}
                                  onValueChange={v => setReparto(c.pedidoItemId, i, 'empleadoId', v)}
                                  placeholder="Elegir persona…"
                                  searchPlaceholder="Buscar por nombre o DNI…"
                                  emptyMessage="Sin resultados"
                                  options={opcionesPersona}
                                />
                                <Input
                                  type="number" min={1} step={1} className="h-8 text-xs"
                                  value={r.cantidad}
                                  onChange={e => setReparto(c.pedidoItemId, i, 'cantidad', Number(e.target.value))}
                                />
                                <Input
                                  className="h-8 text-xs" placeholder="talla"
                                  value={r.talla}
                                  onChange={e => setReparto(c.pedidoItemId, i, 'talla', e.target.value)}
                                />
                                <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => quitarLinea(c.pedidoItemId, i)}>
                                  <Trash2 className="h-3 w-3 text-red-500" />
                                </Button>
                              </div>
                              {sug && (
                                <p className="pl-1 text-[9px] text-muted-foreground">
                                  del texto «{sug.coincidencia}»
                                  {sug.confianza === 'probable' && ' — por nombre o apellido, confírmalo'}
                                  {!sug.dni && ' · sin DNI cargado'}
                                  {!sug.tieneNombreLegal && ' · sin apellidos y nombres en RRHH'}
                                  {!sug.activo && ' · cesado'}
                                </p>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {/* Las ambiguas: el texto nombra a alguien pero no se sabe a quién */}
                    {c.personasSugeridas.filter(p => p.confianza === 'ambiguo').map(p => (
                      <p key={p.coincidencia} className="flex flex-wrap items-center gap-1 text-[10px] text-amber-700">
                        <AlertTriangle className="h-3 w-3" />
                        El texto dice «{p.coincidencia}» y puede ser {[p.nombre, ...p.otros.map(o => o.nombre)].join(' o ')} — elígelo a mano
                      </p>
                    ))}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => agregarLinea(c)}>
                        <Plus className="mr-1 h-3 w-3" /> Agregar persona
                      </Button>
                      {/* Grabar de a una tarjeta: lo que ya revisaste queda
                          guardado sin arrastrar lo que todavía no miraste. */}
                      <div className="flex items-center gap-2">
                        {quedanFuera > 0 && listasDelItem > 0 && (
                          <span className="text-[10px] text-amber-700">
                            quedan {quedanFuera} sin dueño para después
                          </span>
                        )}
                        <Button
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => guardarItem(c)}
                          disabled={guardando || guardandoItem !== null || listasDelItem === 0 || sobra < 0}
                        >
                          {guardandoItem === c.pedidoItemId
                            ? <><Loader2 className="mr-1 h-3 w-3 animate-spin" /> Registrando…</>
                            : <><Save className="mr-1 h-3 w-3" /> Registrar {listasDelItem > 0 && `(${listasDelItem})`}</>}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>

          {/* Barra de guardado */}
          <div className="sticky bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background/95 p-3 shadow-sm backdrop-blur">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Users className="h-4 w-4" />
              {listas.length === 0
                ? 'Todavía no hay ninguna asignación completa'
                : `${listas.length} ${listas.length === 1 ? 'asignación lista' : 'asignaciones listas'} (${listas.reduce((s, a) => s + a.cantidad, 0)} unidades)`}
              {excedidos.length > 0 && (
                <span className="flex items-center gap-1 text-red-600">
                  <AlertTriangle className="h-3 w-3" /> {excedidos.length} con unidades de más
                </span>
              )}
            </p>
            <Button
              onClick={guardar}
              disabled={guardando || guardandoItem !== null || !listas.length || excedidos.length > 0}
            >
              {guardando
                ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Registrando…</>
                : <><Save className="mr-1.5 h-4 w-4" /> Registrar todo lo completo</>}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
