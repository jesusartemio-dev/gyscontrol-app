'use client'

import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import {
  Home, ChevronRight, Loader2, AlertTriangle, Camera, FileWarning, ClipboardCheck, ShieldAlert, EyeOff,
} from 'lucide-react'

interface ProyectoFila {
  proyectoId: string
  codigo: string
  nombre: string
  estado: string
  jornadas: number
  conAsistencia: number
  evidencias: number
  sinEvidencia: number
  sinSeguridad: number
  vacias: number
  conRegistros: number
  cerradas: number
  registros: number
  fotos: number
  horas: number
  dias: number
  diasDocumentados: number
  cobertura: number | null
}

interface Respuesta {
  meses: number
  soloActivos: boolean
  desde: string | null
  hasta: string
  resumen: Omit<ProyectoFila, 'proyectoId' | 'codigo' | 'nombre' | 'estado'> & { proyectos: number }
  proyectos: ProyectoFila[]
}

function colorCobertura(c: number | null): string {
  if (c == null) return 'text-muted-foreground'
  if (c >= 80) return 'text-emerald-600'
  if (c >= 50) return 'text-amber-600'
  return 'text-red-600'
}

function fondoCobertura(c: number | null): string {
  if (c == null) return ''
  if (c >= 80) return 'bg-emerald-50'
  if (c >= 50) return 'bg-amber-50'
  return 'bg-red-50'
}

/** Celda de conteo: el 0 se ve como "nada que ver", no como un número más. */
function Conteo({ n, malo = false }: { n: number; malo?: boolean }) {
  if (n === 0) return <span className="text-muted-foreground">—</span>
  return <span className={malo ? 'font-semibold text-red-600' : 'font-mono'}>{n}</span>
}

/** Proyectos que el usuario decidió no ver. Se guardan por navegador: es una
 *  preferencia de lectura del reporte, no un dato del proyecto. */
const CLAVE_OCULTOS = 'cobertura-evidencias:ocultos'

export default function CoberturaEvidenciasPage() {
  const [meses, setMeses] = useState('6')
  const [estado, setEstado] = useState('activos')
  const [ocultos, setOcultos] = useState<string[]>([])

  useEffect(() => {
    try {
      const guardado = localStorage.getItem(CLAVE_OCULTOS)
      if (guardado) setOcultos(JSON.parse(guardado) as string[])
    } catch {
      // localStorage bloqueado o JSON corrupto: se empieza sin nada oculto.
    }
  }, [])

  function guardarOcultos(ids: string[]) {
    setOcultos(ids)
    try {
      localStorage.setItem(CLAVE_OCULTOS, JSON.stringify(ids))
    } catch {
      // Sin persistencia, el filtro vale solo para esta sesión.
    }
  }

  // El provider global cachea 10 min, así que ir y volver entre periodos o entre
  // activos/todos no vuelve a pegarle a la base.
  const { data, isPending: loading, error } = useQuery<Respuesta>({
    queryKey: ['cobertura-evidencias', meses, estado],
    queryFn: async () => {
      const r = await fetch(`/api/gestion/cobertura-evidencias?meses=${meses}&estado=${estado}`)
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Error ${r.status}`)
      return r.json()
    },
  })

  const proyectos = useMemo(
    () => (data?.proyectos ?? []).filter(p => !ocultos.includes(p.proyectoId)),
    [data, ocultos],
  )
  const ocultosVisibles = (data?.proyectos ?? []).filter(p => ocultos.includes(p.proyectoId))

  // El resumen se recalcula sobre lo que queda a la vista. Si no, ocultar una fila
  // dejaría las tarjetas contando proyectos que ya no se ven.
  const resumen = useMemo(() => {
    const suma = (f: (p: ProyectoFila) => number) => proyectos.reduce((s, p) => s + f(p), 0)
    const dias = suma(p => p.dias)
    const diasDocumentados = suma(p => p.diasDocumentados)
    return {
      jornadas: suma(p => p.jornadas),
      evidencias: suma(p => p.evidencias),
      sinEvidencia: suma(p => p.sinEvidencia),
      sinSeguridad: suma(p => p.sinSeguridad),
      vacias: suma(p => p.vacias),
      cerradas: suma(p => p.cerradas),
      registros: suma(p => p.registros),
      fotos: suma(p => p.fotos),
      dias,
      diasDocumentados,
      cobertura: dias > 0 ? Math.round((diasDocumentados / dias) * 100) : null,
    }
  }, [proyectos])

  return (
    <div className="p-4 space-y-4">
      <nav className="flex items-center gap-1 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground transition-colors"><Home className="h-3.5 w-3.5" /></Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link href="/gestion" className="hover:text-foreground transition-colors">Gestión</Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link href="/gestion/reportes" className="hover:text-foreground transition-colors">Reportes</Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-foreground font-medium">Cobertura de evidencias</span>
      </nav>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Cobertura de evidencias</h1>
          <p className="text-sm text-muted-foreground">
            Qué tan respaldado está el trabajo de campo. No mide avance ni horas: mide si lo
            que se hizo en obra quedó documentado.
          </p>
        </div>
        <div className="flex gap-2">
          <Select value={estado} onValueChange={setEstado}>
            <SelectTrigger className="w-[170px] text-xs h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="activos" className="text-xs">Solo proyectos activos</SelectItem>
              <SelectItem value="todos" className="text-xs">Todos, con cerrados</SelectItem>
            </SelectContent>
          </Select>
          <Select value={meses} onValueChange={setMeses}>
            <SelectTrigger className="w-[170px] text-xs h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="3" className="text-xs">Últimos 3 meses</SelectItem>
              <SelectItem value="6" className="text-xs">Últimos 6 meses</SelectItem>
              <SelectItem value="12" className="text-xs">Último año</SelectItem>
              <SelectItem value="0" className="text-xs">Todo el histórico</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {error && !loading && (
        <Card><CardContent className="p-8 text-center">
          <AlertTriangle className="h-8 w-8 text-red-400 mx-auto mb-2" />
          <p className="text-sm text-red-600">{error.message || 'Error al cargar'}</p>
        </CardContent></Card>
      )}

      {data && !loading && (
        <>
          {/* Tarjetas compactas: lo que se viene a mirar es la tabla. */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <Card className={fondoCobertura(resumen.cobertura)}>
              <CardContent className="p-3">
                <div className="flex items-center gap-1.5">
                  <ClipboardCheck className={`h-3.5 w-3.5 ${colorCobertura(resumen.cobertura)}`} />
                  <span className="text-[11px] text-muted-foreground">Días documentados</span>
                </div>
                <p className={`text-xl font-bold font-mono leading-tight ${colorCobertura(resumen.cobertura)}`}>
                  {resumen.cobertura == null ? '—' : `${resumen.cobertura}%`}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {resumen.diasDocumentados} de {resumen.dias} días de obra
                </p>
              </CardContent>
            </Card>

            <Card className={resumen.vacias > 0 ? 'bg-amber-50' : ''}>
              <CardContent className="p-3">
                <div className="flex items-center gap-1.5">
                  <FileWarning className={`h-3.5 w-3.5 ${resumen.vacias > 0 ? 'text-amber-600' : 'text-muted-foreground'}`} />
                  <span className="text-[11px] text-muted-foreground">Evidencias vacías</span>
                </div>
                <p className={`text-xl font-bold font-mono leading-tight ${resumen.vacias > 0 ? 'text-amber-700' : ''}`}>
                  {resumen.vacias}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  de {resumen.evidencias} · nadie puso nada dentro
                </p>
              </CardContent>
            </Card>

            <Card className={resumen.sinEvidencia > 0 ? 'bg-red-50' : ''}>
              <CardContent className="p-3">
                <div className="flex items-center gap-1.5">
                  <ShieldAlert className={`h-3.5 w-3.5 ${resumen.sinEvidencia > 0 ? 'text-red-600' : 'text-muted-foreground'}`} />
                  <span className="text-[11px] text-muted-foreground">Jornadas sin evidencia</span>
                </div>
                <p className={`text-xl font-bold font-mono leading-tight ${resumen.sinEvidencia > 0 ? 'text-red-700' : ''}`}>
                  {resumen.sinEvidencia}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {resumen.sinSeguridad} sin la de seguridad
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-3">
                <div className="flex items-center gap-1.5">
                  <Camera className="h-3.5 w-3.5 text-blue-500" />
                  <span className="text-[11px] text-muted-foreground">Registros y fotos</span>
                </div>
                <p className="text-xl font-bold font-mono leading-tight">{resumen.registros}</p>
                <p className="text-[10px] text-muted-foreground">
                  {resumen.fotos} fotos · {resumen.cerradas} cerradas
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4" />
                Proyecto por proyecto
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                <span className="font-medium">Jornadas</span> = días de trabajo de campo registrados.{' '}
                <span className="font-medium">c/Asistencia</span> = los que cuelgan de una asistencia
                (la gente marcó). <span className="font-medium">Vacías</span> = evidencias sin nada
                dentro. <span className="font-medium">Sin evidencia</span> = la jornada existe pero su
                evidencia no llegó a crearse.
                {data.desde && (
                  <> Desde el <span className="font-mono">{data.desde}</span>.</>
                )}
                {!data.soloActivos && <> Incluye proyectos cerrados y cancelados.</>}
              </p>
              {ocultosVisibles.length > 0 && (
                <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-1 pt-1">
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>
                    {ocultosVisibles.length} proyecto{ocultosVisibles.length === 1 ? '' : 's'} fuera de
                    la vista: <span className="font-mono">{ocultosVisibles.map(p => p.codigo).join(', ')}</span>
                  </span>
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-xs"
                    onClick={() => guardarOcultos([])}
                  >
                    Mostrar todos
                  </Button>
                </p>
              )}
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto max-h-[36rem]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs pl-4 w-56">Proyecto</TableHead>
                      <TableHead className="text-xs text-right w-24">Jornadas</TableHead>
                      <TableHead className="text-xs text-right w-28">c/Asistencia</TableHead>
                      <TableHead className="text-xs text-right w-24">Evidencias</TableHead>
                      <TableHead className="text-xs text-right w-20">Vacías</TableHead>
                      <TableHead className="text-xs text-right w-28">Sin evidencia</TableHead>
                      <TableHead className="text-xs text-right w-24">Sin seg.</TableHead>
                      <TableHead className="text-xs text-right w-20">Reg.</TableHead>
                      <TableHead className="text-xs text-right w-20">Fotos</TableHead>
                      <TableHead className="text-xs text-right w-28">Documentado</TableHead>
                      <TableHead className="text-xs text-right w-24">HH</TableHead>
                      <TableHead className="w-10 pr-2" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {proyectos.map((p) => (
                      <TableRow key={p.proyectoId} className="text-xs">
                        <TableCell className="pl-4 py-1.5">
                          <Link
                            href={`/proyectos/evidencias?proyectoId=${p.proyectoId}`}
                            className="font-mono font-medium hover:underline"
                          >
                            {p.codigo}
                          </Link>
                          <span className="block max-w-[13rem] truncate text-[10px] text-muted-foreground">
                            {p.nombre}
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-mono">{p.jornadas}</TableCell>
                        <TableCell className="text-right">
                          <span className={p.conAsistencia < p.jornadas ? 'text-amber-600' : 'font-mono'}>
                            {p.conAsistencia}
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-mono">{p.evidencias}</TableCell>
                        <TableCell className="text-right"><Conteo n={p.vacias} malo /></TableCell>
                        <TableCell className="text-right"><Conteo n={p.sinEvidencia} malo /></TableCell>
                        <TableCell className="text-right"><Conteo n={p.sinSeguridad} /></TableCell>
                        <TableCell className="text-right"><Conteo n={p.registros} /></TableCell>
                        <TableCell className="text-right"><Conteo n={p.fotos} /></TableCell>
                        <TableCell className="text-right">
                          <span className={`font-mono font-semibold ${colorCobertura(p.cobertura)}`}>
                            {p.cobertura == null ? '—' : `${p.cobertura}%`}
                          </span>
                          <span className="block text-[10px] text-muted-foreground">
                            {p.diasDocumentados}/{p.dias} días
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-mono">{p.horas}</TableCell>
                        <TableCell className="pr-2 text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-foreground"
                            title={`Quitar ${p.codigo} de la vista`}
                            onClick={() => guardarOcultos([...ocultos, p.proyectoId])}
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {proyectos.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={12} className="py-10 text-center text-sm text-muted-foreground">
                          {ocultosVisibles.length > 0
                            ? 'Quitaste de la vista todos los proyectos que había.'
                            : 'No hay trabajo de campo registrado con estos filtros.'}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
