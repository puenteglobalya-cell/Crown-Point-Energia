// Extrae el .txt del padrón AGIP cuando viene comprimido en .rar (formato en
// el que lo entrega AGIP por default). A diferencia de zip, RAR no es un
// formato simple de leer a mano -- se usa node-unrar-js (el unrar oficial de
// RarLab compilado a WASM por Emscripten, sin binarios nativos) para
// descomprimirlo del lado del servidor.
import { createExtractorFromData } from 'node-unrar-js'

export async function extraerTxtDeRar(buffer: ArrayBuffer): Promise<Buffer> {
  const extractor = await createExtractorFromData({ data: buffer })
  const { files } = extractor.extract()

  let elegido: { nombre: string; datos: Uint8Array } | null = null
  for (const f of files) {
    if (f.fileHeader.flags.directory || !f.extraction) continue
    if (!elegido || /\.txt$/i.test(f.fileHeader.name)) {
      elegido = { nombre: f.fileHeader.name, datos: f.extraction }
    }
    if (/\.txt$/i.test(f.fileHeader.name)) break
  }

  if (!elegido) throw new Error('El .rar no tiene ningún archivo adentro.')
  return Buffer.from(elegido.datos)
}
