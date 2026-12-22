"use client"

import Image from "next/image"
import { createContext, useContext, useRef, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

type LogoSize = { width: number; height: number }
const LogoUploadContext = createContext<(size: LogoSize) => void>(() => {})

export function useLogoUploadTip() {
  return useContext(LogoUploadContext)
}

export function useLogoUploadAdvice({ businessId, hasLogo }: { businessId?: string; hasLogo?: boolean }) {
  const [open, setOpen] = useState(false)
  const uploadedHere = useRef(false)
  const uploadSequence = useRef(0)

  async function onLogoUploaded({ width, height }: LogoSize) {
    const upload = ++uploadSequence.current
    let knownUpload = uploadedHere.current || Boolean(hasLogo)
    uploadedHere.current = true
    if (businessId) {
      try {
        const key = `koda-fidelity:has-uploaded-logo:${businessId}`
        knownUpload ||= localStorage.getItem(key) === "true"
        localStorage.setItem(key, "true")
      } catch {
        // Keep the in-memory state when browser storage is unavailable.
      }
    }

    const rectangular = width !== height
    if (rectangular) setOpen(true)
    if (!businessId) {
      if (!knownUpload) setOpen(true)
      return
    }
    try {
      const reply = await fetch("/api/business/logo-upload", { method: "POST" })
      if (!reply.ok) throw new Error("Logo upload state unavailable")
      const { firstUpload } = await reply.json()
      if (upload === uploadSequence.current && !rectangular && !knownUpload && firstUpload === true) setOpen(true)
    } catch {
      if (upload === uploadSequence.current && !rectangular && !knownUpload) setOpen(true)
    }
  }

  return { open, setOpen, onLogoUploaded }
}

export function LogoUploadTip({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto motion-reduce:animate-none">
        <Image src="/koda-fidelity/consejo-logo-qr.gif" alt="" width={1000} height={400} unoptimized
          className="aspect-[5/2] w-full rounded-lg object-contain motion-reduce:hidden" />
        <DialogHeader className="pr-8">
          <DialogTitle>¡Alto ahí! Aquí los logos juegan en cuadrado</DialogTitle>
          <DialogDescription>
            Puedes usar tu logo tal cual. Para que se distinga mejor en tu tarjeta de lealtad y en el centro del QR, prueba con una versión cuadrada o con el símbolo de tu marca.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="items-center gap-3 pt-1 sm:justify-center">
          <DialogClose asChild><Button>Entendido</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function LogoUploadTipProvider({ children, businessId, hasLogo }: {
  children: ReactNode
  businessId?: string
  hasLogo?: boolean
}) {
  const { onLogoUploaded, open, setOpen } = useLogoUploadAdvice({ businessId, hasLogo })
  return (
    <LogoUploadContext.Provider value={onLogoUploaded}>
      {children}
      <LogoUploadTip open={open} setOpen={setOpen} />
    </LogoUploadContext.Provider>
  )
}
