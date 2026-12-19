"use client"

import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LoyaltyCardPreview } from "@/components/loyalty-card-preview"
import { ArrowLeft, ChevronDown, Loader2 } from "lucide-react"
import { formatExpiryDate } from "@/lib/card-utils"

export interface JoinCardData {
  name: string
  stampsRequired: number
  reward: string
  brandColor: string
  textColor?: "AUTO" | "DARK" | "LIGHT"
  iconName: string | null
  stampIconName?: string | null
  themeCode?: string | null
  finishCode?: string | null
  expiresAt: string | null
  businessName: string
  businessBrandColor: string
  businessLogoUrl: string | null
  businessIconName: string | null
}

interface JoinCardLayoutProps {
  cardInfo: JoinCardData | null
  preview?: boolean
  previewBackHref?: string
  cardId?: string
  name?: string
  email?: string
  nameError?: boolean
  emailError?: boolean
  sendError?: string | null
  sending?: boolean
  onNameChange?: (value: string) => void
  onEmailChange?: (value: string) => void
  onSubmit?: (e: React.FormEvent) => void
  formRef?: React.RefObject<HTMLDivElement | null>
  onMemberClick?: () => void
}

export function JoinCardLayout({
  cardInfo,
  preview = false,
  previewBackHref,
  cardId,
  name = "",
  email = "",
  nameError = false,
  emailError = false,
  sendError = null,
  sending = false,
  onNameChange,
  onEmailChange,
  onSubmit,
  formRef,
  onMemberClick,
}: JoinCardLayoutProps) {
  return (
    <div className="min-h-screen bg-background forced-light flex flex-col">
      {preview && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-sm text-amber-800 font-medium">
          Vista previa — página de registro
        </div>
      )}

      <header className="border-b border-border bg-card">
        <div className="max-w-lg md:max-w-4xl mx-auto px-4 py-4 flex items-center gap-2">
          {/* Quien llega por el QR no tiene a dónde volver: «/» lo mandaba al login de negocios. */}
          {preview && previewBackHref ? (
            <Link href={previewBackHref} aria-label="Volver" className="-m-1 p-1 text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
          ) : preview ? (
            <span className="text-muted-foreground">
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </span>
          ) : null}
          <span className="font-semibold text-foreground">Obtén tu tarjeta de lealtad</span>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 py-8">
        {/* Desde tablet la tarjeta y el formulario van lado a lado, para que el formulario se vea sin bajar. */}
        <div className="w-full max-w-md space-y-8 md:grid md:max-w-4xl md:grid-cols-2 md:items-center md:gap-10 md:space-y-0">
          {cardInfo ? (
            <div className="scale-75 sm:scale-90 md:scale-100 origin-top">
              <LoyaltyCardPreview
                businessName={cardInfo.businessName}
                businessLogo={cardInfo.businessLogoUrl ?? undefined}
                iconName={cardInfo.iconName ?? cardInfo.businessIconName}
                stampIconName={cardInfo.stampIconName}
                customerName={name || "Tu Nombre"}
                currentStamps={0}
                maxStamps={cardInfo.stampsRequired}
                reward={cardInfo.reward}
                expirationDate={
                  cardInfo.expiresAt
                    ? formatExpiryDate(cardInfo.expiresAt)
                    : undefined
                }
                brandColor={cardInfo.brandColor}
                textColor={cardInfo.textColor}
                themeCode={cardInfo.themeCode}
                finishCode={cardInfo.finishCode}
                showQR={false}
                onMemberClick={preview ? undefined : onMemberClick}
              />
            </div>
          ) : (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}

          <div
            className={`flex flex-col items-center gap-2 text-muted-foreground md:hidden ${preview ? "" : "animate-bounce"}`}
          >
            <ChevronDown className="h-6 w-6" />
            <span className="text-xs font-medium">Completa tus datos abajo</span>
            <ChevronDown className="h-6 w-6" />
          </div>

          <div ref={formRef} className="bg-card rounded-2xl p-6 border border-border">
            <h1 className="text-xl font-bold text-foreground text-center mb-1">
              Obtén tu tarjeta de lealtad
            </h1>
            <p className="text-sm text-muted-foreground text-center mb-6">
              Completa el registro para obtener tu tarjeta
            </p>

            <form onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Tu Nombre</Label>
                <Input
                  id="name"
                  placeholder="Escribe tu nombre"
                  value={name}
                  onChange={(e) => onNameChange?.(e.target.value)}
                  className="text-base"
                  autoComplete="name"
                  aria-invalid={nameError}
                  disabled={preview}
                />
                {nameError && <p className="text-sm text-red-500">El nombre es obligatorio</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">Correo Electrónico</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="Escribe tu correo"
                  value={email}
                  onChange={(e) => onEmailChange?.(e.target.value)}
                  className="text-base"
                  autoComplete="email"
                  aria-invalid={emailError}
                  disabled={preview}
                />
                {emailError && <p className="text-sm text-red-500">Ingresa un correo electrónico válido</p>}
              </div>

              {sendError && !preview && <p className="text-sm text-red-500 text-center">{sendError}</p>}

              <Button type="submit" className="w-full" size="lg" disabled={sending || preview}>
                {sending ? (
                  <Loader2 className="h-5 w-5 animate-spin mr-2" />
                ) : (
                  "Continuar al registro"
                )}
              </Button>
            </form>

            <p className="text-xs text-muted-foreground text-center mt-4">
              Crea una cuenta con correo y contraseña para guardar tu tarjeta.
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}
