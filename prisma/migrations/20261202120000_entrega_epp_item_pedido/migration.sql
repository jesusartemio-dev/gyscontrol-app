-- Cada unidad entregada queda ligada al ítem de pedido que la compró.
--
-- Durante 2026 las entregas de EPP nunca se registraron, pero las compras sí:
-- 234 ítems de pedido con 523 unidades, y en dos de cada tres el SSOMA escribió
-- el nombre de la persona en el propio detalle. Ese histórico se carga
-- asignándole un dueño a cada unidad comprada, y para eso hace falta saber qué
-- unidades de un ítem ya tienen dueño: sin el vínculo, un ítem de 7 guantes no
-- se puede repartir entre varias personas sin riesgo de asignarlo dos veces.
--
-- Sirve además para lo que el esquema ya decía que quería: la trazabilidad
-- pedido -> OC -> stock -> entrega (ver el comentario de
-- pedido_equipo_item.catalogoEppId).
--
-- Nullable y ON DELETE SET NULL: las entregas que se registren de aquí en
-- adelante por el flujo normal (almacén -> persona) no vienen de un pedido, y
-- borrar un pedido no debe borrar la constancia de que alguien recibió su EPP.
ALTER TABLE "entrega_epp_item" ADD COLUMN "pedidoEquipoItemId" TEXT;

CREATE INDEX "entrega_epp_item_pedidoEquipoItemId_idx" ON "entrega_epp_item"("pedidoEquipoItemId");

ALTER TABLE "entrega_epp_item"
  ADD CONSTRAINT "entrega_epp_item_pedidoEquipoItemId_fkey"
  FOREIGN KEY ("pedidoEquipoItemId") REFERENCES "pedido_equipo_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- El EPP del histórico nunca pasó por el almacén en el sistema: se compró y se
-- entregó directo en campo. Por eso la entrega retroactiva no mueve stock, y
-- esta marca distingue esas filas de las que sí descontaron del almacén, para
-- que el cuadre de inventario no las cuente dos veces.
ALTER TABLE "entrega_epp_item" ADD COLUMN "sinMovimientoStock" BOOLEAN NOT NULL DEFAULT false;
