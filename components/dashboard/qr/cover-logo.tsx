"use client"

import Image from "next/image"
import { useRef, useState } from "react"
import { ImagePlus, Pencil, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { resizePhotoWithDimensions } from "./files"
import { useLogoUploadTip } from "@/components/dashboard/logo-upload-tip"
import { cn } from "@/lib/utils"
import { coverLogoCorners, type CoverLogoShape } from "./cover-shape"

export function CoverLogo({ src, shape, onChange, onBusyChange, maxSide, maxMb }: {
  src?: string | null
  shape: CoverLogoShape
  onChange: (src: string | null) => void
  onBusyChange: (busy: boolean) => void
  maxSide?: number
  maxMb?: number
}) {
  const onLogoUploaded = useLogoUploadTip()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function upload(file: File) {
    if (busy) return
    if (maxMb && file.size > maxMb * 1024 * 1024) {
      setError(`El archivo es demasiado grande. El máximo permitido es ${maxMb} MB.`)
      return
    }
    setError("")
    setBusy(true)
    onBusyChange(true)
    try {
      const { url, width, height } = await resizePhotoWithDimensions(file, maxSide)
      onChange(url)
      onLogoUploaded({ width, height })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo cargar el logo.")
    } finally {
      setBusy(false)
      onBusyChange(false)
    }
  }

  return (
    <div className="space-y-2">
      <input ref={input} type="file" hidden accept="image/svg+xml,image/jpeg,image/png,image/webp" onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ""
        if (file) void upload(file)
      }} />
      <div className="relative">
        <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}
          className={cn("h-auto min-h-24 w-full flex-col gap-2 px-3 py-3 shadow-none", !src && "border-dashed bg-transparent")}>
          {src ? <>
            <span className={cn("relative block size-14 overflow-hidden bg-muted", coverLogoCorners[shape])}>
              <Image src={src} alt="" fill unoptimized sizes="56px" className="object-contain" />
            </span>
            <span className="flex items-center gap-1.5 text-xs"><Pencil aria-hidden /> Cambiar logo</span>
          </> : <><ImagePlus aria-hidden /> Subir logo</>}
        </Button>
        {src ? <Button variant="ghost" size="icon-sm" disabled={busy} aria-label="Eliminar logo"
          className="absolute top-1.5 right-1.5" onClick={() => { setError(""); onChange(null) }}><Trash2 aria-hidden /></Button> : null}
      </div>
      <p className="text-xs text-muted-foreground">SVG, JPG, PNG o WebP. Proporción recomendada 1:1.</p>
      {busy ? <p role="status" className="text-xs text-muted-foreground">Preparando logo…</p> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>
  )
}
