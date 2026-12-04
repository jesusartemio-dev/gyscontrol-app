import { puedeEscribirEvidencia, puedeLeerEvidencia } from '@/lib/services/evidenciaAvance'

describe('quién puede escribir en una evidencia técnica', () => {
  it('el personal de campo escribe mientras la evidencia esté abierta', () => {
    expect(puedeEscribirEvidencia(['proyectos'], 'abierta')).toBe(true)
    expect(puedeEscribirEvidencia(['coordinador'], 'abierta')).toBe(true)
  })

  it('con la evidencia cerrada el personal de campo ya no escribe', () => {
    expect(puedeEscribirEvidencia(['proyectos'], 'cerrada')).toBe(false)
  })

  it('admin, gerente y gestor escriben aunque esté cerrada', () => {
    for (const rol of ['admin', 'gerente', 'gestor']) {
      expect(puedeEscribirEvidencia([rol], 'cerrada')).toBe(true)
    }
  })

  it('seguridad consulta pero no captura evidencia técnica', () => {
    expect(puedeLeerEvidencia(['seguridad'])).toBe(true)
    expect(puedeEscribirEvidencia(['seguridad'], 'abierta')).toBe(false)
  })

  it('un rol ajeno al módulo no entra ni a leer', () => {
    expect(puedeLeerEvidencia(['comercial'])).toBe(false)
    expect(puedeEscribirEvidencia(['comercial'], 'abierta')).toBe(false)
  })

  it('sin roles no se escribe', () => {
    expect(puedeEscribirEvidencia(undefined, 'abierta')).toBe(false)
    expect(puedeEscribirEvidencia([], 'abierta')).toBe(false)
  })

  it('vale cualquiera de los roles del usuario, no solo el principal', () => {
    expect(puedeEscribirEvidencia(['administracion', 'proyectos'], 'abierta')).toBe(true)
  })
})
