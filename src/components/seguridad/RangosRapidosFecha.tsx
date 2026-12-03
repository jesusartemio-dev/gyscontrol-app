'use client'

import { useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { rangosRapidos } from '@/lib/epp/rangosFecha'

interface Props {
  desde: string
  hasta: string
  onChange: (desde: string, hasta: string) => void
}

/**
 * Atajos de rango para las pantallas de EPP, con el mes cerrado adelante.
 * El rango activo queda marcado, así que también sirve para leer de un vistazo
 * qué se está mirando sin descifrar las dos fechas.
 */
export function RangosRapidosFecha({ desde, hasta, onChange }: Props) {
  // Se calculan una vez: si cambiaran a mitad de sesión, el botón marcado
  // saltaría solo al cruzar la medianoche.
  const rangos = useMemo(() => rangosRapidos(), [])

  return (
    <div className="flex flex-wrap items-center gap-1">
      {rangos.map(r => {
        const activo = r.desde === desde && r.hasta === hasta
        return (
          <Button
            key={r.clave}
            type="button"
            size="sm"
            variant={activo ? 'default' : 'outline'}
            className="h-7 text-xs"
            onClick={() => onChange(r.desde, r.hasta)}
          >
            {r.label}
          </Button>
        )
      })}
    </div>
  )
}
