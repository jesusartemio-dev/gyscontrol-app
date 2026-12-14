'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  Home, ChevronRight, Loader2, AlertTriangle, Camera, FileWarning, ClipboardCheck, ShieldAlert,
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

export default function CoberturaEvidenciasPage() {
  const [meses, setMeses] = useState('6')
  const [estado, setEstado] = useState('activos')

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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Card className={fondoCobertura(data.resumen.cobertura)}>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-1">
                  <ClipboardCheck className={`h-4 w-4 ${colorCobertura(data.resumen.cobertura)}`} />
                  <span className="text-xs text-muted-foreground">Días documentados</span>
                </div>
                <p className={`text-2xl font-bold font-mono ${colorCobertura(data.resumen.cobertura)}`}>
                  {data.resumen.cobertura == null ? '—' : `${data.resumen.cobertura}%`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {data.resumen.diasDocumentados} de {data.resumen.dias} días de obra con al menos
                  un registro. Cada proyecto cuenta sus días por separado.
                </p>
              </CardContent>
            </Card>

            <Card className={data.resumen.vacias > 0 ? 'bg-amber-50' : ''}>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-1">
                  <FileWarning className={`h-4 w-4 ${data.resumen.vacias > 0 ? 'text-amber-600' : 'text-muted-foreground'}`} />
                  <span className="text-xs text-muted-foreground">Evidencias vacías</span>
                </div>
                <p className={`text-2xl font-bold font-mono ${data.resumen.vacias > 0 ? 'text-amber-700' : ''}`}>
                  {data.resumen.vacias}
                </p>
                <p className="text-xs text-muted-foreground">
                  La evidencia existe y nadie puso nada dentro. De {data.resumen.evidencias} en total.
                </p>
              </CardContent>
            </Card>

            <Card className={data.resumen.sinEvidencia > 0 ? 'bg-red-50' : ''}>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-1">
                  <ShieldAlert className={`h-4 w-4 ${data.resumen.sinEvidencia > 0 ? 'text-red-600' : 'text-muted-foreground'}`} />
                  <span className="text-xs text-muted-foreground">Jornadas sin evidencia</span>
                </div>
                <p className={`text-2xl font-bold font-mono ${data.resumen.sinEvidencia > 0 ? 'text-red-700' : ''}`}>
                  {data.resumen.sinEvidencia}
                </p>
                <p className="text-xs text-muted-foreground">
                  Ni siquiera nació. {data.resumen.sinSeguridad} jornadas sin la de seguridad.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-1">
                  <Camera className="h-4 w-4 text-blue-500" />
                  <span className="text-xs text-muted-foreground">Registros y fotos</span>
                </div>
                <p className="text-2xl font-bold font-mono">{data.resumen.registros}</p>
                <p className="text-xs text-muted-foreground">
                  {data.resumen.fotos} fotos · {data.resumen.cerradas} evidencias cerradas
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
                      <TableHead className="text-xs text-right w-24 pr-4">HH</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.proyectos.map((p) => (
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
                        <TableCell className="text-right font-mono pr-4">{p.horas}</TableCell>
                      </TableRow>
                    ))}
                    {data.proyectos.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={11} className="py-10 text-center text-sm text-muted-foreground">
                          No hay trabajo de campo registrado con estos filtros.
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
