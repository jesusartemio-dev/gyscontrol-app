'use client'

import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import {
  Home, ChevronRight, Loader2, AlertTriangle, Camera, FileWarning, ClipboardCheck, ShieldAlert, EyeOff, Eye, ArrowUp, ArrowDown, ArrowUpDown,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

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


/** Celda de conteo: el 0 se ve como "nada que ver", no como un número más. */
type ClaveOrden =
  | 'codigo' | 'nombre' | 'jornadas' | 'conAsistencia' | 'evidencias' | 'vacias'
  | 'sinEvidencia' | 'sinSeguridad' | 'registros' | 'fotos' | 'cobertura' | 'horas'

/** Cabecera que ordena al tocarla. La flecha solo sale en la columna activa,
 *  para que se vea de un vistazo por dónde está ordenada la tabla. */
function Cabecera({
  clave, ancho, derecha = true, activa, asc, onClick, children,
}: {
  clave: ClaveOrden
  ancho: string
  derecha?: boolean
  activa: ClaveOrden
  asc: boolean
  onClick: (c: ClaveOrden) => void
  children: React.ReactNode
}) {
  const esActiva = clave === activa
  return (
    <TableHead className={`text-xs ${ancho} ${derecha ? 'text-right' : ''}`}>
      <button
        type="button"
        onClick={() => onClick(clave)}
        className={`inline-flex items-center gap-0.5 hover:text-foreground ${esActiva ? 'font-semibold text-foreground' : ''} ${derecha ? 'flex-row-reverse' : ''}`}
      >
        {esActiva
          ? (asc ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)
          : <ArrowUpDown className="h-3 w-3 opacity-30" />}
        {children}
      </button>
    </TableHead>
  )
}

/** Una cifra del resumen, en una línea. Va dentro de la franja, no de una tarjeta:
 *  cuatro tarjetas empujaban la tabla fuera de la pantalla. */
function Cifra({
  icono: Icono, etiqueta, valor, pie, color,
}: {
  icono: LucideIcon
  etiqueta: string
  valor: string | number
  pie: string
  color: string
}) {
  return (
    <div className="flex items-center gap-2 px-3 py-2">
      <Icono className={`h-4 w-4 shrink-0 ${color || 'text-muted-foreground'}`} />
      <div className="min-w-0">
        <div className="flex items-baseline gap-1.5">
          <span className={`text-lg font-bold font-mono leading-none ${color}`}>{valor}</span>
          <span className="text-[11px] text-muted-foreground truncate">{etiqueta}</span>
        </div>
        <p className="text-[10px] text-muted-foreground truncate">{pie}</p>
      </div>
    </div>
  )
}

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

  // Por defecto, el que más días de campo tiene: es el que más evidencia debería
  // haber dejado. La API ya lo entrega así.
  const [orden, setOrden] = useState<ClaveOrden>('jornadas')
  const [asc, setAsc] = useState(false)

  function ordenarPor(clave: ClaveOrden) {
    if (clave === orden) { setAsc(!asc); return }
    setOrden(clave)
    // El código y el nombre se leen de la A a la Z; los números, de mayor a menor.
    setAsc(clave === 'codigo' || clave === 'nombre')
  }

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

  const proyectos = useMemo(() => {
    const visibles = (data?.proyectos ?? []).filter(p => !ocultos.includes(p.proyectoId))
    const signo = asc ? 1 : -1
    return visibles.sort((a, b) => {
      if (orden === 'codigo') return signo * a.codigo.localeCompare(b.codigo, 'es', { numeric: true })
      if (orden === 'nombre') return signo * a.nombre.localeCompare(b.nombre, 'es')
      // Un proyecto sin días de obra no tiene cobertura; va al final en ambos sentidos.
      if (orden === 'cobertura') {
        if (a.cobertura == null) return 1
        if (b.cobertura == null) return -1
        return signo * (a.cobertura - b.cobertura)
      }
      return signo * ((a[orden] as number) - (b[orden] as number))
    })
  }, [data, ocultos, orden, asc])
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
          {/* Una sola franja: lo que se viene a mirar es la tabla.
              Card trae py-6 propio, por eso va py-0 explícito. */}
          <Card className="py-0">
            <CardContent className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 p-0">
              <Cifra
                icono={ClipboardCheck}
                etiqueta="Días documentados"
                valor={resumen.cobertura == null ? '—' : `${resumen.cobertura}%`}
                pie={`${resumen.diasDocumentados} de ${resumen.dias} días de obra`}
                color={colorCobertura(resumen.cobertura)}
              />
              <Cifra
                icono={FileWarning}
                etiqueta="Evidencias vacías"
                valor={resumen.vacias}
                pie={`de ${resumen.evidencias} · nadie puso nada dentro`}
                color={resumen.vacias > 0 ? 'text-amber-600' : ''}
              />
              <Cifra
                icono={ShieldAlert}
                etiqueta="Jornadas sin evidencia"
                valor={resumen.sinEvidencia}
                pie={`${resumen.sinSeguridad} sin la de seguridad`}
                color={resumen.sinEvidencia > 0 ? 'text-red-600' : ''}
              />
              <Cifra
                icono={Camera}
                etiqueta="Registros y fotos"
                valor={resumen.registros}
                pie={`${resumen.fotos} fotos · ${resumen.cerradas} cerradas`}
                color="text-blue-600"
              />
            </CardContent>
          </Card>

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
                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-muted-foreground">
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>Fuera de la vista — toca el código para devolverlo:</span>
                  {ocultosVisibles.map((p) => (
                    <button
                      key={p.proyectoId}
                      type="button"
                      title={`Volver a mostrar ${p.codigo}`}
                      onClick={() => guardarOcultos(ocultos.filter(id => id !== p.proyectoId))}
                      className="inline-flex items-center gap-1 rounded-full border border-dashed px-2 py-0.5 font-mono text-[11px] hover:bg-muted hover:text-foreground"
                    >
                      <Eye className="h-3 w-3" />
                      {p.codigo}
                    </button>
                  ))}
                  {ocultosVisibles.length > 1 && (
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-xs"
                      onClick={() => guardarOcultos([])}
                    >
                      Mostrar todos
                    </Button>
                  )}
                </div>
              )}
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto max-h-[36rem]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs pl-4 w-56">
                        <span className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => ordenarPor('codigo')}
                            className={`inline-flex items-center gap-0.5 hover:text-foreground ${orden === 'codigo' ? 'font-semibold text-foreground' : ''}`}
                          >
                            {orden === 'codigo'
                              ? (asc ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)
                              : <ArrowUpDown className="h-3 w-3 opacity-30" />}
                            Código
                          </button>
                          <button
                            type="button"
                            onClick={() => ordenarPor('nombre')}
                            className={`inline-flex items-center gap-0.5 hover:text-foreground ${orden === 'nombre' ? 'font-semibold text-foreground' : ''}`}
                          >
                            {orden === 'nombre'
                              ? (asc ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)
                              : <ArrowUpDown className="h-3 w-3 opacity-30" />}
                            Nombre
                          </button>
                        </span>
                      </TableHead>
                      {([
                        ['jornadas', 'w-24', 'Jornadas'],
                        ['conAsistencia', 'w-28', 'c/Asistencia'],
                        ['evidencias', 'w-24', 'Evidencias'],
                        ['vacias', 'w-20', 'Vacías'],
                        ['sinEvidencia', 'w-28', 'Sin evidencia'],
                        ['sinSeguridad', 'w-24', 'Sin seg.'],
                        ['registros', 'w-20', 'Reg.'],
                        ['fotos', 'w-20', 'Fotos'],
                        ['cobertura', 'w-28', 'Documentado'],
                        ['horas', 'w-24', 'HH'],
                      ] as [ClaveOrden, string, string][]).map(([clave, ancho, etiqueta]) => (
                        <Cabecera
                          key={clave}
                          clave={clave}
                          ancho={ancho}
                          activa={orden}
                          asc={asc}
                          onClick={ordenarPor}
                        >
                          {etiqueta}
                        </Cabecera>
                      ))}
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
