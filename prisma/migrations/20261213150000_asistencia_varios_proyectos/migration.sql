-- Una asistencia puede cubrir varios proyectos del mismo día.
--
-- `jornada_asistencia` es única por (supervisor, ubicación, fecha) y su enlace a la
-- jornada de trabajo era 1:1. Resultado: cuando la misma cuadrilla tocaba dos
-- proyectos en la misma planta el mismo día, el segundo no cabía — su jornada se
-- cargaba a mano, sin asistencia y sin evidencias, y las horas se SUMABAN en vez de
-- repartirse (26-nov-2026 en CJM51: tres personas con 21.5 h en un día).
--
-- `registroHorasCampoId` en jornada_asistencia se mantiene: es la jornada principal,
-- la del proyecto con el que se abrió la asistencia. Esta columna es la relación
-- completa, una fila por proyecto del día.
ALTER TABLE "registro_horas_campo" ADD COLUMN "asistenciaId" TEXT;

CREATE INDEX "registro_horas_campo_asistenciaId_idx" ON "registro_horas_campo"("asistenciaId");

ALTER TABLE "registro_horas_campo"
  ADD CONSTRAINT "registro_horas_campo_asistenciaId_fkey"
  FOREIGN KEY ("asistenciaId") REFERENCES "jornada_asistencia"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: lo que ya estaba enlazado por el 1:1 pasa a estarlo también por aquí,
-- así la lista de evidencias y los reportes leen una sola relación.
UPDATE "registro_horas_campo" rhc
SET "asistenciaId" = ja."id"
FROM "jornada_asistencia" ja
WHERE ja."registroHorasCampoId" = rhc."id";
