-- El bucket "documents" sólo permitía PDF/Excel/PNG/JPEG (ver docs-schema.sql).
-- El padrón AGIP se sube como .txt (text/plain) a este mismo bucket desde
-- /portal/comercial/padron-agip, y la subida fallaba con "mime type
-- text/plain is not supported". Se agrega el tipo faltante al bucket ya
-- existente (el INSERT original sólo corre si el bucket no existe todavía).
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
  'text/plain'
]
WHERE id = 'documents';
