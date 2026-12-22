export function saveFile(blob: Blob, name: string) {
  const link = document.createElement("a")
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."))
    reader.readAsDataURL(file)
  })
}

const RASTER_TYPES = ["image/jpeg", "image/png", "image/webp"]
const SVG_TYPE = "image/svg+xml"

/**
 * Dibuja el SVG como imagen. El navegador lo carga en un `<img>`, donde no
 * ejecuta scripts ni pide recursos externos, y solo se envía el resultado en
 * mapa de bits: el servidor nunca recibe ni publica el SVG original.
 */
async function loadSvg(file: File) {
  const url = URL.createObjectURL(file)
  const image = new Image()
  image.decoding = "async"
  image.src = url
  try {
    await image.decode()
  } catch {
    URL.revokeObjectURL(url)
    throw new Error("No se pudo leer el SVG. Revisa que sea un archivo válido.")
  }
  return { image, release: () => URL.revokeObjectURL(url) }
}

export async function resizePhoto(file: File, maxSide = 900) {
  return (await resizePhotoWithDimensions(file, maxSide)).url
}

export async function resizePhotoWithDimensions(file: File, maxSide = 900) {
  const svg = file.type === SVG_TYPE
  if (!(svg || RASTER_TYPES.includes(file.type)) || file.size > (svg ? 1 : 10) * 1024 * 1024) {
    throw new Error("Usa un SVG de hasta 1 MB o imágenes JPG, PNG o WebP de hasta 10 MB.")
  }
  const source = svg ? await loadSvg(file) : null
  const bitmap = source ? null : await createImageBitmap(file)
  try {
    // Un SVG sin tamaño declarado se dibuja como cuadrado.
    const width = source ? source.image.naturalWidth || maxSide : bitmap!.width
    const height = source ? source.image.naturalHeight || maxSide : bitmap!.height
    // Un vector se escala hasta el máximo; una foto nunca se agranda.
    const scale = svg ? maxSide / Math.max(width, height) : Math.min(1, maxSide / Math.max(width, height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext("2d")
    if (!context) throw new Error("No se pudo preparar la imagen.")
    context.drawImage(source ? source.image : bitmap!, 0, 0, canvas.width, canvas.height)
    // PNG conserva la transparencia del SVG; las fotos se comprimen en WebP.
    const url = svg ? canvas.toDataURL("image/png") : canvas.toDataURL("image/webp", 0.75)
    if (url.length > 1_000_000) throw new Error("La foto es demasiado grande. Prueba con una imagen más ligera.")
    return { url, width, height }
  } finally {
    bitmap?.close()
    source?.release()
  }
}
