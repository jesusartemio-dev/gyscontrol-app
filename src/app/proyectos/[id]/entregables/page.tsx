'use client'

/**
 * El listado de entregables del proyecto: qué documentos se le comprometieron
 * al cliente, con qué código, en qué revisión y cómo va cada uno.
 *
 * Reemplaza el Excel que hoy se lleva aparte —el "LISTADO DE ENTREGABLES DEL
 * PROYECTO" de Nexa— con la ventaja de que el código se compone solo según el
 * estándar del cliente y el correlativo lo lleva la app.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { use } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  ArrowLeft, Check, ChevronRight, FileText, Loader2, Plus, Trash2, ExternalLink, Pencil, Send,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  DISCIPLINAS, ENTREGABLES_SUGERIDOS, ETIQUETA_GRUPO, GRUPOS, TIPOS_DOCUMENTO,
  grupoDe, tipoPorSigla, estadoDeRevision, ETIQUETA_REVISION, type GrupoEntregable,
} from '@/lib/documentos/estandarDocumental'
import PanelDatosNexa from './PanelDatosNexa'
import { ModalEditar, ModalEnviar } from './ModalesFila'
import {
  actualizarEntregable, crearEntregables, eliminarEntregable, getEntregables,
  type Entregable, type ListadoEntregables, type NuevoEntregable,
} from '@/lib/services/entregables'

const ESTADOS = [
  { value: 'pendiente', label: 'Pendiente', clase: 'bg-gray-100 text-gray-700' },
  { value: 'enviado', label: 'Enviado', clase: 'bg-blue-100 text-blue-700' },
  // Nexa responde "Aceptado", no "Aprobado" — así lo dice su estándar.
  { value: 'aceptado', label: 'Aceptado', clase: 'bg-green-100 text-green-700' },
  { value: 'observado', label: 'Observado', clase: 'bg-amber-100 text-amber-700' },
]

const fecha = (v: string | null) =>
  v ? new Date(v).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—'

export default function EntregablesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: proyectoId } = use(params)
  const [datos, setDatos] = useState<ListadoEntregables | null>(null)
  const [cargando, setCargando] = useState(true)
  const [abrirAgregar, setAbrirAgregar] = useState(false)
  const [editando, setEditando] = useState<Entregable | null>(null)
  const [enviando, setEnviando] = useState<Entregable | null>(null)

  const cargar = useCallback(async () => {
    try {
      setDatos(await getEntregables(proyectoId))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al cargar')
    } finally {
      setCargando(false)
    }
  }, [proyectoId])

  useEffect(() => { cargar() }, [cargar])

  const porGrupo = useMemo(() => {
    const m = new Map<GrupoEntregable, Entregable[]>()
    for (const g of GRUPOS) m.set(g, [])
    for (const e of datos?.entregables ?? []) m.get(e.grupo)?.push(e)
    return m
  }, [datos])

  if (cargando) {
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  if (!datos) return <div className="p-6 text-sm text-muted-foreground">No se pudo cargar el listado.</div>

  const total = datos.entregables.length

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Link href={`/proyectos/${proyectoId}`}>
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0"><ArrowLeft className="h-4 w-4" /></Button>
            </Link>
            <FileText className="h-5 w-5 text-indigo-600" />
            <h1 className="text-lg font-semibold">Entregables</h1>
            <Badge variant="outline" className="text-[10px]">
              {datos.estandar === 'nexa' ? 'Código Nexa' : 'Código GYS'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {datos.proyecto.codigo} — {datos.proyecto.nombre}
            {total > 0 && ` · ${total} documento${total === 1 ? '' : 's'}`}
          </p>
        </div>
        <Button size="sm" onClick={() => setAbrirAgregar(true)}>
          <Plus className="h-4 w-4 mr-1" /> Agregar documentos
        </Button>
      </div>

      {/* Sin PEP, etapa y área no hay código de Nexa que componer, y este es
          el sitio donde uno se entera de que faltan. Se muestran acá y se
          editan en la ficha del proyecto, que es su único formulario. En el
          estándar GYS no hacen falta, por eso el panel solo sale para Nexa. */}
      {datos.estandar === 'nexa' && (
        <PanelDatosNexa
          proyectoId={proyectoId}
          codigoPEP={datos.proyecto.codigoPEP}
          etapa={datos.proyecto.etapa}
          areaSeccion={datos.proyecto.areaSeccion}
          faltantes={datos.faltantes}
          avisos={datos.avisos}
        />
      )}

      {total === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Todavía no hay entregables. Usa «Agregar documentos» para marcar los que lleva este proyecto.
          </CardContent>
        </Card>
      ) : (
        GRUPOS.map(grupo => {
          const filas = porGrupo.get(grupo) ?? []
          if (!filas.length) return null
          return (
            <GrupoTabla
              key={grupo}
              titulo={ETIQUETA_GRUPO[grupo]}
              filas={filas}
              proyectoId={proyectoId}
              onCambio={cargar}
              onEditar={setEditando}
              onEnviar={setEnviando}
            />
          )
        })
      )}

      <ModalAgregar
        abierto={abrirAgregar}
        onCerrar={() => setAbrirAgregar(false)}
        proyectoId={proyectoId}
        yaPuestos={datos.entregables}
        onAgregado={() => { setAbrirAgregar(false); cargar() }}
      />
      <ModalEnviar
        entregable={enviando}
        proyectoId={proyectoId}
        onCerrar={() => setEnviando(null)}
        onGuardado={() => { setEnviando(null); cargar() }}
      />
      <ModalEditar
        entregable={editando}
        proyectoId={proyectoId}
        onCerrar={() => setEditando(null)}
        onGuardado={() => { setEditando(null); cargar() }}
      />
    </div>
  )
}

function GrupoTabla({ titulo, filas, proyectoId, onCambio, onEditar, onEnviar }: {
  titulo: string
  filas: Entregable[]
  proyectoId: string
  onCambio: () => void
  onEditar: (e: Entregable) => void
  onEnviar: (e: Entregable) => void
}) {
  const cambiar = async (e: Entregable, cambios: Partial<Entregable>) => {
    try {
      await actualizarEntregable(proyectoId, e.id, cambios)
      onCambio()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar')
    }
  }

  const borrar = async (e: Entregable) => {
    if (!window.confirm(`¿Quitar "${e.titulo}" del listado?`)) return
    try {
      await eliminarEntregable(proyectoId, e.id)
      toast.success('Entregable quitado')
      onCambio()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo quitar')
    }
  }

  return (
    <div className="space-y-1.5">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {titulo} <span className="font-normal">({filas.length})</span>
      </h2>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-xs">
          <thead className="bg-muted/50">
            <tr>
              <th className="p-2 text-left font-medium">Código</th>
              <th className="p-2 text-left font-medium">Documento</th>
              <th className="w-14 p-2 text-center font-medium">Rev.</th>
              <th className="w-24 p-2 text-left font-medium">Programada</th>
              <th className="w-24 p-2 text-left font-medium">Emitida</th>
              <th className="w-28 p-2 text-left font-medium">Transmittal</th>
              <th className="w-28 p-2 text-left font-medium">Estado</th>
              <th className="w-24 p-2" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {filas.map(e => {
              const estado = ESTADOS.find(s => s.value === e.estadoCliente) ?? ESTADOS[0]
              return (
                <tr key={e.id} className="group hover:bg-muted/30">
                  <td className="p-2 font-mono text-[11px] whitespace-nowrap">
                    {e.codigo ?? <span className="text-muted-foreground italic">sin código</span>}
                  </td>
                  <td className="p-2">
                    <span className="block">{e.titulo}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {e.tipo} · {e.disciplina}
                    </span>
                  </td>
                  {/* El color dice en qué punto del ciclo va sin tener que
                      recordar qué significa cada letra. */}
                  <td
                    className="p-2 text-center font-mono"
                    title={ETIQUETA_REVISION[estadoDeRevision(e.revision)]}
                  >
                    <span className={
                      estadoDeRevision(e.revision) === 'aprobada' ? 'text-green-700 font-semibold'
                      : estadoDeRevision(e.revision) === 'emitida' ? 'text-blue-700 font-semibold'
                      : 'text-muted-foreground'
                    }>
                      {e.revision}
                    </span>
                  </td>
                  <td className="p-2">
                    <Input
                      type="date"
                      className="h-7 text-xs"
                      defaultValue={e.fechaProgramada?.slice(0, 10) ?? ''}
                      onBlur={ev => {
                        const v = ev.target.value || null
                        if (v !== (e.fechaProgramada?.slice(0, 10) ?? null)) cambiar(e, { fechaProgramada: v })
                      }}
                    />
                  </td>
                  <td className="p-2 text-muted-foreground whitespace-nowrap">{fecha(e.fechaEmision)}</td>
                  <td className="p-2">
                    <Input
                      className="h-7 text-xs"
                      defaultValue={e.transmittal ?? ''}
                      placeholder="—"
                      onBlur={ev => {
                        const v = ev.target.value.trim() || null
                        if (v !== e.transmittal) cambiar(e, { transmittal: v })
                      }}
                    />
                  </td>
                  <td className="p-2">
                    <Select value={e.estadoCliente} onValueChange={v => cambiar(e, { estadoCliente: v })}>
                      <SelectTrigger className={`h-7 border-0 text-xs ${estado.clase}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ESTADOS.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="p-2">
                    <div className="flex items-center gap-0.5">
                      {/* Registrar envío es la acción del día a día, así que
                          se queda visible; editar y borrar salen al pasar. */}
                      <Button
                        variant="ghost" size="sm"
                        className="h-7 w-7 p-0 text-blue-600 hover:bg-blue-50"
                        title="Registrar envío al cliente"
                        onClick={() => onEnviar(e)}
                      >
                        <Send className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost" size="sm"
                        className="h-7 w-7 p-0 opacity-0 transition-opacity group-hover:opacity-100"
                        title="Editar"
                        onClick={() => onEditar(e)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost" size="sm"
                        className="h-7 w-7 p-0 text-red-600 opacity-0 transition-opacity hover:bg-red-50 group-hover:opacity-100"
                        title="Quitar del listado"
                        onClick={() => borrar(e)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ModalAgregar({ abierto, onCerrar, proyectoId, yaPuestos, onAgregado }: {
  abierto: boolean
  onCerrar: () => void
  proyectoId: string
  yaPuestos: Entregable[]
  onAgregado: () => void
}) {
  const [marcados, setMarcados] = useState<Set<number>>(new Set())
  const [abiertos, setAbiertos] = useState<Set<GrupoEntregable>>(new Set())
  const [guardando, setGuardando] = useState(false)
  // Para lo que no está en la lista de siempre. Un título por línea: un
  // proyecto no lleva "un plano eléctrico", lleva cinco con nombre propio, y
  // antes había que abrir el modal cinco veces.
  const [tipoLibre, setTipoLibre] = useState('DW')
  const [discLibre, setDiscLibre] = useState('ELE')
  const [titulosLibres, setTitulosLibres] = useState('')

  useEffect(() => { if (!abierto) { setMarcados(new Set()); setTitulosLibres('') } }, [abierto])

  const libres = useMemo(
    () => titulosLibres.split('\n').map(t => t.trim()).filter(Boolean),
    [titulosLibres],
  )
  const total = marcados.size + libres.length

  const agrupados = useMemo(() => {
    const m = new Map<GrupoEntregable, Array<{ i: number; titulo: string; tipo: string; disciplina: string }>>()
    for (const g of GRUPOS) m.set(g, [])
    ENTREGABLES_SUGERIDOS.forEach((e, i) => {
      m.get(grupoDe(e.tipo, e.disciplina))?.push({ i, titulo: e.titulo, tipo: e.tipo, disciplina: e.disciplina })
    })
    return m
  }, [])

  const puestos = useMemo(() => new Set(yaPuestos.map(e => e.titulo)), [yaPuestos])

  // Al abrir se despliega el primer grupo que todavía tenga algo por agregar:
  // si gestión ya está completa, no tiene sentido que sea lo primero que se ve.
  useEffect(() => {
    if (!abierto) return
    const primero = GRUPOS.find(g =>
      (agrupados.get(g) ?? []).some(x => !puestos.has(x.titulo))
    )
    setAbiertos(new Set(primero ? [primero] : []))
  }, [abierto, agrupados, puestos])

  const guardar = async () => {
    const nuevos: NuevoEntregable[] = [...marcados].map(i => {
      const s = ENTREGABLES_SUGERIDOS[i]
      return {
        tipo: s.tipo, disciplina: s.disciplina, titulo: s.titulo,
        formato: s.formato ?? 'Digital', origenSeccion: s.origenSeccion ?? null,
      }
    })
    for (const titulo of libres) {
      nuevos.push({ tipo: tipoLibre, disciplina: discLibre, titulo })
    }
    if (!nuevos.length) { toast.error('Marca al menos un documento'); return }

    try {
      setGuardando(true)
      const creados = await crearEntregables(proyectoId, nuevos)
      toast.success(`${creados.length} documento${creados.length === 1 ? '' : 's'} agregado${creados.length === 1 ? '' : 's'}`)
      onAgregado()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo agregar')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open={abierto} onOpenChange={o => !o && onCerrar()}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Agregar documentos al listado</DialogTitle>
        </DialogHeader>

        <div className="space-y-2">
          {GRUPOS.map(g => {
            const items = agrupados.get(g) ?? []
            if (!items.length) return null
            const yaDelGrupo = items.filter(x => puestos.has(x.titulo)).length
            const marcadosDelGrupo = items.filter(x => marcados.has(x.i)).length
            const faltan = items.length - yaDelGrupo
            return (
              <Collapsible
                key={g}
                open={abiertos.has(g)}
                onOpenChange={o => {
                  setAbiertos(prev => {
                    const s = new Set(prev)
                    if (o) s.add(g); else s.delete(g)
                    return s
                  })
                }}
                className="rounded-lg border"
              >
                <CollapsibleTrigger className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/40">
                  <ChevronRight
                    className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${abiertos.has(g) ? 'rotate-90' : ''}`}
                  />
                  <span className="text-xs font-semibold uppercase tracking-wide">
                    {ETIQUETA_GRUPO[g]}
                  </span>
                  {/* Lo que importa al abrir el modal es cuántos quedan por
                      agregar, no cuántos hay en total: así se ve de un golpe
                      qué grupo todavía tiene algo que marcar. */}
                  <span className="ml-auto flex items-center gap-1.5 text-[10px]">
                    {marcadosDelGrupo > 0 && (
                      <Badge className="h-5 bg-blue-600 px-1.5 text-[10px] hover:bg-blue-600">
                        {marcadosDelGrupo} marcado{marcadosDelGrupo === 1 ? '' : 's'}
                      </Badge>
                    )}
                    {faltan > 0 ? (
                      <span className="text-muted-foreground">{faltan} por agregar</span>
                    ) : (
                      <span className="flex items-center gap-1 text-green-600">
                        <Check className="h-3 w-3" /> todos agregados
                      </span>
                    )}
                    {yaDelGrupo > 0 && faltan > 0 && (
                      <span className="text-muted-foreground/70">· {yaDelGrupo} ya</span>
                    )}
                  </span>
                </CollapsibleTrigger>

                <CollapsibleContent>
                  <div className="grid gap-1.5 border-t p-2 sm:grid-cols-2">
                    {items.map(({ i, titulo, tipo, disciplina }) => {
                      // Un mismo tipo puede ir varias veces (cuatro planos
                      // eléctricos), así que haberlo puesto no lo bloquea: solo
                      // se avisa para que no se duplique sin querer.
                      const yaEsta = puestos.has(titulo)
                      return (
                        <label
                          key={i}
                          className={`flex cursor-pointer items-start gap-2 rounded border p-2 text-xs ${
                            yaEsta
                              ? 'border-green-200 bg-green-50/70 text-muted-foreground hover:bg-green-50'
                              : 'hover:bg-muted/40'
                          }`}
                        >
                          <Checkbox
                            checked={marcados.has(i)}
                            onCheckedChange={c => {
                              setMarcados(prev => {
                                const s = new Set(prev)
                                if (c) s.add(i); else s.delete(i)
                                return s
                              })
                            }}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block leading-snug">{titulo}</span>
                            {/* Con la sigla sola, tres documentos distintos se
                                leen como "IN · COR" repetido. El nombre del tipo
                                deja ver que un informe de avance y uno final son
                                dos entregables que comparten tipo, no un error. */}
                            <span className="text-[10px] text-muted-foreground">
                              {tipoPorSigla(tipo)?.nombre ?? tipo}
                              {' · '}
                              {DISCIPLINAS.find(d => d.sigla === disciplina)?.nombre ?? disciplina}
                              <span className="ml-1 font-mono opacity-60">{tipo}-{disciplina}</span>
                            </span>
                            {yaEsta && (
                              <span className="mt-1 inline-flex items-center gap-1 rounded bg-green-600/10 px-1.5 py-0.5 text-[10px] font-medium text-green-700">
                                <Check className="h-2.5 w-2.5" /> Ya en el listado
                              </span>
                            )}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )
          })}

          <div className="space-y-2 rounded-lg border border-dashed p-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Documentos con nombre propio
            </h3>
            <p className="text-[10px] leading-snug text-muted-foreground">
              Van <strong>además</strong> de lo que marques arriba, no en lugar de eso. Si lo
              que quieres son tus planos con su nombre, escríbelos acá y no marques
              «Plano eléctrico» en la lista.
            </p>
            <div className="grid gap-2 sm:grid-cols-[110px_110px_1fr]">
              <div className="space-y-1">
                <Label className="text-[10px]">Tipo</Label>
                <Select value={tipoLibre} onValueChange={setTipoLibre}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TIPOS_DOCUMENTO.map(t => (
                      <SelectItem key={t.sigla} value={t.sigla}>{t.sigla} — {t.nombre}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px]">Disciplina</Label>
                <Select value={discLibre} onValueChange={setDiscLibre}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DISCIPLINAS.map(d => (
                      <SelectItem key={d.sigla} value={d.sigla}>{d.sigla} — {d.nombre}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px]">Títulos — uno por línea</Label>
                <Textarea
                  className="min-h-[76px] text-xs"
                  value={titulosLibres}
                  onChange={e => setTitulosLibres(e.target.value)}
                  placeholder={'SOPORTE TAB COM D2112\nSOPORTE TAB COM D2122\nUBICACION DE TABLEROS'}
                />
                {libres.length > 0 && (
                  <p className="text-[10px] text-muted-foreground">
                    {libres.length} documento{libres.length === 1 ? '' : 's'}{' '}
                    <span className="font-mono">{tipoLibre}-{discLibre}</span>, uno por línea.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* El resumen antes de guardar. Sin esto, marcar «Plano eléctrico» y
              además escribir el título real creaba dos documentos —uno con
              nombre y otro genérico— y nadie se enteraba hasta ver el listado
              con correlativos de más. */}
          {total > 0 && (
            <div className="rounded-lg border bg-muted/40 p-3">
              <p className="text-xs font-semibold">
                Se van a crear {total} documento{total === 1 ? '' : 's'}
              </p>
              <ul className="mt-1.5 space-y-0.5">
                {[...marcados].map(i => (
                  <li key={`m${i}`} className="text-[11px] leading-snug">
                    <span className="font-mono text-muted-foreground">
                      {ENTREGABLES_SUGERIDOS[i].tipo}-{ENTREGABLES_SUGERIDOS[i].disciplina}
                    </span>{' '}
                    {ENTREGABLES_SUGERIDOS[i].titulo}
                  </li>
                ))}
                {libres.map((t, i) => (
                  <li key={`l${i}`} className="text-[11px] leading-snug">
                    <span className="font-mono text-muted-foreground">{tipoLibre}-{discLibre}</span>{' '}
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando || total === 0}>
            {guardando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            Agregar {total > 0 && `(${total})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
