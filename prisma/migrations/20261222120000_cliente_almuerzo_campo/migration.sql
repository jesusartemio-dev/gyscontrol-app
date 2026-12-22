-- El almuerzo de campo es uno solo por cliente (NEXA S/15, QROMA S/13); el pasaje
-- sigue siendo por persona en tarifa_campo_personal. Null = no configurado.
ALTER TABLE "cliente" ADD COLUMN "costoAlmuerzoCampo" DOUBLE PRECISION;

-- Se llena con el almuerzo más repetido entre las tarifas activas de cada cliente.
UPDATE "cliente" c
SET "costoAlmuerzoCampo" = (
  SELECT t."costoAlmuerzo"
  FROM "tarifa_campo_personal" t
  WHERE t."clienteId" = c."id" AND t."activo" = true
  GROUP BY t."costoAlmuerzo"
  ORDER BY COUNT(*) DESC, t."costoAlmuerzo" DESC
  LIMIT 1
)
WHERE EXISTS (
  SELECT 1 FROM "tarifa_campo_personal" t WHERE t."clienteId" = c."id" AND t."activo" = true
);
