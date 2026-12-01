-- El nombre legal del empleado, separado en apellidos y nombres.
--
-- Hasta ahora el único nombre del sistema era `user.name`, que es la forma
-- corta ("NELSON LLONTOP"): 37 de 38 fichas tienen exactamente dos palabras.
-- Sirve para toda la aplicación, pero los documentos oficiales piden
-- apellidos y nombres completos ("LLONTOP ZAPATA NELSON ENRIQUE") y eso no
-- estaba en ninguna parte: en el correo de ingreso a sala eléctrica de Nexa
-- se escribía a mano cada vez.
--
-- Van en dos columnas y no en una porque del par se deriva la forma corta
-- (primer nombre + primer apellido) y de una sola cadena no: con
-- "MAMANI VELASQUEZ JESUS ARTEMIO" no hay manera de saber si son dos
-- apellidos y dos nombres o un apellido y tres nombres.
--
-- Nullable y sin default: nadie los tiene cargados todavía, y hasta que RRHH
-- los complete el sistema sigue usando `user.name` como respaldo.
ALTER TABLE "empleado"
  ADD COLUMN "apellidos" TEXT,
  ADD COLUMN "nombres" TEXT;
