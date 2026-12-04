/**
 * Quién puede armar ítems de pedido desde una foto o un Excel.
 *
 * Es la MISMA lista que ya habilita «+ Item de Catálogo» y «+ Item libre» en el
 * detalle del pedido: leer la lista con IA no es un permiso nuevo, es la misma
 * acción —agregar ítems a un pedido— escrita más rápido. Centralizada acá para
 * que la pantalla y las dos rutas no se desincronicen.
 */
export const ROLES_ITEM_PEDIDO = [
  'admin',
  'gerente',
  'logistico',
  'coordinador_logistico',
  'gestor',
  'coordinador',
  'proyectos',
] as const
