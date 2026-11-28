-- Días de terceros ya pagados (persona + proyecto + fecha).
--
-- Permite el pago PROVISIONAL a terceros: pagar un día cuya jornada de campo
-- todavía no se cerró/aprobó (se cuenta por el marcaje de asistencia). Cuando
-- esa jornada se apruebe, sus horas salen ya liquidadas con la hoja que pagó
-- el día, y no se vuelven a pagar. Si se borra la hoja, el día vuelve a quedar
-- por pagar (ON DELETE CASCADE).
CREATE TABLE "pago_tercero_dia" (
  "id" TEXT NOT NULL,
  "hojaDeGastosId" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "proyectoId" TEXT NOT NULL,
  "fecha" DATE NOT NULL,
  "provisional" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pago_tercero_dia_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pago_tercero_dia_usuarioId_proyectoId_fecha_key" ON "pago_tercero_dia"("usuarioId", "proyectoId", "fecha");
CREATE INDEX "pago_tercero_dia_hojaDeGastosId_idx" ON "pago_tercero_dia"("hojaDeGastosId");

ALTER TABLE "pago_tercero_dia"
  ADD CONSTRAINT "pago_tercero_dia_hojaDeGastosId_fkey"
  FOREIGN KEY ("hojaDeGastosId") REFERENCES "hoja_de_gastos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
