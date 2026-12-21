-- El padrón AGIP se puede subir ahora también en .rar (el formato por
-- default en el que lo entrega AGIP), que se descomprime del lado del
-- servidor con node-unrar-js (ver app/api/comercial/padron-agip y
-- lib/rar-lite.ts). Falta agregar el mime type al bucket ya existente (el
-- INSERT original en docs-schema.sql sólo corre si el bucket no existe).
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
  'text/plain',
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/x-rar'
]
WHERE id = 'documents';
