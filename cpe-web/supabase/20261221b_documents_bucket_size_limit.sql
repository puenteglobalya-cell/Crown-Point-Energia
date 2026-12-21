-- El padrón AGIP real pesa ~136MB sin comprimir; el bucket "documents"
-- tenía un límite de 50MB (52428800 bytes), heredado de cuando el bucket
-- solo servía PDFs/Excels/imágenes. Se sube a 200MB para dejar margen de
-- crecimiento sin tener que volver a tocar esto por un tiempo.
UPDATE storage.buckets
SET file_size_limit = 209715200
WHERE id = 'documents';
