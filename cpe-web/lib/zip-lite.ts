// Lector mínimo de .zip, sin librerías externas, para extraer el .txt que
// trae adentro el padrón AGIP. El .zip viaja comprimido tal cual desde el
// navegador hasta Storage -- así el archivo que efectivamente se sube pesa
// una fracción del padrón real (texto repetitivo, comprime muy bien) y no
// pega contra los límites de tamaño de subida. La descompresión se hace acá,
// del lado del servidor, con node:zlib (ver app/api/comercial/padron-agip) --
// este módulo es server-only, no se importa desde ningún componente cliente.
//
// Soporta los dos métodos de compresión de un zip estándar: 0 (sin
// comprimir) y 8 (deflate). Si el zip usa ZIP64 (>4GB o más de 65535
// archivos, que no es el caso de un padrón de unas pocas decenas de MB) o un
// método de compresión distinto, tira un error pidiendo extraerlo a mano --
// no hace falta cubrir esos casos para este uso.

import { inflateRawSync } from 'node:zlib'

const EOCD_SIG = 0x06054b50
const CD_SIG = 0x02014b50
const LOCAL_SIG = 0x04034b50

function buscarEocd(buf: DataView): number {
  // El EOCD está al final del archivo; lo único que puede separarlo del
  // final exacto es el comentario (variable, hasta 64KB), así que se busca
  // desde atrás hacia adelante.
  const limite = Math.max(0, buf.byteLength - 22 - 65535)
  for (let i = buf.byteLength - 22; i >= limite; i--) {
    if (buf.getUint32(i, true) === EOCD_SIG) return i
  }
  throw new Error('No se encontró el fin del archivo zip (end of central directory) -- ¿es un .zip válido?')
}

interface EntradaZip {
  nombre: string
  metodo: number
  offsetLocal: number
  tamComprimido: number
}

function listarEntradas(buf: DataView): EntradaZip[] {
  const eocd = buscarEocd(buf)
  const totalEntradas = buf.getUint16(eocd + 10, true)
  const offsetCdInicial = buf.getUint32(eocd + 16, true)
  if (offsetCdInicial === 0xffffffff || totalEntradas === 0xffff) {
    throw new Error('Este zip usa ZIP64, no está soportado -- extraelo a mano y subí el .txt.')
  }

  const entradas: EntradaZip[] = []
  const decoder = new TextDecoder('utf-8')
  let offsetCd = offsetCdInicial
  for (let i = 0; i < totalEntradas; i++) {
    if (buf.getUint32(offsetCd, true) !== CD_SIG) {
      throw new Error('Archivo zip corrupto o con un formato inesperado -- extraelo a mano y subí el .txt.')
    }
    const metodo = buf.getUint16(offsetCd + 10, true)
    const tamComprimido = buf.getUint32(offsetCd + 20, true)
    const largoNombre = buf.getUint16(offsetCd + 28, true)
    const largoExtra = buf.getUint16(offsetCd + 30, true)
    const largoComentario = buf.getUint16(offsetCd + 32, true)
    const offsetLocal = buf.getUint32(offsetCd + 42, true)
    const nombreBytes = new Uint8Array(buf.buffer, buf.byteOffset + offsetCd + 46, largoNombre)
    entradas.push({ nombre: decoder.decode(nombreBytes), metodo, offsetLocal, tamComprimido })
    offsetCd += 46 + largoNombre + largoExtra + largoComentario
  }
  return entradas
}

// Extrae y descomprime el primer .txt que encuentre dentro del zip (o el
// primer archivo a secas, si ninguno termina en .txt).
export function extraerTxtDeZip(buffer: ArrayBuffer): Buffer {
  const buf = new DataView(buffer)
  const entradas = listarEntradas(buf)
  const entrada = entradas.find(e => /\.txt$/i.test(e.nombre)) ?? entradas[0]
  if (!entrada) throw new Error('El zip no tiene ningún archivo adentro.')

  if (buf.getUint32(entrada.offsetLocal, true) !== LOCAL_SIG) {
    throw new Error('Archivo zip corrupto o con un formato inesperado -- extraelo a mano y subí el .txt.')
  }
  const largoNombreLocal = buf.getUint16(entrada.offsetLocal + 26, true)
  const largoExtraLocal = buf.getUint16(entrada.offsetLocal + 28, true)
  const inicioDatos = entrada.offsetLocal + 30 + largoNombreLocal + largoExtraLocal
  const datos = Buffer.from(buffer, inicioDatos, entrada.tamComprimido)

  if (entrada.metodo === 0) return Buffer.from(datos)
  if (entrada.metodo === 8) return inflateRawSync(datos)
  throw new Error(`El archivo dentro del zip usa un método de compresión no soportado (${entrada.metodo}) -- extraelo a mano y subí el .txt.`)
}
