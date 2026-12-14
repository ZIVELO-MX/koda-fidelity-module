import { readDataUrl, saveFile } from "./files"

export type QrFileFormat = "png" | "svg" | "pdf"

async function rasterizeQr(svg: Blob, width: number, height: number) {
  const url = URL.createObjectURL(svg)
  try {
    const image = new window.Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement("canvas")
    canvas.width = width * 6
    canvas.height = height * 6
    const context = canvas.getContext("2d")
    if (!context) throw new Error("No se pudo preparar la imagen.")
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function exportFidelityQr(artwork: SVGSVGElement, file: QrFileFormat, name: string, mm: readonly [number, number]) {
  const { width, height } = artwork.viewBox.baseVal
  const copy = artwork.cloneNode(true) as SVGSVGElement
  for (const image of copy.querySelectorAll("image[href]:not([href^='data:'])")) {
    const href = image.getAttribute("href")
    if (!href) continue
    const response = await fetch(href, { credentials: "omit", redirect: "error" })
    if (!response.ok) throw new Error("No se pudo preparar el logo.")
    const logo = await response.blob()
    if (!["image/jpeg", "image/png", "image/webp"].includes(logo.type)) {
      throw new Error("El logo del negocio debe ser JPG, PNG o WebP.")
    }
    image.setAttribute("href", await readDataUrl(logo))
  }
  const svg = new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml;charset=utf-8" })
  if (file === "svg") {
    saveFile(svg, `${name}.svg`)
    return
  }

  const canvas = await rasterizeQr(svg, width, height)
  if (file === "png") {
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new Error("No se pudo generar el PNG.")), "image/png",
    ))
    saveFile(png, `${name}.png`)
    return
  }

  const { Document, Page, Image: PdfImage, pdf } = await import("@react-pdf/renderer")
  const [pageWidth, pageHeight] = mm.map(value => value * 72 / 25.4)
  const document = (
    <Document title={name} language="es-MX">
      <Page size={[pageWidth, pageHeight]}>
        <PdfImage src={canvas.toDataURL("image/png")} style={{ width: pageWidth, height: pageHeight }} />
      </Page>
    </Document>
  )
  saveFile(await pdf(document).toBlob(), `${name}.pdf`)
}
