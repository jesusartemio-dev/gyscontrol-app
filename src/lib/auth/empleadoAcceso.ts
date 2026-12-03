/**
 * Quién puede leer y escribir las fichas de empleado.
 *
 * Las rutas de `/api/empleado`, `/api/cargo` y `/api/departamento` no tenían
 * ningún control: ni sesión. El middleware no cubre `/api` (su matcher excluye
 * ese prefijo), así que `GET /api/empleado` respondía la planilla completa
 * —sueldo, tarifa diaria, DNI, dirección— a cualquiera con el link, logueado o
 * no, y el PUT y el DELETE aceptaban lo mismo. El candado de la pantalla
 * `/rrhh/personal` no servía de nada mientras el dato saliera por ahí.
 *
 * El acceso va en dos niveles porque media aplicación necesita la lista para
 * trabajar —seguridad arma las entregas de EPP, el cronograma asigna recursos—
 * pero ninguna de esas pantallas necesita ver cuánto gana la gente.
 */

import type { Prisma } from '@prisma/client'

/** Ve y edita la ficha entera, sueldos incluidos. Es la gente de RRHH. */
export const ROLES_FICHA_COMPLETA = ['admin', 'gerente', 'rrhh'] as const

/**
 * Ve la ficha sin la parte económica ni los datos de casa. Son los roles que
 * usan la lista de personas para otra cosa: EPP, cronograma, recursos, gastos.
 */
export const ROLES_FICHA_BASICA = [
  ...ROLES_FICHA_COMPLETA,
  'administracion',
  'gestor',
  'coordinador',
  'proyectos',
  'seguridad',
] as const

/**
 * Mantiene los catálogos de cargos y departamentos. Es el grupo que tiene la
 * sección RRHH en el menú, que es quien hoy los edita: no se les quita nada,
 * solo se exige estar dentro del sistema para tocarlos.
 */
export const ROLES_CATALOGO_RRHH = [...ROLES_FICHA_COMPLETA, 'administracion'] as const

/**
 * Lo que se devuelve a quien no es de RRHH. Quedan fuera `sueldoPlanilla`,
 * `sueldoHonorarios`, `asignacionFamiliar`, `emo`, `regimenLaboral`,
 * `tarifaDia`, `monedaTarifa`, `direccion`, `contactoEmergencia`,
 * `telefonoEmergencia` y `observaciones`.
 *
 * El DNI sí entra: el reporte de consumo de EPP que se le manda a Nexa lo pide
 * por columna, y las actas de entrega lo llevan impreso.
 */
export const SELECT_FICHA_BASICA = {
  id: true,
  userId: true,
  cargoId: true,
  departamentoId: true,
  tipoPersonal: true,
  fechaIngreso: true,
  fechaCese: true,
  activo: true,
  apellidos: true,
  nombres: true,
  documentoIdentidad: true,
  cip: true,
  telefono: true,
  modalidadTrabajo: true,
  diasRemoto: true,
  tallaCamisa: true,
  tallaPantalon: true,
  tallaCalzado: true,
  tallaCasco: true,
  createdAt: true,
  updatedAt: true,
  cargo: true,
  departamento: true,
  user: { select: { id: true, name: true, email: true, role: true, image: true } },
} satisfies Prisma.EmpleadoSelect

/** La ficha entera, con las mismas relaciones que ya devolvía la ruta. */
export const INCLUDE_FICHA_COMPLETA = {
  cargo: true,
  departamento: true,
  user: { select: { id: true, name: true, email: true, role: true, image: true } },
  recursoComposiciones: {
    include: {
      recurso: { select: { id: true, nombre: true, tipo: true, costoHora: true } },
    },
  },
} satisfies Prisma.EmpleadoInclude

/**
 * Lo único que un rol sin acceso completo puede escribir en una ficha ajena:
 * las tallas, que es lo que seguridad mantiene desde `/seguridad/empleados`
 * para poder entregar el EPP correcto.
 */
export const CAMPOS_TALLA = ['tallaCamisa', 'tallaPantalon', 'tallaCalzado', 'tallaCasco'] as const
