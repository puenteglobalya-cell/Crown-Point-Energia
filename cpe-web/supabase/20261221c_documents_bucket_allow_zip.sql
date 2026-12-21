-- El padrón AGIP ahora se puede subir comprimido (.zip, tal cual se baja de
-- AGIP) para no pegar contra los límites de tamaño de subida -- se
-- descomprime recién del lado del servidor (ver app/api/comercial/padron-agip
-- y lib/zip-lite.ts). Falta agregar el mime type al bucket ya existente (el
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
  'application/x-zip-compressed'
]
WHERE id = 'documents';
