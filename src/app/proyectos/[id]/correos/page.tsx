'use client'

/**
 * Los correos que se le mandan al cliente, preparados para terminar de
 * escribirlos en Gmail o en el correo corporativo.
 *
 * El flujo: se elige qué tipo de correo es, se marcan los entregables que
 * van, se revisa el borrador y se abre en el cliente de correo. La app no
 * manda nada ni adjunta archivos — por eso el cuerpo lista los códigos: quien
 * recibe sabe qué le llega, y quien firma solo arrastra los archivos antes de
 * darle enviar.
 */
import { use, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ArrowLeft, Copy, ExternalLink, Loader2, Mail, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { ETIQUETA_GRUPO, GRUPOS, type GrupoEntregable } from '@/lib/documentos/estandarDocumental'
import {
  PLANTILLAS_CORREO, asuntoDe, cuerpoHtmlParaPegar, enlaceGmail, type DatosCorreo,
} from '@/lib/documentos/plantillasCorreo'
import { datosIngresoVacios, type DatosIngresoSala } from '@/lib/documentos/correoIngresoSala'
import PanelIngresoSala from './PanelIngresoSala'
import { getEntregables, type Entregable } from '@/lib/services/entregables'
import { getContextoCorreo, type ContextoCorreo } from '@/lib/services/correoProyecto'

export default function CorreosPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: proyectoId } = use(params)
  const [ctx, setCtx] = useState<ContextoCorreo | null>(null)
  const [entregables, setEntregables] = useState<Entregable[]>([])
  const [cargando, setCargando] = useState(true)

  const [plantillaId, setPlantillaId] = useState(PLANTILLAS_CORREO[0].id)
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [para, setPara] = useState<Set<string>>(new Set())
  const [copia, setCopia] = useState<Set<string>>(new Set())
  const [detalle, setDetalle] = useState('')
  const [saludoA, setSaludoA] = useState('')
  const [ingreso, setIngreso] = useState<DatosIngresoSala>(() => datosIngresoVacios())

  const cargar = useCallback(async () => {
    try {
      const [c, e] = await Promise.all([getContextoCorreo(proyectoId), getEntregables(proyectoId)])
      setCtx(c)
      setEntregables(e.entregables)
      // Los contactos ya asignados al proyecto van marcados de entrada: son
      // los que reciben sus correos.
      setPara(new Set(c.contactosCliente.filter(x => x.enProyecto).map(x => x.email)))
      const primero = c.contactosCliente.find(x => x.enProyecto)
      if (primero) setSaludoA(primero.nombre.split(' ')[0])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al cargar')
    } finally {
      setCargando(false)
    }
  }, [proyectoId])

  useEffect(() => { cargar() }, [cargar])

  const plantilla = PLANTILLAS_CORREO.find(p => p.id === plantillaId)!

  const porGrupo = useMemo(() => {
    const m = new Map<GrupoEntregable, Entregable[]>()
    for (const g of GRUPOS) m.set(g, [])
    for (const e of entregables) m.get(e.grupo)?.push(e)
    return m
  }, [entregables])

  const datos: DatosCorreo | null = useMemo(() => {
    if (!ctx) return null
    return {
      pep: ctx.proyecto.codigoPEP,
      oc: ctx.proyecto.ordenCompraCliente,
      proyectoNombre: ctx.proyecto.nombre,
      proyectoCodigo: ctx.proyecto.codigo,
      destinatario: saludoA.trim() || undefined,
      remitente: ctx.yo.nombre ?? undefined,
      detalle: detalle.trim() || undefined,
      documentos: entregables
        .filter(e => marcados.has(e.id))
        .map(e => ({ codigo: e.codigo, titulo: e.titulo, tipo: e.tipo })),
      ingreso,
    }
  }, [ctx, entregables, marcados, detalle, saludoA, ingreso])

  if (cargando) {
    return <div className="space-y-3 p-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-64 w-full" /></div>
  }
  if (!ctx || !datos) return <div className="p-6 text-sm text-muted-foreground">No se pudo cargar.</div>

  const asunto = asuntoDe(plantilla, datos)
  const cuerpo = plantilla.cuerpo(datos)
  const destinatarios = [...para]
  const enCopia = [...copia]

  const abrir = (url: string) => {
    if (!destinatarios.length) { toast.error('Marca al menos un destinatario'); return }
    window.open(url, '_blank')
  }

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(`Para: ${destinatarios.join(', ')}\n${
        enCopia.length ? `CC: ${enCopia.join(', ')}\n` : ''
      }Asunto: ${asunto}\n\n${cuerpo}`)
      toast.success('Copiado — listo para pegar en el correo')
    } catch {
      toast.error('No se pudo copiar')
    }
  }

  /**
   * Copia el cuerpo con formato, para pegarlo con Ctrl+V. Va en HTML y en
   * texto plano a la vez: el que pegue decide cuál usa, y donde no haya
   * `ClipboardItem` queda al menos el texto.
   */
  const copiarCuerpo = async () => {
    const plano = new Blob([cuerpo], { type: 'text/plain' })
    // La plantilla de ingreso a sala trae su propio HTML porque lleva tablas;
    // las demás lo derivan del texto para poner el código en negrita.
    const comoHtml = plantilla.cuerpoHtml?.(datos) ?? cuerpoHtmlParaPegar(cuerpo)
    const html = new Blob([comoHtml], { type: 'text/html' })
    if (typeof ClipboardItem === 'undefined') {
      await navigator.clipboard.writeText(cuerpo)
      return
    }
    await navigator.clipboard.write([
      new ClipboardItem({ 'text/plain': plano, 'text/html': html }),
    ])
  }

  /**
   * Gmail solo pone la firma del usuario cuando abre el redactor vacío, así
   * que se abre sin cuerpo y el texto viaja en el portapapeles. Un Ctrl+V
   * cuesta menos que perder la firma o escribirla a mano en texto plano.
   */
  const abrirEnGmail = async () => {
    if (!destinatarios.length) { toast.error('Marca al menos un destinatario'); return }

    // Copiar primero y abrir después, no al revés: el navegador rechaza
    // escribir en el portapapeles si la página perdió el foco, y la pestaña
    // nueva se lo lleva. Al clic le quedan segundos de validez, así que
    // esperar a que termine la copia no hace que bloqueen la pestaña.
    let copiado = true
    try {
      await copiarCuerpo()
    } catch {
      copiado = false
    }

    // Si la copia falló, se abre con el cuerpo escrito. Sin firma, pero con
    // el texto: dejarlo vacío sería mandarlo a escribirlo todo de nuevo.
    window.open(
      enlaceGmail({ para: destinatarios, cc: enCopia, asunto, cuerpo: copiado ? undefined : cuerpo }),
      '_blank',
    )

    if (copiado) toast.success('Gmail abierto con tu firma — pega el cuerpo con Ctrl+V')
    else toast.warning('No se pudo copiar: Gmail se abrió con el texto puesto, pero sin firma')
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link href={`/proyectos/${proyectoId}`}>
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0"><ArrowLeft className="h-4 w-4" /></Button>
        </Link>
        <Mail className="h-5 w-5 text-sky-600" />
        <h1 className="text-lg font-semibold">Correos al cliente</h1>
        <span className="text-xs text-muted-foreground">
          {ctx.proyecto.codigo} — {ctx.proyecto.clienteNombre ?? 'sin cliente'}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* ── Izquierda: qué correo y qué va dentro ── */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Tipo de correo
            </h2>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {PLANTILLAS_CORREO.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => { setPlantillaId(p.id); setDetalle('') }}
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    p.id === plantillaId ? 'border-sky-400 bg-sky-50' : 'hover:bg-muted/40'
                  }`}
                >
                  <span className="block text-xs font-medium">{p.nombre}</span>
                  <span className="block text-[10px] leading-snug text-muted-foreground">{p.descripcion}</span>
                </button>
              ))}
            </div>
          </div>

          {plantilla.usaIngresoSala && (
            <PanelIngresoSala
              datos={ingreso}
              onCambio={setIngreso}
              personalProyecto={ctx.personalProyecto}
            />
          )}

          {plantilla.pideDetalle && (
            <div className="space-y-1">
              <Label className="text-xs">{plantilla.pideDetalle.etiqueta}</Label>
              <Textarea
                className="text-xs"
                rows={plantilla.id === 'rfi' ? 5 : 2}
                value={detalle}
                onChange={e => setDetalle(e.target.value)}
                placeholder={plantilla.pideDetalle.placeholder}
              />
            </div>
          )}

          {plantilla.usaDocumentos && (
            <div className="space-y-1.5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Documentos que van en el envío
                {marcados.size > 0 && <span className="ml-1 font-normal">({marcados.size})</span>}
              </h2>
              {entregables.length === 0 ? (
                <Card>
                  <CardContent className="py-5 text-center text-xs text-muted-foreground">
                    Este proyecto todavía no tiene entregables.{' '}
                    <Link href={`/proyectos/${proyectoId}/entregables`} className="text-blue-600 hover:underline">
                      Agrégalos primero
                    </Link>{' '}
                    y acá podrás marcarlos.
                  </CardContent>
                </Card>
              ) : (
                <div className="max-h-80 space-y-2.5 overflow-y-auto rounded-lg border p-2.5">
                  {GRUPOS.map(g => {
                    const filas = porGrupo.get(g) ?? []
                    if (!filas.length) return null
                    return (
                      <div key={g} className="space-y-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {ETIQUETA_GRUPO[g]}
                        </p>
                        {filas.map(e => (
                          <label key={e.id} className="flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/40">
                            <Checkbox
                              checked={marcados.has(e.id)}
                              onCheckedChange={c => setMarcados(prev => {
                                const s = new Set(prev)
                                if (c) s.add(e.id); else s.delete(e.id)
                                return s
                              })}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs leading-snug">{e.titulo}</span>
                              <span className="block font-mono text-[10px] text-muted-foreground">
                                {e.codigo ?? '(sin código)'}
                              </span>
                            </span>
                          </label>
                        ))}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Users className="h-3.5 w-3.5" /> Destinatarios
            </h2>
            {ctx.contactosCliente.length === 0 ? (
              <Card>
                <CardContent className="py-4 text-xs text-muted-foreground">
                  {ctx.proyecto.clienteNombre ?? 'El cliente'} no tiene contactos con correo cargados.
                  Se pueden agregar desde la ficha del cliente, o escribirlos a mano al abrir el correo.
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-1 rounded-lg border p-2.5">
                {ctx.contactosCliente.map(c => (
                  <div key={c.id} className="flex items-center gap-2 text-xs">
                    <Checkbox
                      checked={para.has(c.email)}
                      onCheckedChange={v => setPara(prev => {
                        const s = new Set(prev)
                        if (v) { s.add(c.email); setCopia(p => { const q = new Set(p); q.delete(c.email); return q }) }
                        else s.delete(c.email)
                        return s
                      })}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {c.nombre}
                      {c.cargo && <span className="text-muted-foreground"> · {c.cargo}</span>}
                      {c.enProyecto && <Badge variant="outline" className="ml-1 h-4 px-1 text-[9px]">del proyecto</Badge>}
                    </span>
                    <button
                      type="button"
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${
                        copia.has(c.email) ? 'bg-sky-100 text-sky-700' : 'text-muted-foreground hover:bg-muted'
                      }`}
                      onClick={() => setCopia(prev => {
                        const s = new Set(prev)
                        if (s.has(c.email)) s.delete(c.email)
                        else { s.add(c.email); setPara(p => { const q = new Set(p); q.delete(c.email); return q }) }
                        return s
                      })}
                    >
                      CC
                    </button>
                  </div>
                ))}
                <div className="mt-1.5 border-t pt-1.5">
                  <p className="mb-1 text-[10px] font-medium text-muted-foreground">Equipo GYS en copia</p>
                  <div className="flex flex-wrap gap-1">
                    {ctx.equipoGys.map(u => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setCopia(prev => {
                          const s = new Set(prev)
                          if (s.has(u.email)) s.delete(u.email); else s.add(u.email)
                          return s
                        })}
                        className={`rounded-full border px-2 py-0.5 text-[10px] ${
                          copia.has(u.email) ? 'border-sky-300 bg-sky-50 text-sky-700' : 'text-muted-foreground hover:bg-muted'
                        }`}
                      >
                        {u.name?.split(' ')[0] ?? u.email}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Derecha: el borrador ── */}
        <div className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Borrador</h2>
          <Card>
            <CardContent className="space-y-2.5 py-3">
              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground">Saludo dirigido a</Label>
                <Input
                  className="h-7 text-xs"
                  value={saludoA}
                  onChange={e => setSaludoA(e.target.value)}
                  placeholder="Nombre de pila; vacío = «Estimados,»"
                />
              </div>

              <div className="space-y-0.5 border-t pt-2 text-xs">
                <p className="break-words">
                  <span className="text-muted-foreground">Para: </span>
                  {destinatarios.length ? destinatarios.join(', ') : <span className="italic text-amber-600">nadie marcado</span>}
                </p>
                {enCopia.length > 0 && (
                  <p className="break-words"><span className="text-muted-foreground">CC: </span>{enCopia.join(', ')}</p>
                )}
                <p className="break-words font-medium">{asunto}</p>
              </div>

              {/* Con tablas, la vista previa tiene que ser el HTML: es lo que
                  se pega en Gmail, y el texto plano de respaldo las degrada a
                  listas. El HTML lo arma la propia plantilla escapando cada
                  valor, no viene de fuera. */}
              {plantilla.cuerpoHtml ? (
                <div
                  className="max-h-[22rem] overflow-auto rounded bg-white p-2.5 text-xs leading-relaxed [&_p]:my-2 [&_table]:my-1 [&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-5"
                  dangerouslySetInnerHTML={{ __html: plantilla.cuerpoHtml(datos) }}
                />
              ) : (
                <pre className="max-h-[22rem] overflow-y-auto whitespace-pre-wrap rounded bg-muted/40 p-2.5 font-sans text-xs leading-relaxed">
                  {cuerpo}
                </pre>
              )}

              {/* El enlace de Gmail no puede llevar archivos, así que el
                  cuerpo lista los códigos y los adjuntos se arrastran allá. */}
              <p className="text-[10px] leading-snug text-muted-foreground">
                Los dos abren una pestaña de Gmail: el primero con <strong>tu firma</strong> y el
                cuerpo copiado para pegarlo con Ctrl+V, el segundo con el cuerpo ya escrito pero
                sin firma. Los archivos se adjuntan allá antes de enviar.
              </p>

              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={abrirEnGmail}>
                  <ExternalLink className="mr-1 h-3.5 w-3.5" /> Abrir en Gmail y copiar
                </Button>
                {/* La otra mitad del trato: el cuerpo ya puesto, pero Gmail
                    no pone la firma cuando la URL trae `body`. Antes esto era
                    un `mailto:`, que le pide a Windows el programa de correo
                    de escritorio y termina en una página de elegir aplicación
                    cuando no hay ninguno. */}
                <Button
                  variant="outline" size="sm"
                  onClick={() => abrir(enlaceGmail({ para: destinatarios, cc: enCopia, asunto, cuerpo }))}
                  title="Abre Gmail con el cuerpo escrito; la firma hay que ponerla a mano"
                >
                  <Mail className="mr-1 h-3.5 w-3.5" /> Abrir con el texto puesto
                </Button>
                <Button variant="outline" size="sm" onClick={copiar}>
                  <Copy className="mr-1 h-3.5 w-3.5" /> Copiar todo
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
