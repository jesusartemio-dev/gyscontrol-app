'use client'

import { useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { rangosRapidos } from '@/lib/utils/rangosFecha'

interface Props {
  desde: string
  hasta: string
  onChange: (desde: string, hasta: string) => void
  /** Agrega «Esta semana» y «Semana pasada». Para lo que se revisa semanalmente. */
  semanas?: boolean
  /**
   * Agrega «Todo», que deja las dos fechas vacías y quita el filtro: toda la
   * historia del proyecto. Solo donde la consulta sepa qué hacer sin fechas —
   * una pantalla que siempre las manda devolvería un rango inválido.
   */
  todo?: boolean
}

/**
 * Atajos de rango para los filtros de fecha, con los periodos cerrados por su
 * nombre. El rango activo queda marcado, así que también sirve para leer de un
 * vistazo qué se está mirando sin descifrar las dos fechas.
 */
export function RangosRapidosFecha({
  desde, hasta, onChange, semanas = false, todo = false,
}: Props) {
  // Se calculan una vez: si cambiaran a mitad de sesión, el botón marcado
  // saltaría solo al cruzar la medianoche.
  const rangos = useMemo(() => rangosRapidos(new Date(), { semanas }), [semanas])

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
      {todo && (
        // Al final y no al principio: es la salida de emergencia cuando lo que
        // se busca no cayó en ningún periodo, no el punto de partida.
        <Button
          type="button"
          size="sm"
          variant={!desde && !hasta ? 'default' : 'outline'}
          className="h-7 text-xs"
          onClick={() => onChange('', '')}
          title="Sin filtro de fechas: toda la historia"
        >
          Todo
        </Button>
      )}
    </div>
  )
}
