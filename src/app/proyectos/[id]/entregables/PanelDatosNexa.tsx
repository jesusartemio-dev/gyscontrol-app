'use client'

/**
 * Los tres datos que Nexa asigna y sin los cuales no hay código que componer:
 * el PEP, la etapa de ingeniería y el área/sección.
 *
 * Acá solo se muestran. Se editan en «Identificación Documental», en la ficha
 * del proyecto, que es de donde los toman también la matriz, el dossier y los
 * informes. Tener dos formularios sobre los mismos cuatro campos era una
 * invitación a que cada uno dijera una cosa distinta.
 *
 * El panel sigue viviendo acá porque este es el sitio donde uno se entera de
 * que faltan: es al ver un código a medio componer cuando se nota.
 */
import Link from 'next/link'
import { AlertCircle, Check, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { describirAreaNexa } from '@/lib/documentos/estandarDocumental'

interface Props {
  proyectoId: string
  codigoPEP: string | null
  etapa: string | null
  areaSeccion: string | null
  faltantes: string[]
  avisos: string[]
}

export default function PanelDatosNexa({
  proyectoId, codigoPEP, etapa, areaSeccion, faltantes, avisos,
}: Props) {
  const hayProblema = faltantes.length > 0 || avisos.length > 0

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
            {/* El número solo no dice dónde se trabaja, y es lo que va impreso
                en cada código del proyecto. */}
            {describirAreaNexa(areaSeccion) && (
              <p className="text-[11px] text-muted-foreground">{describirAreaNexa(areaSeccion)}</p>
            )}
            {avisos.map((a, i) => (
              <p key={i} className="text-xs text-amber-800">{a}</p>
            ))}
          </div>
          <Link href={`/proyectos/${proyectoId}#identificacion-documental`}>
            <Button variant="outline" size="sm">
              <Pencil className="mr-1 h-3.5 w-3.5" /> Editar en el proyecto
            </Button>
          </Link>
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
