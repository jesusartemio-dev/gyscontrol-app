'use client'

import React, { useState, useEffect, useMemo } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Plus, Trash2, DollarSign, Loader2, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  getTarifasCampo,
  createTarifaCampo,
  updateTarifaCampo,
  deleteTarifaCampo,
  updateAlmuerzoCliente,
  type TarifaCampoPersonal,
} from '@/lib/services/tarifaCampo'
import { getClientes } from '@/lib/services/cliente'
import { getUsuarios, type Usuario } from '@/lib/services/usuario'
import type { Cliente } from '@/types/modelos'

// En la cabecera basta "NEXA" o "QROMA": nombreCorto si está cargado, si no la primera palabra.
function nombreCortoCliente(c: Cliente) {
  return c.nombreCorto?.trim() || c.nombre.trim().split(/\s+/)[0]
}

export default function TarifasCampoPage() {
  const [tarifas, setTarifas] = useState<TarifaCampoPersonal[]>([])
  const [clientes, setClientes] = useState<Cliente[]>([])
  const [usuarios, setUsuarios] = useState<Usuario[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [clienteFiltro, setClienteFiltro] = useState<string>('all')
  const [searchTerm, setSearchTerm] = useState('')

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<TarifaCampoPersonal | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<TarifaCampoPersonal | null>(null)

  const [clienteId, setClienteId] = useState('')
  const [userId, setUserId] = useState('')
  const [costoMovilidad, setCostoMovilidad] = useState('')

  // Almuerzo: uno solo por cliente (el pasaje es por persona).
  const [almuerzoCliente, setAlmuerzoCliente] = useState<Cliente | null>(null)
  const [almuerzoValor, setAlmuerzoValor] = useState('')

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    try {
      setLoading(true)
      const [tarifasData, clientesData, usuariosData] = await Promise.all([
        getTarifasCampo(),
        getClientes(),
        getUsuarios(),
      ])
      setTarifas(tarifasData)
      setClientes(clientesData)
      setUsuarios(usuariosData)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al cargar tarifas de campo')
    } finally {
      setLoading(false)
    }
  }

  // Matriz: una fila por persona y una columna de pasaje por cliente con tarifas.
  const columnas = useMemo(() => {
    const ids = new Set(tarifas.map(t => t.clienteId))
    if (clienteFiltro !== 'all') ids.add(clienteFiltro)
    return clientes
      .filter(c => ids.has(c.id) && (clienteFiltro === 'all' || c.id === clienteFiltro))
      .sort((a, b) => a.nombre.localeCompare(b.nombre))
  }, [tarifas, clientes, clienteFiltro])

  const filas = useMemo(() => {
    const porPersona = new Map<string, { usuario: TarifaCampoPersonal['usuario']; porCliente: Map<string, TarifaCampoPersonal> }>()
    for (const t of tarifas) {
      if (!porPersona.has(t.userId)) porPersona.set(t.userId, { usuario: t.usuario, porCliente: new Map() })
      porPersona.get(t.userId)!.porCliente.set(t.clienteId, t)
    }
    let result = [...porPersona.values()]
    if (clienteFiltro !== 'all') result = result.filter(f => f.porCliente.has(clienteFiltro))
    if (searchTerm) {
      const term = searchTerm.toLowerCase()
      result = result.filter(
        f => f.usuario.name?.toLowerCase().includes(term) || f.usuario.email.toLowerCase().includes(term)
      )
    }
    return result.sort((a, b) => (a.usuario.name || a.usuario.email).localeCompare(b.usuario.name || b.usuario.email))
  }, [tarifas, clienteFiltro, searchTerm])

  const openCreateFor = (cId: string, uId: string) => {
    setEditing(null)
    setClienteId(cId)
    setUserId(uId)
    setCostoMovilidad('')
    setShowForm(true)
  }

  const handleReactivar = async () => {
    if (!editing) return
    try {
      setSaving(true)
      await updateTarifaCampo(editing.id, { activo: true })
      toast.success('Tarifa reactivada')
      setShowForm(false)
      resetForm()
      loadData()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al reactivar')
    } finally {
      setSaving(false)
    }
  }

  const resetForm = () => {
    setClienteId(clienteFiltro !== 'all' ? clienteFiltro : '')
    setUserId('')
    setCostoMovilidad('')
    setEditing(null)
  }

  const openCreate = () => {
    resetForm()
    setShowForm(true)
  }

  const openEdit = (item: TarifaCampoPersonal) => {
    setEditing(item)
    setClienteId(item.clienteId)
    setUserId(item.userId)
    setCostoMovilidad(String(item.costoMovilidad))
    setShowForm(true)
  }

  const handleSave = async () => {
    if (!editing && (!clienteId || !userId)) {
      toast.error('Selecciona cliente y persona')
      return
    }
    const existente = !editing && tarifas.find(t => t.clienteId === clienteId && t.userId === userId)
    if (existente) {
      toast.info('Esa persona ya tiene tarifa en ese cliente: edítala')
      openEdit(existente)
      return
    }
    const movilidad = Number(costoMovilidad)
    if (costoMovilidad === '' || !Number.isFinite(movilidad) || movilidad < 0) {
      toast.error('El pasaje debe ser un número mayor o igual a 0')
      return
    }
    try {
      setSaving(true)
      if (editing) {
        await updateTarifaCampo(editing.id, { costoMovilidad: movilidad })
        toast.success('Tarifa actualizada')
      } else {
        // El almuerzo de la tarifa ya no se usa; se guarda el del cliente para no dejar un 0 engañoso.
        const almuerzo = clientes.find(c => c.id === clienteId)?.costoAlmuerzoCampo ?? 0
        await createTarifaCampo({ clienteId, userId, costoAlmuerzo: almuerzo, costoMovilidad: movilidad })
        toast.success('Tarifa creada')
      }
      setShowForm(false)
      resetForm()
      loadData()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al guardar')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await deleteTarifaCampo(deleteTarget.id)
      toast.success('Tarifa desactivada')
      setDeleteTarget(null)
      loadData()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al desactivar')
    }
  }

  const openAlmuerzo = (c: Cliente) => {
    setAlmuerzoCliente(c)
    setAlmuerzoValor(c.costoAlmuerzoCampo != null ? String(c.costoAlmuerzoCampo) : '')
  }

  const handleSaveAlmuerzo = async () => {
    if (!almuerzoCliente) return
    const valor = almuerzoValor.trim() === '' ? null : Number(almuerzoValor)
    if (valor !== null && (!Number.isFinite(valor) || valor < 0)) {
      toast.error('El almuerzo debe ser un número mayor o igual a 0')
      return
    }
    try {
      setSaving(true)
      await updateAlmuerzoCliente(almuerzoCliente.id, valor)
      toast.success(`Almuerzo de ${nombreCortoCliente(almuerzoCliente)} actualizado`)
      setAlmuerzoCliente(null)
      loadData()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al guardar el almuerzo')
    } finally {
      setSaving(false)
    }
  }

  const activos = tarifas.filter(t => t.activo).length

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <DollarSign className="h-5 w-5 text-emerald-600" />
            Tarifas de Campo
          </h1>
          <p className="text-sm text-muted-foreground">
            Almuerzo por cliente y pasaje (ida y vuelta) por persona — se usa para prellenar el
            &quot;Requerimiento del día&quot; en Gastos. {new Set(tarifas.map(t => t.userId)).size} personas ·{' '}
            {tarifas.length} tarifas · {activos} activas
          </p>
        </div>
        <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700">
          <Plus className="h-4 w-4 mr-1" />
          Agregar persona
        </Button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar persona..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="pl-8 h-9"
          />
          {searchTerm && (
            <button onClick={() => setSearchTerm('')} className="absolute right-2 top-2.5">
              <X className="h-4 w-4 text-muted-foreground" />
            </button>
          )}
        </div>
        <Select value={clienteFiltro} onValueChange={setClienteFiltro}>
          <SelectTrigger className="w-[220px] h-9">
            <SelectValue placeholder="Cliente" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los clientes</SelectItem>
            {clientes.map(c => (
              <SelectItem key={c.id} value={c.id}>{c.nombre}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card className="w-fit max-w-full overflow-hidden">
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : filas.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No se encontraron tarifas de campo
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table className="text-sm w-auto">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="h-auto py-1.5 align-bottom w-56 sticky left-0 bg-background">Persona</TableHead>
                    {columnas.map(c => (
                      <TableHead key={c.id} title={c.nombre} className="h-auto py-1.5 w-28 text-right border-l align-bottom">
                        <div className="font-semibold text-foreground">{nombreCortoCliente(c)}</div>
                        <button
                          onClick={() => openAlmuerzo(c)}
                          className={`text-[11px] font-normal hover:underline ${c.costoAlmuerzoCampo == null ? 'text-amber-600' : 'text-emerald-700'}`}
                          title="Almuerzo por persona y día en este cliente — clic para editar"
                        >
                          {c.costoAlmuerzoCampo == null ? 'almuerzo sin definir' : `almuerzo ${c.costoAlmuerzoCampo.toFixed(2)}`}
                        </button>
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filas.map(f => (
                    <TableRow key={f.usuario.id} className="group">
                      <TableCell className="py-1 font-medium whitespace-nowrap sticky left-0 bg-background">
                        {f.usuario.name || f.usuario.email}
                      </TableCell>
                      {columnas.map(c => {
                        const t = f.porCliente.get(c.id)
                        if (!t) {
                          return (
                            <TableCell key={c.id} className="py-1 text-right border-l">
                              <button
                                onClick={() => openCreateFor(c.id, f.usuario.id)}
                                className="text-xs text-muted-foreground/40 hover:text-emerald-600 group-hover:text-muted-foreground"
                                title={`Agregar pasaje en ${c.nombre}`}
                              >
                                <Plus className="inline h-3.5 w-3.5" />
                              </button>
                            </TableCell>
                          )
                        }
                        const inactiva = !t.activo
                        return (
                          <TableCell
                            key={c.id}
                            onClick={() => openEdit(t)}
                            title={inactiva ? 'Tarifa inactiva — clic para ver o reactivar' : 'Clic para editar'}
                            className={`py-1 px-3 text-right tabular-nums border-l cursor-pointer hover:bg-emerald-50 ${inactiva ? 'text-muted-foreground line-through' : ''}`}
                          >
                            {t.costoMovilidad.toFixed(2)}
                          </TableCell>
                        )
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="px-3 py-2 text-xs text-muted-foreground border-t">
                S/ · pasaje ida y vuelta · clic para editar · tachado = inactiva
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={showForm} onOpenChange={(open) => { if (!open) { setShowForm(false); resetForm() } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-emerald-600" />
              {editing ? 'Editar Tarifa' : 'Agregar Persona'}
            </DialogTitle>
            <DialogDescription>
              {editing
                ? 'Modifica el pasaje de esta persona. El almuerzo se define por cliente.'
                : 'Configura el pasaje de una persona en un cliente. El almuerzo se define por cliente.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            {!editing && (
              <>
                <div className="space-y-1.5">
                  <Label>Cliente <span className="text-red-500">*</span></Label>
                  <Select value={clienteId} onValueChange={setClienteId} disabled={saving}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona un cliente" />
                    </SelectTrigger>
                    <SelectContent>
                      {clientes.map(c => (
                        <SelectItem key={c.id} value={c.id}>{c.nombre}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Persona <span className="text-red-500">*</span></Label>
                  <Select value={userId} onValueChange={setUserId} disabled={saving}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona una persona" />
                    </SelectTrigger>
                    <SelectContent>
                      {usuarios.map(u => (
                        <SelectItem key={u.id} value={u.id}>{u.name || u.email}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
            {editing && (
              <div className="rounded-md bg-muted px-3 py-2 text-sm">
                <div className="font-medium">{editing.usuario.name || editing.usuario.email}</div>
                <div className="text-muted-foreground">{editing.cliente.nombre}</div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Pasaje, ida y vuelta (S/) <span className="text-red-500">*</span></Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={costoMovilidad}
                onChange={(e) => setCostoMovilidad(e.target.value)}
                placeholder="0.00"
                disabled={saving}
              />
            </div>
          </div>
          <DialogFooter className="pt-2 sm:justify-between gap-2">
            {editing ? (
              editing.activo ? (
                <Button
                  variant="ghost"
                  className="text-red-600 hover:text-red-700 hover:bg-red-50"
                  onClick={() => { setDeleteTarget(editing); setShowForm(false) }}
                  disabled={saving}
                >
                  <Trash2 className="h-4 w-4 mr-1" />
                  Desactivar
                </Button>
              ) : (
                <Button variant="ghost" onClick={handleReactivar} disabled={saving}>
                  Reactivar
                </Button>
              )
            ) : <span />}
            <div className="flex gap-2">
            <Button variant="outline" onClick={() => { setShowForm(false); resetForm() }} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700">
              {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              {editing ? 'Guardar' : 'Crear'}
            </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!almuerzoCliente} onOpenChange={(open) => { if (!open) setAlmuerzoCliente(null) }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Almuerzo en {almuerzoCliente ? nombreCortoCliente(almuerzoCliente) : ''}</DialogTitle>
            <DialogDescription>
              Monto por persona y día. Es el mismo para todos en este cliente y se suma por cada persona
              de la jornada en el requerimiento del día.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 pt-2">
            <Label>Almuerzo (S/)</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={almuerzoValor}
              onChange={(e) => setAlmuerzoValor(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSaveAlmuerzo() }}
              placeholder="0.00"
              disabled={saving}
              autoFocus
            />
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setAlmuerzoCliente(null)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={handleSaveAlmuerzo} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700">
              {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desactivar Tarifa</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Desactivar la tarifa de &quot;{deleteTarget?.usuario.name || deleteTarget?.usuario.email}&quot; para{' '}
              &quot;{deleteTarget?.cliente.nombre}&quot;? Ya no se usará para prellenar nuevos requerimientos del día,
              pero se conserva para trazabilidad de los ya creados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700 text-white">
              Desactivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
