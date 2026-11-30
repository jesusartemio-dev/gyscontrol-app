-- El listado de entregables del proyecto: lo que hoy se lleva en Excel con
-- el código de cada documento, su revisión, para cuándo se comprometió y qué
-- respondió el cliente.
CREATE TABLE "proyecto_entregable" (
  "id"              TEXT NOT NULL,
  "proyectoId"      TEXT NOT NULL,
  "tipo"            TEXT NOT NULL,
  "disciplina"      TEXT NOT NULL,
  "correlativo"     TEXT NOT NULL,
  "codigo"          TEXT,
  "revision"        TEXT NOT NULL DEFAULT 'A',
  "titulo"          TEXT NOT NULL,
  "formato"         TEXT,
  "fechaProgramada" TIMESTAMP(3),
  "fechaEmision"    TIMESTAMP(3),
  "transmittal"     TEXT,
  "estadoCliente"   TEXT NOT NULL DEFAULT 'pendiente',
  "fechaRespuesta"  TIMESTAMP(3),
  "observaciones"   TEXT,
  "origenSeccion"   TEXT,
  "orden"           INTEGER NOT NULL DEFAULT 0,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL,

  CONSTRAINT "proyecto_entregable_pkey" PRIMARY KEY ("id")
);

-- Dentro de un proyecto, el correlativo distingue un documento de otro del
-- mismo tipo y disciplina; repetirlo sería emitir dos veces el mismo código.
CREATE UNIQUE INDEX "proyecto_entregable_proyectoId_tipo_disciplina_correlativo_key"
  ON "proyecto_entregable"("proyectoId", "tipo", "disciplina", "correlativo");

CREATE INDEX "proyecto_entregable_proyectoId_estadoCliente_idx"
  ON "proyecto_entregable"("proyectoId", "estadoCliente");

ALTER TABLE "proyecto_entregable"
  ADD CONSTRAINT "proyecto_entregable_proyectoId_fkey"
  FOREIGN KEY ("proyectoId") REFERENCES "proyecto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
