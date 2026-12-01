-- Cada día pagado a un tercero queda ligado al ítem (gasto_linea) que lo paga.
--
-- Hasta ahora el día se ligaba solo a la hoja completa: borrar un ítem de un
-- requerimiento de pago a terceros quitaba el renglón pero el día seguía
-- marcado como pagado, y para volver a pagarlo había que eliminar la hoja
-- entera. Con el vínculo al ítem, borrar el ítem borra sus días (cascade) y
-- la ruta de borrado libera las horas liquidadas de esos días.
--
-- Nullable: las filas anteriores se completan con un backfill que empareja
-- cada día con el ítem de su hoja (mismo proyecto y persona en la descripción).
ALTER TABLE "pago_tercero_dia" ADD COLUMN "gastoLineaId" TEXT;

CREATE INDEX "pago_tercero_dia_gastoLineaId_idx" ON "pago_tercero_dia"("gastoLineaId");

ALTER TABLE "pago_tercero_dia"
  ADD CONSTRAINT "pago_tercero_dia_gastoLineaId_fkey"
  FOREIGN KEY ("gastoLineaId") REFERENCES "gasto_linea"("id") ON DELETE CASCADE ON UPDATE CASCADE;
