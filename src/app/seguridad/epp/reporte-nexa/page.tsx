'use client'

/**
 * El reporte de consumo de EPP que se le envía a Nexa, en sus once columnas y
 * su orden. Lo que se ve en pantalla es exactamente lo que baja el Excel.
 *
 * Lo que está incompleto se marca en ámbar en vez de salir en blanco: es más
 * barato verlo acá que que lo devuelva el cliente. Casi siempre es el DNI o los
 * apellidos y nombres, que se cargan una vez en la ficha de RRHH y quedan.
 */

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { RangosRapidosFecha } from '@/components/seguridad/RangosRapidosFecha'
import { diaIso } from '@/lib/epp/rangosFecha'
import { AlertTriangle, ArrowLeft, Download, FileSpreadsheet, Loader2, Package } from 'lucide-react'
import { toast } from 'sonner'

interface Fila {
  cantidad: number
  importeML: number | null
  moneda: string
  dni: string
  nombreTrabajador: string
  puestoTrabajo: string
  eppEntregado: string
  tipoEpp: string
  subTipoEpp: string
  areaNexa: string
  empresa: string
  _fecha: string
  _entrega: string
  _imputacion: string
  _faltantes: string[]
}

interface Respuesta {
  filas: Fila[]
  resumen: {
    filas: number; unidades: number
    importePEN: number; importeUSD: number; incompletas: number
  }
}

const monto = (n: number | null, m: string) =>
  n == null ? '—' : `${m === 'USD' ? 'US$' : 'S/'} ${n.toFixed(2)}`

export default function ReporteNexaPage() {
  const hoy = new Date()
  const [desde, setDesde] = useState(diaIso(new Date(hoy.getFullYear(), 0, 1)))
  const [hasta, setHasta] = useState(diaIso(hoy))

  // Juntas en un solo render: si no, el atajo pediría el reporte dos veces,
  // una de ellas con el rango a medio cambiar.
  const fijarRango = (d: string, h: string) => { setDesde(d); setHasta(h) }
  const [data, setData] = useState<Respuesta | null>(null)
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    const cargar = async () => {
      setCargando(true)
      try {
        const res = await fetch(`/api/seguridad/epp/reporte-consumo?desde=${desde}&hasta=${hasta}`)
        if (!res.ok) throw new Error((await res.json()).error)
        setData(await res.json())
      } catch (e: any) {
        toast.error(e?.message || 'No se pudo cargar el reporte')
      } finally {
        setCargando(false)
      }
    }
    cargar()
  }, [desde, hasta])

  const faltaPorTipo = useMemo(() => {
    const cuenta = new Map<string, number>()
    for (const f of data?.filas ?? []) {
      for (const x of f._faltantes) cuenta.set(x, (cuenta.get(x) ?? 0) + 1)
    }
    return [...cuenta.entries()].sort((a, b) => b[1] - a[1])
  }, [data])

  return (
    <div className="container mx-auto max-w-[1400px] space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/seguridad"><Button variant="ghost" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <div className="flex-1">
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" /> Consumo de EPP — formato Nexa
          </h1>
          <p className="text-sm text-muted-foreground">
            Una fila por EPP entregado, en las once columnas del formato del cliente.
          </p>
        </div>
        <Link href="/seguridad/epp/asignar">
          <Button variant="outline" size="sm">
            <Package className="mr-1.5 h-4 w-4" /> Asignar EPP comprado
          </Button>
        </Link>
        <a href={`/api/seguridad/epp/reporte-consumo?desde=${desde}&hasta=${hasta}&formato=xlsx`}>
          <Button size="sm" disabled={!data?.filas.length}>
            <Download className="mr-1.5 h-4 w-4" /> Descargar Excel
          </Button>
        </a>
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
              <Badge variant="secondary">{data.resumen.filas} filas</Badge>
              <Badge variant="secondary">{data.resumen.unidades} unidades</Badge>
              {data.resumen.importePEN > 0 && <Badge variant="secondary">S/ {data.resumen.importePEN.toFixed(2)}</Badge>}
              {data.resumen.importeUSD > 0 && <Badge variant="secondary">US$ {data.resumen.importeUSD.toFixed(2)}</Badge>}
              {data.resumen.incompletas > 0 && (
                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                  {data.resumen.incompletas} incompletas
                </Badge>
              )}
            </div>
          )}
          </div>
        </CardContent>
      </Card>

      {faltaPorTipo.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-xs text-amber-900">
            <span className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="h-4 w-4" /> Antes de enviarlo falta:
            </span>
            {faltaPorTipo.map(([que, n]) => (
              <span key={que}>{n} {n === 1 ? 'fila sin' : 'filas sin'} {que}</span>
            ))}
            <Link href="/rrhh/personal" className="underline">cargar DNI y nombres en RRHH</Link>
          </CardContent>
        </Card>
      )}

      {cargando ? (
        <div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : !data?.filas.length ? (
        <Card><CardContent className="space-y-2 p-8 text-center text-sm text-muted-foreground">
          <p>No hay EPP entregado registrado en este rango.</p>
          <p className="text-xs">
            El EPP comprado que todavía no tiene dueño se asigna en{' '}
            <Link href="/seguridad/epp/asignar" className="underline">Asignar EPP comprado</Link>.
          </p>
        </CardContent></Card>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow className="text-[10px]">
                  <TableHead className="text-right">Cantidad</TableHead>
                  <TableHead className="text-right">Importe ML</TableHead>
                  <TableHead>Moneda</TableHead>
                  <TableHead>DNI DEL PERSONAL</TableHead>
                  <TableHead>NOMBRE DE TRABAJADOR</TableHead>
                  <TableHead>PUESTO DE TRABAJO</TableHead>
                  <TableHead>EPP ENTREGADO</TableHead>
                  <TableHead>TIPO</TableHead>
                  <TableHead>SUB TIPO DE EPP</TableHead>
                  <TableHead>AREA NEXA</TableHead>
                  <TableHead>EMPRESA</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.filas.map((f, i) => (
                  <TableRow
                    key={`${f._entrega}-${i}`}
                    className={f._faltantes.length ? 'bg-amber-50/60' : undefined}
                    title={f._faltantes.length ? `Falta: ${f._faltantes.join(', ')}` : undefined}
                  >
                    <TableCell className="text-right text-xs">{f.cantidad}</TableCell>
                    <TableCell className="text-right font-mono text-xs">{monto(f.importeML, f.moneda)}</TableCell>
                    <TableCell className="text-xs">{f.moneda}</TableCell>
                    <TableCell className={`font-mono text-xs ${f.dni ? '' : 'text-amber-700'}`}>
                      {f.dni || 'falta'}
                    </TableCell>
                    <TableCell className="text-xs">{f.nombreTrabajador}</TableCell>
                    <TableCell className="text-xs">{f.puestoTrabajo || <span className="text-amber-700">falta</span>}</TableCell>
                    <TableCell className="text-xs">{f.eppEntregado}</TableCell>
                    <TableCell className="text-xs">{f.tipoEpp}</TableCell>
                    <TableCell className="text-xs">{f.subTipoEpp}</TableCell>
                    <TableCell className="text-xs">{f.areaNexa || <span className="text-amber-700">falta</span>}</TableCell>
                    <TableCell className="text-xs">{f.empresa}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
