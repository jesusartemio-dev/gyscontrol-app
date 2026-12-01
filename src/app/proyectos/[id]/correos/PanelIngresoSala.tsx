'use client'

/**
 * Lo que hay que llenar para pedir el ingreso del personal a una sala
 * eléctrica: la actividad y la tabla de quiénes entran.
 *
 * El personal se marca del organigrama del proyecto y todas las celdas
 * quedan editables, porque la base no tiene lo que Nexa pide tal cual:
 * `User.name` es la forma corta («NELSON LLONTOP») y la tabla quiere
 * apellidos y nombres completos, y más de la mitad del personal no tiene el
 * DNI cargado. Lo que falte se escribe acá y el aviso de arriba dice cuánto
 * falta, en vez de dejar que el correo salga con huecos.
 */
import Link from 'next/link'
import { Plus, Trash2, TriangleAlert, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { DatosIngresoSala, PersonaIngreso } from '@/lib/documentos/correoIngresoSala'
import type { PersonaProyecto } from '@/lib/services/correoProyecto'

interface Props {
  datos: DatosIngresoSala
  onCambio: (datos: DatosIngresoSala) => void
  personalProyecto: PersonaProyecto[]
}

export default function PanelIngresoSala({ datos, onCambio, personalProyecto }: Props) {
  const set = <K extends keyof DatosIngresoSala>(campo: K, valor: DatosIngresoSala[K]) =>
    onCambio({ ...datos, [campo]: valor })

  const setPersona = (i: number, campo: keyof PersonaIngreso, valor: string) =>
    set('personal', datos.personal.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)))

  const marcada = (p: PersonaProyecto) => datos.personal.some(x => x.nombre === p.nombreOficial)

  const alternar = (p: PersonaProyecto) => {
    if (marcada(p)) {
      set('personal', datos.personal.filter(x => x.nombre !== p.nombreOficial))
      return
    }
    set('personal', [
      ...datos.personal,
      { empresa: p.empresa, dni: p.dni ?? '', nombre: p.nombreOficial, cargo: p.cargo },
    ])
  }

  const sinDni = datos.personal.filter(p => !p.dni.trim()).length
  const sinNombreLegal = personalProyecto.filter(p => marcada(p) && !p.tieneNombreLegal).length

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          La actividad
        </h2>
        <div className="grid gap-2 rounded-lg border p-2.5 sm:grid-cols-2">
          <Campo
            etiqueta="Sala eléctrica" ancho
            valor={datos.sala} onCambio={v => set('sala', v)}
            placeholder="MCC-CDC-01 (primer piso)"
            ayuda="Va en el asunto del correo"
          />
          <Campo
            etiqueta="Grupo de salas"
            valor={datos.grupoSalas} onCambio={v => set('grupoSalas', v)}
            placeholder="MCC40"
            ayuda="Como se nombra en el saludo: «Salas MCC40»"
          />
          <Campo etiqueta="Sección" valor={datos.seccion} onCambio={v => set('seccion', v)} placeholder="Sección 40" />
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-[10px]">Actividad</Label>
            <Textarea
              className="text-xs" rows={2}
              value={datos.actividad}
              onChange={e => set('actividad', e.target.value)}
              placeholder="Instalación y conexión de cubículo para electrobomba descolmatado"
            />
          </div>
          <Campo etiqueta="Fechas" valor={datos.fechas} onCambio={v => set('fechas', v)} placeholder="26/11/26" />
          <Campo etiqueta="Horario" valor={datos.horario} onCambio={v => set('horario', v)} placeholder="Turno A" />
          <Campo etiqueta="Hora solicitada" valor={datos.horaSolicitada} onCambio={v => set('horaSolicitada', v)} placeholder="9:00 am" />
          <Campo etiqueta="Contratista" valor={datos.contratista} onCambio={v => set('contratista', v)} />
          <Campo
            etiqueta="Supervisor (GYS)" valor={datos.supervisor} onCambio={v => set('supervisor', v)}
            placeholder="LLONTOP ZAPATA NELSON ENRIQUE"
          />
          <Campo
            etiqueta="Responsable (Nexa)" valor={datos.responsableNexa} onCambio={v => set('responsableNexa', v)}
            placeholder="Rosario Romero"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <Users className="h-3.5 w-3.5" /> Personal que entra
          {datos.personal.length > 0 && <span className="font-normal">({datos.personal.length})</span>}
        </h2>

        {personalProyecto.length === 0 ? (
          <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
            Este proyecto no tiene organigrama cargado, así que no hay de dónde sacar al personal.
            Se puede agregar a mano con «Agregar persona».
          </p>
        ) : (
          <div className="flex flex-wrap gap-1 rounded-lg border p-2">
            {personalProyecto.map(p => (
              <button
                key={p.userId}
                type="button"
                onClick={() => alternar(p)}
                className={`rounded-full border px-2 py-0.5 text-[10px] ${
                  marcada(p)
                    ? 'border-sky-300 bg-sky-50 text-sky-700'
                    : 'text-muted-foreground hover:bg-muted'
                }`}
                title={[
                  p.cargo,
                  p.dni ? `DNI ${p.dni}` : 'sin DNI cargado',
                  p.tieneNombreLegal ? p.nombreOficial : 'sin apellidos y nombres en RRHH',
                ].join(' · ')}
              >
                {p.nombre}
                {(!p.dni || !p.tieneNombreLegal) && <span className="ml-1 text-amber-600">·</span>}
              </button>
            ))}
          </div>
        )}

        {datos.personal.length > 0 && (
          <div className="space-y-1 rounded-lg border p-2">
            {/* La cabecera es la de Nexa, con las mismas cuatro columnas. */}
            <div className="grid grid-cols-[1fr_80px_1.4fr_1fr_28px] gap-1 text-[9px] font-semibold uppercase text-muted-foreground">
              <span>Empresa</span><span>N° DNI</span><span>Apellidos y nombres</span><span>Cargo</span><span />
            </div>
            {datos.personal.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_80px_1.4fr_1fr_28px] items-center gap-1">
                <Input className="h-7 text-[11px]" value={p.empresa} onChange={e => setPersona(i, 'empresa', e.target.value)} />
                <Input
                  className={`h-7 font-mono text-[11px] ${!p.dni.trim() ? 'border-amber-300 bg-amber-50' : ''}`}
                  value={p.dni} onChange={e => setPersona(i, 'dni', e.target.value)} placeholder="DNI"
                />
                <Input className="h-7 text-[11px]" value={p.nombre} onChange={e => setPersona(i, 'nombre', e.target.value)} />
                <Input className="h-7 text-[11px]" value={p.cargo} onChange={e => setPersona(i, 'cargo', e.target.value)} />
                <Button
                  variant="ghost" size="sm" className="h-7 w-7 p-0"
                  onClick={() => set('personal', datos.personal.filter((_, j) => j !== i))}
                >
                  <Trash2 className="h-3 w-3 text-red-500" />
                </Button>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline" size="sm" className="h-7 text-xs"
            onClick={() => set('personal', [
              ...datos.personal,
              { empresa: datos.contratista.replace(/\s+SAC$/i, ''), dni: '', nombre: '', cargo: '' },
            ])}
          >
            <Plus className="mr-1 h-3 w-3" /> Agregar persona
          </Button>
          {/* Nexa no autoriza el ingreso sin DNI, así que es mejor que falte
              acá y no en el correo ya enviado. */}
          {sinDni > 0 && (
            <span className="flex items-center gap-1 text-[10px] text-amber-700">
              <TriangleAlert className="h-3 w-3" />
              {sinDni === 1 ? 'Falta un DNI' : `Faltan ${sinDni} DNI`} — complétalo o Nexa no autoriza el ingreso
            </span>
          )}
          {/* Si en RRHH no están los apellidos y nombres, lo que se precargó
              es el nombre corto. Se puede corregir acá, pero mejor cargarlo
              una vez en la ficha que reescribirlo en cada correo. */}
          {sinNombreLegal > 0 && (
            <span className="flex items-center gap-1 text-[10px] text-amber-700">
              <TriangleAlert className="h-3 w-3" />
              {sinNombreLegal === 1
                ? 'Uno va con el nombre corto'
                : `${sinNombreLegal} van con el nombre corto`}
              {' — '}
              <Link href="/rrhh/personal" className="underline">
                cárgale apellidos y nombres en RRHH
              </Link>
            </span>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-xs">Controles a seguir</Label>
        <Textarea
          className="text-xs" rows={5}
          value={datos.controles.join('\n')}
          onChange={e => set('controles', e.target.value.split('\n'))}
        />
        <p className="text-[10px] text-muted-foreground">
          Una línea por control. Vienen los de siempre para una sala eléctrica de Nexa.
        </p>
      </div>
    </div>
  )
}

function Campo({ etiqueta, valor, onCambio, placeholder, ayuda, ancho }: {
  etiqueta: string
  valor: string
  onCambio: (v: string) => void
  placeholder?: string
  ayuda?: string
  ancho?: boolean
}) {
  return (
    <div className={`space-y-1 ${ancho ? 'sm:col-span-1' : ''}`}>
      <Label className="text-[10px]">{etiqueta}</Label>
      <Input
        className="h-7 text-xs"
        value={valor}
        onChange={e => onCambio(e.target.value)}
        placeholder={placeholder}
      />
      {ayuda && <p className="text-[9px] leading-tight text-muted-foreground">{ayuda}</p>}
    </div>
  )
}
