-- Quien abre la asistencia ya no tiene que estar en la zona: si lo exigimos, la
-- cuadrilla que llega temprano no puede marcar hasta que aparezca el supervisor.
-- Null en estas columnas significa "se abrió a distancia".
ALTER TABLE "jornada_asistencia" ALTER COLUMN "latitudInicio" DROP NOT NULL;
ALTER TABLE "jornada_asistencia" ALTER COLUMN "longitudInicio" DROP NOT NULL;
