'use client'

/**
 * Las dos acciones sobre una fila del listado.
 *
 * `ModalEnviar` es la del día a día: el listado es único y vive durante todo
 * el proyecto, y lo que avanza es la revisión de cada documento —A mientras
 * es interna, B en la primera emisión, y de ahí C, D…—. Registrar el envío
 * sube la revisión, guarda la fecha y el transmittal, y recompone el código.
 *
 * `ModalEditar` es para corregir lo que se puso mal: el título, el tipo, la
 * disciplina o el correlativo.
 */
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  DISCIPLINAS, TIPOS_DOCUMENTO, siguienteRevision, estadoDeRevision, ETIQUETA_REVISION,
} from '@/lib/documentos/estandarDocumental'
import { actualizarEntregable, type Entregable } from '@/lib/services/entregables'

const hoy = () => new Date().toISOString().slice(0, 10)

export function ModalEnviar({ entregable, proyectoId, onCerrar, onGuardado }: {
  entregable: Entregable | null
  proyectoId: string
  onCerrar: () => void
  onGuardado: () => void
}) {
  const [revision, setRevision] = useState('')
  const [fechaEmision, setFechaEmision] = useState('')
  const [transmittal, setTransmittal] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!entregable) return
    // La primera emisión al cliente es la B: varias salieron como RA por
    // teclearla a mano (hoja Correcciones del Excel, punto 6).
    setRevision(siguienteRevision(entregable.revision))
    setFechaEmision(entregable.fechaEmision?.slice(0, 10) ?? hoy())
    setTransmittal(entregable.transmittal ?? '')
  }, [entregable])

  if (!entregable) return null

  const guardar = async () => {
    try {
      setGuardando(true)
      await actualizarEntregable(proyectoId, entregable.id, {
        revision: revision.trim().toUpperCase() || entregable.revision,
        fechaEmision: fechaEmision || null,
        transmittal: transmittal.trim() || null,
        estadoCliente: 'enviado',
      })
      toast.success(`${entregable.titulo} — enviado en revisión ${revision.toUpperCase()}`)
      onGuardado()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo registrar')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open onOpenChange={o => !o && onCerrar()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Registrar envío al cliente</DialogTitle></DialogHeader>

        <div className="space-y-3">
          <div className="rounded-md bg-muted/50 p-2.5">
            <p className="text-sm font-medium">{entregable.titulo}</p>
            <p className="font-mono text-[11px] text-muted-foreground">{entregable.codigo ?? 'sin código'}</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Revisión que se envía</Label>
              <Input
                className="h-8 font-mono text-xs uppercase"
                value={revision}
                onChange={e => setRevision(e.target.value)}
                maxLength={2}
              />
              <p className="text-[10px] text-muted-foreground">
                Venía en <span className="font-mono">{entregable.revision}</span>{' '}
                ({ETIQUETA_REVISION[estadoDeRevision(entregable.revision)].toLowerCase()})
              </p>
              <p className="text-[10px] font-medium text-blue-700">
                {ETIQUETA_REVISION[estadoDeRevision(revision)]}
              </p>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Fecha de emisión</Label>
              <Input
                type="date" className="h-8 text-xs"
                value={fechaEmision}
                onChange={e => setFechaEmision(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">N° de transmittal</Label>
            <Input
              className="h-8 text-xs"
              value={transmittal}
              onChange={e => setTransmittal(e.target.value)}
              placeholder="El que asigna el cliente al recibirlo"
            />
          </div>

          <p className="text-[11px] text-muted-foreground">
            El código pasa a terminar en <span className="font-mono">-R{revision.toUpperCase() || '?'}</span> y
            el estado queda en «Enviado».
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando}>
            {guardando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
            Registrar envío
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ModalEditar({ entregable, proyectoId, onCerrar, onGuardado }: {
  entregable: Entregable | null
  proyectoId: string
  onCerrar: () => void
  onGuardado: () => void
}) {
  const [titulo, setTitulo] = useState('')
  const [tipo, setTipo] = useState('')
  const [disciplina, setDisciplina] = useState('')
  const [correlativo, setCorrelativo] = useState('')
  const [revision, setRevision] = useState('')
  const [codigo, setCodigo] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const [codigoAMano, setCodigoAMano] = useState(false)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!entregable) return
    setTitulo(entregable.titulo)
    setTipo(entregable.tipo)
    setDisciplina(entregable.disciplina)
    setCorrelativo(entregable.correlativo)
    setRevision(entregable.revision)
    setCodigo(entregable.codigo ?? '')
    setObservaciones(entregable.observaciones ?? '')
    setCodigoAMano(false)
  }, [entregable])

  if (!entregable) return null

  const guardar = async () => {
    if (!titulo.trim()) { toast.error('El título no puede quedar vacío'); return }
    try {
      setGuardando(true)
      await actualizarEntregable(proyectoId, entregable.id, {
        titulo: titulo.trim(),
        tipo, disciplina,
        correlativo: correlativo.trim() || entregable.correlativo,
        revision: revision.trim().toUpperCase() || entregable.revision,
        observaciones: observaciones.trim() || null,
        // Solo se manda el código si se escribió a mano; si no, el servidor
        // lo recompone con las piezas nuevas.
        ...(codigoAMano ? { codigo: codigo.trim() || null } : {}),
      })
      toast.success('Entregable actualizado')
      onGuardado()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo guardar')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open onOpenChange={o => !o && onCerrar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Editar entregable</DialogTitle></DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs">Título</Label>
            <Input className="h-8 text-xs" value={titulo} onChange={e => setTitulo(e.target.value)} />
          </div>

          {/* w-full min-w-0: el trigger de shadcn trae w-fit y
              whitespace-nowrap, así que con un nombre largo —"COR —
              Coordinación / gestión de proyecto"— crecía hasta salirse del
              modal en vez de recortarse. */}
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="min-w-0 space-y-1 sm:col-span-2">
              <Label className="text-xs">Tipo</Label>
              <Select value={tipo} onValueChange={setTipo}>
                <SelectTrigger className="h-8 w-full min-w-0 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS_DOCUMENTO.map(t => (
                    <SelectItem key={t.sigla} value={t.sigla}>
                      <span className="font-mono">{t.sigla}</span>
                      <span className="text-muted-foreground"> {t.nombre}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-1 sm:col-span-2">
              <Label className="text-xs">Disciplina</Label>
              <Select value={disciplina} onValueChange={setDisciplina}>
                <SelectTrigger className="h-8 w-full min-w-0 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DISCIPLINAS.map(d => (
                    <SelectItem key={d.sigla} value={d.sigla}>
                      <span className="font-mono">{d.sigla}</span>
                      <span className="text-muted-foreground"> {d.nombre}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-1 sm:col-span-2">
              <Label className="text-xs">Correlativo</Label>
              <Input
                className="h-8 font-mono text-xs"
                value={correlativo}
                onChange={e => setCorrelativo(e.target.value)}
              />
            </div>
            <div className="min-w-0 space-y-1 sm:col-span-2">
              <Label className="text-xs">Revisión</Label>
              <Input
                className="h-8 font-mono text-xs uppercase"
                value={revision}
                onChange={e => setRevision(e.target.value)}
                maxLength={2}
              />
              {/* El significado no se guarda: se deduce de la letra, así que
                  no puede contradecir a la revisión. */}
              <p className="text-[10px] text-muted-foreground">
                {ETIQUETA_REVISION[estadoDeRevision(revision)]}
              </p>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Código</Label>
              <button
                type="button"
                className="text-[10px] text-blue-600 hover:underline"
                onClick={() => setCodigoAMano(v => !v)}
              >
                {codigoAMano ? 'volver a componerlo solo' : 'escribirlo a mano'}
              </button>
            </div>
            <Input
              className="h-8 font-mono text-xs"
              value={codigo}
              onChange={e => { setCodigo(e.target.value); setCodigoAMano(true) }}
              disabled={!codigoAMano}
            />
            <p className="text-[10px] text-muted-foreground">
              {codigoAMano
                ? 'Se guardará tal cual: úsalo si el cliente asignó un código que no sigue la regla.'
                : 'Se recompone solo con el tipo, la disciplina, el correlativo y la revisión.'}
            </p>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Observaciones</Label>
            <Textarea
              className="text-xs" rows={2}
              value={observaciones}
              onChange={e => setObservaciones(e.target.value)}
              placeholder="Lo que respondió el cliente, pendientes…"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando}>
            {guardando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
