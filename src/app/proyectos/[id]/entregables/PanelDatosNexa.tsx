'use client'

/**
 * Los tres datos que Nexa asigna y sin los cuales no hay código que componer:
 * el PEP, la etapa de ingeniería y el área/sección.
 *
 * Vive en la página de entregables porque es acá donde uno se entera de que
 * faltan: la alternativa era mandar al usuario a buscarlos en el modal del
 * organigrama o el de la matriz, que es donde se editaban hasta ahora.
 */
import { useState } from 'react'
import { toast } from 'sonner'
import { AlertCircle, Check, Loader2, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ETAPAS_SUGERIDAS, OTRA_ETAPA } from '@/lib/config/etapasProyecto'
import { normalizarPepNexa, validarFormatoPepNexa } from '@/lib/documentos/estandarDocumental'

/** Las cuatro que Nexa tiene asignadas a GYS en Cajamarquilla, según el Excel. */
const AREAS_NEXA = ['0240', '0250', '0370', '0375']

interface Props {
  proyectoId: string
  codigoPEP: string | null
  etapa: string | null
  areaSeccion: string | null
  faltantes: string[]
  avisos: string[]
  onGuardado: () => void
}

export default function PanelDatosNexa({
  proyectoId, codigoPEP, etapa, areaSeccion, faltantes, avisos, onGuardado,
}: Props) {
  const [editando, setEditando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [pep, setPep] = useState(codigoPEP ?? '')
  const [et, setEt] = useState(etapa ?? '')
  const [area, setArea] = useState(areaSeccion ?? '')
  // Una etapa que no está entre las sugeridas se edita como texto libre.
  const [etapaLibre, setEtapaLibre] = useState(!!etapa && !ETAPAS_SUGERIDAS.includes(etapa))
  const [areaLibre, setAreaLibre] = useState(!!areaSeccion && !AREAS_NEXA.includes(areaSeccion))

  const hayProblema = faltantes.length > 0 || avisos.length > 0
  const pepRaro = pep.trim() !== '' && !validarFormatoPepNexa(pep)

  const guardar = async () => {
    try {
      setGuardando(true)
      const res = await fetch(`/api/proyectos/${proyectoId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codigoPEP: pep.trim() || null,
          etapa: et.trim() || null,
          areaSeccion: area.trim() || null,
        }),
      })
      if (!res.ok) throw new Error((await res.json()).error || 'No se pudo guardar')
      toast.success('Datos del proyecto actualizados')
      setEditando(false)
      onGuardado()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo guardar')
    } finally {
      setGuardando(false)
    }
  }

  if (!editando) {
    return (
      <Card className={hayProblema ? 'border-amber-200 bg-amber-50' : ''}>
        <CardContent className="py-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2">
                {hayProblema
                  ? <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                  : <Check className="h-4 w-4 shrink-0 text-green-600" />}
                <span className={`text-sm font-medium ${hayProblema ? 'text-amber-900' : ''}`}>
                  {hayProblema ? 'Faltan datos para componer los códigos de Nexa' : 'Datos de Nexa completos'}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
                <Dato etiqueta="PEP" valor={codigoPEP} pista="lo asigna Nexa, ej. I790126035" />
                <Dato etiqueta="Etapa" valor={etapa} pista="FEL1 a FEL3 o E&C" />
                <Dato etiqueta="Área" valor={areaSeccion} pista="4 dígitos, ej. 0240" />
              </div>
              {avisos.map((a, i) => (
                <p key={i} className="text-xs text-amber-800">{a}</p>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={() => setEditando(true)}>
              <Pencil className="mr-1 h-3.5 w-3.5" /> Editar
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="border-blue-200">
      <CardContent className="space-y-3 py-3">
        <p className="text-sm font-medium">Datos que asigna Nexa</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label className="text-xs">Código PEP</Label>
            <Input
              className="h-8 font-mono text-xs"
              value={pep}
              onChange={e => setPep(e.target.value)}
              // Se limpia al salir del campo y no mientras se escribe, para no
              // pelear con quien está tecleando los puntos.
              onBlur={e => setPep(normalizarPepNexa(e.target.value))}
              placeholder="I790126035"
            />
            {/* En los correos el PEP va con puntos y prefijo, y en el código
                del documento va corrido. Sin decirlo, cada quien elige una
                forma distinta y el código sale distinto. */}
            <p className="text-[10px] leading-snug text-muted-foreground">
              Cópialo del asunto del correo: <span className="font-mono">P.I.7901.25.081</span>{' '}
              se guarda como <span className="font-mono font-medium">I790125081</span> — sin puntos
              y con la letra pegada. Se limpia solo al salir del campo.
            </p>
            {pepRaro && (
              <p className="text-[10px] text-amber-600">
                {/^\d+$/.test(pep.trim())
                  ? 'Falta la letra del inicio: es la que Nexa pone según el tipo de proyecto (I en CJM51, L en CJM47).'
                  : 'Nexa usa una letra y nueve dígitos. Se guarda igual, por si este caso es distinto.'}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Etapa</Label>
            {etapaLibre ? (
              <Input className="h-8 text-xs" value={et} onChange={e => setEt(e.target.value)} placeholder="Etapa" />
            ) : (
              <Select
                value={et || undefined}
                onValueChange={v => { if (v === OTRA_ETAPA) { setEtapaLibre(true); setEt('') } else setEt(v) }}
              >
                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                <SelectContent>
                  {ETAPAS_SUGERIDAS.map(x => <SelectItem key={x} value={x}>{x}</SelectItem>)}
                  <SelectItem value={OTRA_ETAPA}>Otra…</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Área / sección</Label>
            {areaLibre ? (
              <Input className="h-8 font-mono text-xs" value={area} onChange={e => setArea(e.target.value)} placeholder="0240" />
            ) : (
              <Select
                value={area || undefined}
                onValueChange={v => { if (v === '__otra__') { setAreaLibre(true); setArea('') } else setArea(v) }}
              >
                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                <SelectContent>
                  {/* Las que Nexa tiene asignadas a GYS en Cajamarquilla. */}
                  {AREAS_NEXA.map(x => <SelectItem key={x} value={x}>{x}</SelectItem>)}
                  <SelectItem value="__otra__">Otra…</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground">
          Cambiar esto no toca los códigos ya emitidos: un documento que salió al cliente
          conserva el código con que salió.
        </p>

        <div className="flex justify-end gap-2">
          <Button
            variant="outline" size="sm" disabled={guardando}
            onClick={() => {
              setPep(codigoPEP ?? ''); setEt(etapa ?? ''); setArea(areaSeccion ?? '')
              setEditando(false)
            }}
          >
            Cancelar
          </Button>
          <Button size="sm" onClick={guardar} disabled={guardando}>
            {guardando && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
            Guardar
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function Dato({ etiqueta, valor, pista }: { etiqueta: string; valor: string | null; pista: string }) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="text-muted-foreground">{etiqueta}</span>
      {valor
        ? <span className="font-mono font-medium">{valor}</span>
        : <span className="italic text-amber-700" title={pista}>falta</span>}
    </span>
  )
}
