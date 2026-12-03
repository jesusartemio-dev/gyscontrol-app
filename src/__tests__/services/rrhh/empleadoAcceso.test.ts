import {
  CAMPOS_TALLA, INCLUDE_FICHA_COMPLETA, ROLES_CATALOGO_RRHH, ROLES_FICHA_BASICA,
  ROLES_FICHA_COMPLETA, SELECT_FICHA_BASICA,
} from '@/lib/auth/empleadoAcceso'
import { tieneRol } from '@/lib/auth/roles'

/** Lo que no puede salir de `/api/empleado` para quien no es de RRHH. */
const SENSIBLES = [
  'sueldoPlanilla', 'sueldoHonorarios', 'asignacionFamiliar', 'emo', 'regimenLaboral',
  'tarifaDia', 'monedaTarifa', 'direccion', 'contactoEmergencia', 'telefonoEmergencia',
  'observaciones',
]

describe('el acceso a las fichas de empleado', () => {
  it('la ficha básica no lleva sueldos, tarifas ni datos de casa', () => {
    for (const campo of SENSIBLES) {
      expect(SELECT_FICHA_BASICA).not.toHaveProperty(campo)
    }
  })

  it('la ficha básica sí lleva lo que el EPP necesita', () => {
    // El reporte de Nexa pide el DNI por columna y la entrega va por tallas.
    for (const campo of ['documentoIdentidad', 'apellidos', 'nombres', ...CAMPOS_TALLA]) {
      expect(SELECT_FICHA_BASICA).toHaveProperty(campo, true)
    }
    expect(SELECT_FICHA_BASICA.user.select).toHaveProperty('name', true)
  })

  it('la ficha completa trae las relaciones que usa RRHH', () => {
    expect(INCLUDE_FICHA_COMPLETA).toHaveProperty('cargo', true)
    expect(INCLUDE_FICHA_COMPLETA).toHaveProperty('recursoComposiciones')
  })

  it('rrhh ve la ficha completa; seguridad y proyectos no', () => {
    expect(tieneRol({ role: 'rrhh' }, ROLES_FICHA_COMPLETA)).toBe(true)
    expect(tieneRol({ role: 'seguridad' }, ROLES_FICHA_COMPLETA)).toBe(false)
    expect(tieneRol({ role: 'proyectos' }, ROLES_FICHA_COMPLETA)).toBe(false)
    expect(tieneRol({ role: 'administracion' }, ROLES_FICHA_COMPLETA)).toBe(false)
  })

  it('administracion con rrhh de rol extra sí ve la ficha completa', () => {
    // Es el caso real de EDYM y LISBETH: el permiso es la unión de los roles.
    expect(tieneRol({ role: 'administracion', rolesExtra: ['rrhh'] }, ROLES_FICHA_COMPLETA)).toBe(true)
  })

  it('seguridad ve la lista básica, un colaborador no', () => {
    expect(tieneRol({ role: 'seguridad' }, ROLES_FICHA_BASICA)).toBe(true)
    expect(tieneRol({ role: 'colaborador' }, ROLES_FICHA_BASICA)).toBe(false)
    expect(tieneRol({ role: 'terceros' }, ROLES_FICHA_BASICA)).toBe(false)
    expect(tieneRol({ role: 'comercial' }, ROLES_FICHA_BASICA)).toBe(false)
  })

  it('los catálogos de cargos y departamentos los mantiene también administración', () => {
    expect(tieneRol({ role: 'administracion' }, ROLES_CATALOGO_RRHH)).toBe(true)
    expect(tieneRol({ role: 'seguridad' }, ROLES_CATALOGO_RRHH)).toBe(false)
  })

  it('sin sesión no hay rol que valga', () => {
    expect(tieneRol(null, ROLES_FICHA_BASICA)).toBe(false)
    expect(tieneRol(undefined, ROLES_FICHA_COMPLETA)).toBe(false)
  })
})
