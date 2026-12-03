'use client'

import { useEffect, useState, use } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Combobox } from '@/components/ui/combobox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ArrowLeft, Loader2, Building2, User, Calendar, ClipboardList, MoreVertical, RotateCcw, ArrowDownToLine, AlertTriangle, XCircle, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

interface EntregaDetalle {
  id: string
  numero: string
  fechaEntrega: string
  estado: string
  observaciones: string | null
  empleado: {
    id: string
    documentoIdentidad: string | null
    telefono: string | null
    tallaCamisa: string | null
    tallaPantalon: string | null
    tallaCalzado: string | null
    tallaCasco: string | null
    cargo: { nombre: string } | null
    departamento: { nombre: string } | null
    user: { name: string; email: string }
  }
  almacen: { nombre: string }
  proyectoId: string | null
  centroCostoId: string | null
  proyecto: { codigo: string; nombre: string } | null
  centroCosto: { nombre: string } | null
  entregadoPor: { name: string }
  items: Array<{
    id: string
    cantidad: number
    talla: string | null
    costoUnitario: number | null
    costoMoneda: string
    fechaReposicionEstimada: string | null
    estado: string
    observaciones: string | null
    /** `true` cuando el item se cargo desde una compra y nunca descontó stock. */
    sinMovimientoStock: boolean
    catalogoEpp: {
      codigo: string
      descripcion: string
      marca: string | null
      subcategoria: string
      unidad: { nombre: string }
    }
  }>
}

const formatFecha = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

const formatCosto = (monto: number | null, moneda: string) => {
  if (monto == null) return '—'
  const sym = moneda === 'USD' ? 'US$' : 'S/'
  return `${sym} ${monto.toFixed(2)}`
}

interface Opciones {
  empleados: Array<{ id: string; documentoIdentidad: string | null; cargo: { nombre: string } | null; user: { name: string } }>
  proyectos: Array<{ id: string; codigo: string; nombre: string }>
  centros: Array<{ id: string; nombre: string }>
}

interface DraftCorreccion {
  empleadoId: string
  fechaEntrega: string
  /** `proyecto:<id>` | `centro:<id>` | `__ninguna__` — son excluyentes. */
  imputacion: string
  observaciones: string
}

type AccionTipo = 'renovar' | 'devolver' | 'perdido' | 'dañado' | 'baja'

const ACCION_LABEL: Record<AccionTipo, string> = {
  renovar: 'Renovar',
  devolver: 'Devolver al stock',
  perdido: 'Marcar como perdido',
  dañado: 'Marcar como dañado',
  baja: 'Dar de baja',
}

const ACCION_DESC: Record<AccionTipo, string> = {
  renovar: 'Crea un item nuevo en esta entrega y descuenta 1 unidad del stock. El item original queda como reemplazado.',
  devolver: 'El empleado devuelve el EPP. Se re-ingresa al stock del almacén.',
  perdido: 'El item se reporta como perdido. No modifica el stock.',
  dañado: 'El item se reporta como dañado. No modifica el stock.',
  baja: 'El item se da de baja por otros motivos. No modifica el stock.',
}

export default function EntregaEppDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [data, setData] = useState<EntregaDetalle | null>(null)
  const [loading, setLoading] = useState(true)
  const [accionModal, setAccionModal] = useState<{ itemId: string; itemDesc: string; accion: AccionTipo } | null>(null)
  const [accionObs, setAccionObs] = useState('')
  const [accionLoading, setAccionLoading] = useState(false)
  // Corregir y borrar: el error tipico al cargar el historico desde las
  // compras es haberle asignado el EPP a la persona equivocada.
  const [corregirOpen, setCorregirOpen] = useState(false)
  const [borrarOpen, setBorrarOpen] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [opciones, setOpciones] = useState<Opciones>({ empleados: [], proyectos: [], centros: [] })
  const [draft, setDraft] = useState<DraftCorreccion>({ empleadoId: '', fechaEntrega: '', imputacion: '__ninguna__', observaciones: '' })

  const cargar = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/entrega-epp/${id}`)
      if (!res.ok) throw new Error()
      setData(await res.json())
    } catch {
      toast.error('Error al cargar entrega')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { cargar() }, [id])

  // Las listas se piden al abrir el modal y no al entrar a la pagina: corregir
  // una entrega es la excepcion, no lo que se viene a hacer aca.
  useEffect(() => {
    if (!corregirOpen || opciones.empleados.length) return
    const traer = async () => {
      try {
        const [emp, proy, cc] = await Promise.all([
          fetch('/api/empleado'),
          fetch('/api/proyectos?fields=id,codigo,nombre&estadosActivos=true'),
          fetch('/api/centro-costo?activo=true'),
        ])
        setOpciones({
          empleados: emp.ok ? await emp.json() : [],
          proyectos: proy.ok ? await proy.json() : [],
          centros: cc.ok ? await cc.json() : [],
        })
      } catch {
        toast.error('No se pudieron cargar las listas')
      }
    }
    traer()
  }, [corregirOpen, opciones.empleados.length])

  const abrirCorregir = () => {
    if (!data) return
    setDraft({
      empleadoId: data.empleado.id,
      fechaEntrega: data.fechaEntrega.slice(0, 10),
      imputacion: data.proyecto ? `proyecto:${data.proyectoId ?? ''}` : data.centroCosto ? `centro:${data.centroCostoId ?? ''}` : '__ninguna__',
      observaciones: data.observaciones ?? '',
    })
    setCorregirOpen(true)
  }

  const guardarCorreccion = async () => {
    setGuardando(true)
    try {
      const res = await fetch(`/api/entrega-epp/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          empleadoId: draft.empleadoId,
          fechaEntrega: draft.fechaEntrega || undefined,
          observaciones: draft.observaciones,
          proyectoId: draft.imputacion.startsWith('proyecto:') ? draft.imputacion.slice(9) : null,
          centroCostoId: draft.imputacion.startsWith('centro:') ? draft.imputacion.slice(7) : null,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      toast.success(json.message)
      setCorregirOpen(false)
      cargar()
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo corregir la entrega')
    } finally {
      setGuardando(false)
    }
  }

  const borrarEntrega = async () => {
    setGuardando(true)
    try {
      const res = await fetch(`/api/entrega-epp/${id}`, { method: 'DELETE' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      toast.success(json.message)
      window.location.href = '/seguridad/entregas'
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo borrar la entrega')
      setGuardando(false)
    }
  }

  const ejecutarAccion = async () => {
    if (!accionModal) return
    setAccionLoading(true)
    try {
      const res = await fetch(`/api/entrega-epp/items/${accionModal.itemId}/accion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: accionModal.accion,
          observaciones: accionObs.trim() || undefined,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Error al ejecutar acción')
      }
      toast.success(`Acción ejecutada: ${ACCION_LABEL[accionModal.accion]}`)
      setAccionModal(null)
      setAccionObs('')
      cargar()
    } catch (e: any) {
      toast.error(e?.message || 'Error al ejecutar acción')
    } finally {
      setAccionLoading(false)
    }
  }

  const abrirAccion = (itemId: string, itemDesc: string, accion: AccionTipo) => {
    setAccionModal({ itemId, itemDesc, accion })
    setAccionObs('')
  }

  if (loading) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
  }
  if (!data) {
    return <p className="text-center py-10 text-sm text-muted-foreground">Entrega no encontrada</p>
  }

  const totalCantidad = data.items.reduce((s, i) => s + i.cantidad, 0)
  const totalCosto = data.items.reduce((s, i) => s + (i.costoUnitario ?? 0) * i.cantidad, 0)
  const monedaTotal = data.items[0]?.costoMoneda ?? 'PEN'

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-4 max-w-5xl">
      <div className="flex items-center gap-3">
        <Link href="/seguridad/entregas"><Button variant="ghost" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold">{data.numero}</h1>
            <Badge>{data.estado}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">Entrega de EPPs · {formatFecha(data.fechaEntrega)}</p>
        </div>
        <Button variant="outline" size="sm" onClick={abrirCorregir}>
          <Pencil className="mr-1.5 h-3.5 w-3.5" /> Corregir
        </Button>
        <Button variant="outline" size="sm" className="text-red-600 hover:text-red-700" onClick={() => setBorrarOpen(true)}>
          <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Borrar
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><User className="h-4 w-4" /> Empleado</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            <p className="font-semibold text-sm">{data.empleado.user.name}</p>
            {data.empleado.documentoIdentidad && <p className="text-xs font-mono text-muted-foreground">DNI: {data.empleado.documentoIdentidad}</p>}
            {data.empleado.cargo && <p className="text-xs">{data.empleado.cargo.nombre}</p>}
            {data.empleado.departamento && <p className="text-[10px] text-muted-foreground">{data.empleado.departamento.nombre}</p>}
            <div className="flex flex-wrap gap-1 pt-2">
              {data.empleado.tallaCamisa && <Badge variant="secondary" className="text-[10px]">Camisa: {data.empleado.tallaCamisa}</Badge>}
              {data.empleado.tallaPantalon && <Badge variant="secondary" className="text-[10px]">Pantalón: {data.empleado.tallaPantalon}</Badge>}
              {data.empleado.tallaCalzado && <Badge variant="secondary" className="text-[10px]">Calzado: {data.empleado.tallaCalzado}</Badge>}
              {data.empleado.tallaCasco && <Badge variant="secondary" className="text-[10px]">Casco: {data.empleado.tallaCasco}</Badge>}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Building2 className="h-4 w-4" /> Imputación</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p><span className="text-muted-foreground">Almacén:</span> {data.almacen.nombre}</p>
            {data.proyecto && <p><span className="text-muted-foreground">Proyecto:</span> {data.proyecto.codigo} — {data.proyecto.nombre}</p>}
            {data.centroCosto && <p><span className="text-muted-foreground">Centro de costo:</span> {data.centroCosto.nombre}</p>}
            {!data.proyecto && !data.centroCosto && <p className="text-xs text-muted-foreground">Sin imputar</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Calendar className="h-4 w-4" /> Trazabilidad</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p><span className="text-muted-foreground">Entregado por:</span> {data.entregadoPor.name}</p>
            <p><span className="text-muted-foreground">Fecha:</span> {formatFecha(data.fechaEntrega)}</p>
            {data.observaciones && <p className="text-xs mt-2 p-2 bg-muted/40 rounded">{data.observaciones}</p>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2"><ClipboardList className="h-4 w-4" /> EPPs entregados ({data.items.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>EPP</TableHead>
                <TableHead>Subcategoría</TableHead>
                <TableHead className="text-center">Cant.</TableHead>
                <TableHead>Talla</TableHead>
                <TableHead className="text-right">Costo unit.</TableHead>
                <TableHead className="text-right">Subtotal</TableHead>
                <TableHead>Reposición</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map(it => (
                <TableRow key={it.id}>
                  <TableCell className="font-mono text-xs">{it.catalogoEpp.codigo}</TableCell>
                  <TableCell className="text-sm">
                    <div className="font-medium">{it.catalogoEpp.descripcion}</div>
                    {it.catalogoEpp.marca && <div className="text-[10px] text-muted-foreground">{it.catalogoEpp.marca}</div>}
                  </TableCell>
                  <TableCell><Badge variant="secondary" className="text-[10px]">{it.catalogoEpp.subcategoria}</Badge></TableCell>
                  <TableCell className="text-center text-sm">{it.cantidad} <span className="text-[10px] text-muted-foreground">{it.catalogoEpp.unidad.nombre}</span></TableCell>
                  <TableCell className="text-xs">{it.talla || '—'}</TableCell>
                  <TableCell className="text-right text-xs font-mono">{formatCosto(it.costoUnitario, it.costoMoneda)}</TableCell>
                  <TableCell className="text-right text-xs font-mono">
                    {it.costoUnitario != null ? formatCosto(it.costoUnitario * it.cantidad, it.costoMoneda) : '—'}
                  </TableCell>
                  <TableCell className="text-xs">{formatFecha(it.fechaReposicionEstimada)}</TableCell>
                  <TableCell><Badge variant="outline" className="text-[10px]">{it.estado}</Badge></TableCell>
                  <TableCell>
                    {it.estado === 'vigente' && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-7 w-7">
                            <MoreVertical className="h-3.5 w-3.5" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => abrirAccion(it.id, it.catalogoEpp.descripcion, 'renovar')}>
                            <RotateCcw className="h-3.5 w-3.5 mr-2 text-emerald-600" /> Renovar
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => abrirAccion(it.id, it.catalogoEpp.descripcion, 'devolver')}>
                            <ArrowDownToLine className="h-3.5 w-3.5 mr-2 text-blue-600" /> Devolver al stock
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => abrirAccion(it.id, it.catalogoEpp.descripcion, 'perdido')}>
                            <AlertTriangle className="h-3.5 w-3.5 mr-2 text-amber-600" /> Marcar perdido
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => abrirAccion(it.id, it.catalogoEpp.descripcion, 'dañado')}>
                            <AlertTriangle className="h-3.5 w-3.5 mr-2 text-orange-600" /> Marcar dañado
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => abrirAccion(it.id, it.catalogoEpp.descripcion, 'baja')}>
                            <XCircle className="h-3.5 w-3.5 mr-2 text-red-600" /> Dar de baja
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex justify-end gap-6 px-4 py-3 border-t text-sm">
            <span><span className="text-muted-foreground">Total cantidad:</span> <span className="font-semibold">{totalCantidad}</span></span>
            <span><span className="text-muted-foreground">Total costo:</span> <span className="font-semibold text-blue-700">{formatCosto(totalCosto, monedaTotal)}</span></span>
          </div>
        </CardContent>
      </Card>

      {/* Modal de confirmación de acción */}
      <Dialog open={!!accionModal} onOpenChange={v => { if (!v) setAccionModal(null) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {accionModal && ACCION_LABEL[accionModal.accion]}
            </DialogTitle>
          </DialogHeader>
          {accionModal && (
            <div className="space-y-3">
              <div className="bg-muted/40 rounded p-3 text-sm">
                <p className="font-medium">{accionModal.itemDesc}</p>
              </div>
              <p className="text-xs text-muted-foreground">{ACCION_DESC[accionModal.accion]}</p>
              <div className="space-y-1">
                <Label className="text-xs">Observaciones (opcional)</Label>
                <Textarea
                  value={accionObs}
                  onChange={e => setAccionObs(e.target.value)}
                  rows={3}
                  placeholder="Detalles del motivo, ubicación, etc..."
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAccionModal(null)} disabled={accionLoading}>
              Cancelar
            </Button>
            <Button
              onClick={ejecutarAccion}
              disabled={accionLoading}
              className={
                accionModal?.accion === 'renovar' ? 'bg-emerald-600 hover:bg-emerald-700' :
                accionModal?.accion === 'devolver' ? 'bg-blue-600 hover:bg-blue-700' :
                'bg-orange-600 hover:bg-orange-700'
              }
            >
              {accionLoading && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Corregir: a quien, cuando y contra que proyecto. La cantidad y el EPP
          no se editan porque mueven stock; para eso se borra y se rehace. */}
      <Dialog open={corregirOpen} onOpenChange={setCorregirOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Corregir entrega {data.numero}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Trabajador</Label>
              <Combobox
                options={opciones.empleados.map(e => ({
                  value: e.id,
                  label: e.user.name,
                  description: [e.documentoIdentidad, e.cargo?.nombre].filter(Boolean).join(' · ') || undefined,
                }))}
                value={draft.empleadoId}
                onValueChange={v => setDraft(d => ({ ...d, empleadoId: v }))}
                placeholder={opciones.empleados.length ? 'Seleccionar trabajador...' : 'Cargando...'}
                searchPlaceholder="Buscar por nombre o DNI..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Fecha de entrega</Label>
              <Input
                type="date"
                value={draft.fechaEntrega}
                onChange={e => setDraft(d => ({ ...d, fechaEntrega: e.target.value }))}
              />
              <p className="text-xs text-muted-foreground">
                Define en qué hoja del reporte mensual cae esta entrega.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>Imputación</Label>
              <Select
                value={draft.imputacion}
                onValueChange={v => setDraft(d => ({ ...d, imputacion: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sin imputar" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__ninguna__">Sin imputar</SelectItem>
                  {opciones.proyectos.map(p => (
                    <SelectItem key={p.id} value={`proyecto:${p.id}`}>
                      {p.codigo} — {p.nombre}
                    </SelectItem>
                  ))}
                  {opciones.centros.map(c => (
                    <SelectItem key={c.id} value={`centro:${c.id}`}>
                      Centro de costo: {c.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                El proyecto da el área Nexa y el puesto del reporte de consumo.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>Observaciones</Label>
              <Textarea
                value={draft.observaciones}
                onChange={e => setDraft(d => ({ ...d, observaciones: e.target.value }))}
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCorregirOpen(false)} disabled={guardando}>
              Cancelar
            </Button>
            <Button onClick={guardarCorreccion} disabled={guardando || !draft.empleadoId}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={borrarOpen} onOpenChange={setBorrarOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Borrar la entrega {data.numero}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            <p>
              Se borran la entrega y sus {data.items.length} {data.items.length === 1 ? 'ítem' : 'ítems'},
              y dejan de salir en el reporte de consumo y en la ficha de {data.empleado.user.name}.
            </p>
            {data.items.some(i => !i.sinMovimientoStock) ? (
              <p className="rounded-md bg-blue-50 p-2 text-blue-900">
                El stock se devuelve al almacén {data.almacen.nombre} como una devolución, solo
                por los ítems que lo descontaron.
              </p>
            ) : (
              <p className="rounded-md bg-muted p-2 text-muted-foreground">
                Esta entrega no movió stock (se cargó desde la compra), así que no hay nada que
                devolver al almacén.
              </p>
            )}
            <p className="text-muted-foreground">No se puede deshacer.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBorrarOpen(false)} disabled={guardando}>
              Cancelar
            </Button>
            <Button className="bg-red-600 hover:bg-red-700" onClick={borrarEntrega} disabled={guardando}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Borrar entrega
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
