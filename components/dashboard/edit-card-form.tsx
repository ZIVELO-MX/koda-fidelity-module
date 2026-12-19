"use client"

import { Slider } from "@/components/ui/slider"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Disclosure } from "@/components/ui/disclosure"
import { submitCardChange } from "@/lib/submit-card-change"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, Loader2, Plus, Save, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import { LoyaltyCardPreview } from "@/components/loyalty-card-preview"
import { IconPicker } from "@/components/dashboard/icon-picker"
import { TextColorPicker } from "@/components/dashboard/text-color-picker"
import { ExpirationPicker } from "@/components/dashboard/expiration-picker"
import { toast } from "sonner"
import { getRarityColor, getRarityDescription, getRarityLabel, getRarityRange } from "@/lib/card-utils"
import { sorpresasQueViajan, validarBorrador } from "@/lib/tarjeta-borrador"
import { cn } from "@/lib/utils"
import { CardIconFields } from "@/components/card-icon-fields"
import { CardBrandColorPicker } from "@/components/card-brand-color-picker"
import { CardThemePicker } from "@/components/card-theme-picker"
import { CardStampGoalPicker } from "@/components/card-stamp-goal-picker"
import { AvisoDeColorDeTexto } from "@/components/aviso-de-color-de-texto"
import { TemaProRequiereProAlert } from "@/components/dashboard/tema-pro-requiere-pro-alert"
import { PrimaryCardCheckbox } from "@/components/dashboard/primary-card-checkbox"

type TemaDisponible = { id: string; code: string; plan: "LITE" | "PRO" }



type MilestoneEdit = {
  id?: string
  stampNumber: number
  label: string
  iconName: string | null
  probability: number
}

interface EditCardFormProps {
  cardId: string
  businessName: string
  businessLogo?: string | null
  businessColor?: string | null
  initialName: string
  initialReward: string
  initialColor: string
  initialStampsRequired: number
  initialIcon?: string | null
  initialStampIcon?: string | null
  initialThemeId?: string | null
  initialFinishCode?: string | null
  initialTextColor?: "AUTO" | "DARK" | "LIGHT"
  initialDescription?: string | null
  initialExpiresAt?: string | null
  initialMilestones?: MilestoneEdit[]
  initialIsPrimary?: boolean
  initialPrimaryCardId?: string | null
  initialPrimaryCardName?: string | null
}

export function EditCardForm({
  cardId,
  businessName,
  businessLogo,
  businessColor = null,
  initialName,
  initialReward,
  initialColor,
  initialStampsRequired,
  initialIcon = null,
  initialStampIcon = null,
  initialThemeId = null,
  initialFinishCode = null,
  initialTextColor = "LIGHT",
  initialDescription = null,
  initialExpiresAt = null,
  initialMilestones = [],
  initialIsPrimary = false,
  initialPrimaryCardId = null,
  initialPrimaryCardName = null,
}: EditCardFormProps) {
  const router = useRouter()
  const [name, setName] = useState(initialName)
  const [reward, setReward] = useState(initialReward)
  const [color, setColor] = useState(initialColor)
  const [stampsRequired, setStampsRequired] = useState(initialStampsRequired)
  const [iconName, setIconName] = useState<string | null>(initialIcon)
  const [stampIconName, setStampIconName] = useState<string | null>(initialStampIcon)
  const [themeId, setThemeId] = useState(initialThemeId ?? "")
  const [finishCode, setFinishCode] = useState(initialFinishCode ?? "")
  const [textColor, setTextColor] = useState<"AUTO" | "DARK" | "LIGHT">(initialTextColor)
  const [themes, setThemes] = useState<TemaDisponible[]>([])
  const [accountPlan, setAccountPlan] = useState<"LITE" | "PRO">("LITE")
  const [isPrimary, setIsPrimary] = useState(initialIsPrimary)
  const [primaryCardId, setPrimaryCardId] = useState(initialPrimaryCardId)
  const [primaryCardName, setPrimaryCardName] = useState(initialPrimaryCardName)
  const primaryChoiceTouched = useRef(false)
  const [description, setDescription] = useState(initialDescription ?? "")
  const [expiresAt, setExpiresAt] = useState(initialExpiresAt ?? "")
  const [previewMode, setPreviewMode] = useState<"normal" | "sellada">("normal")
  const [milestones, setMilestones] = useState<MilestoneEdit[]>(
    initialMilestones.map((m) => ({ ...m })),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [proThemeBlocked, setProThemeBlocked] = useState(false)

  useEffect(() => {
    fetch("/api/card-themes")
      .then((res) => {
        // Un cuerpo de error no trae `primaryCardId`: se desmarcaba la principal y guardar mandaba `isPrimary: false`.
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data) => {
        setThemes(Array.isArray(data.themes) ? data.themes : [])
        const plan = data.plan === "PRO" ? "PRO" : "LITE"
        setAccountPlan(plan)
        const currentPrimaryId = typeof data.primaryCardId === "string" ? data.primaryCardId : null
        setPrimaryCardId(currentPrimaryId)
        setPrimaryCardName(data.primaryCardId !== cardId && typeof data.primaryCardName === "string" ? data.primaryCardName : null)
        if (!primaryChoiceTouched.current) setIsPrimary(currentPrimaryId === cardId)
      })
      .catch(() => {})
  }, [cardId])

  const [showOptions, setShowOptions] = useState(false)
  const pendingOptionFocus = useRef<string | null>(null)
  useEffect(() => {
    if (!showOptions || !pendingOptionFocus.current) return
    const frame = requestAnimationFrame(() => {
      const id = pendingOptionFocus.current
      pendingOptionFocus.current = null
      if (id) document.getElementById(id)?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [showOptions])

  const limpiarError = (campo: string) => setErrors((prev) => ({ ...prev, [campo]: "" }))

  const cambiarSorpresa = (i: number, cambios: Partial<MilestoneEdit>) => {
    setMilestones((prev) => prev.map((s, j) => (j === i ? { ...s, ...cambios } : s)))
    limpiarError(`sorpresa-${i}`)
  }

  const añadirSorpresa = () => {
    setMilestones((prev) => {
      const ocupados = new Set(prev.map((s) => s.stampNumber))
      const libre = Array.from({ length: stampsRequired }, (_, i) => i + 1).find(
        (n) => !ocupados.has(n),
      )
      return [...prev, { stampNumber: libre ?? 1, label: "", iconName: null, probability: 100 }]
    })
  }

  async function handleSave() {
    const chosenTheme = themes.find((theme) => theme.id === themeId)
    const themeChanged = themeId !== (initialThemeId ?? "")
    const finishChanged = finishCode !== (initialFinishCode ?? "")
    if (accountPlan !== "PRO" && ((themeChanged && chosenTheme?.plan === "PRO") || (finishChanged && finishCode))) {
      setProThemeBlocked(true)
      return
    }
    // La misma validación que la creación, para que las dos pantallas exijan lo
    // mismo y expliquen igual.
    const { errores, primerCampo } = validarBorrador({
      nombre: name,
      recompensa: reward,
      sellosRequeridos: stampsRequired,
      sorpresas: milestones,
    })
    setErrors(errores)
    if (primerCampo) {
      if (!showOptions && primerCampo.startsWith("sorpresa-")) {
        pendingOptionFocus.current = `edit-${primerCampo}`
        setShowOptions(true)
      } else {
        document.getElementById(`edit-${primerCampo}`)?.focus()
      }
      return
    }

    setSaving(true)

    // Sin el catch, un error de red dejaba el botón en «Guardando» para siempre.
    const response = await submitCardChange(`/api/cards/${cardId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        reward: reward.trim(),
        stampsRequired,
        brandColor: color,
        iconName,
        stampIconName,
        themeId: themeChanged ? themeId || null : undefined,
        finishCode: finishChanged ? finishCode || null : undefined,
        isPrimary,
        textColor,
        description: description.trim() || null,
        expiresAt: expiresAt || null,
        // Una sorpresa sin etiqueta es una fila que nadie llenó.
        milestoneRewards: sorpresasQueViajan(milestones),
      }),
    }).catch(() => undefined)

    setSaving(false)

    if (response === null) return
    if (!response) {
      toast.error("Error de red. Los cambios no se guardaron.")
      return
    }

    if (!response.ok) {
      const body = await response.json().catch(() => null)
      if (body?.code === "KF-ACCOUNT-ACTIVATION") {
        router.push(body.redirectTo || "/onboarding")
        return
      }
      if (body?.code === "KF-PLAN-PRO-THEME") {
        setProThemeBlocked(true)
        return
      }
      toast.error(body?.error || "No fue posible guardar los cambios")
      return
    }

    router.push(`/dashboard/cards/${cardId}`)
    router.refresh()
  }

  const resumenDeDefectos = [
    expiresAt ? "Con vencimiento" : "Sin vencimiento",
    description.trim() ? "Con descripción" : "Sin descripción",
    milestones.length > 0
      ? `${milestones.length} sorpresa${milestones.length !== 1 ? "s" : ""}`
      : "Sin sorpresas",
  ].join(" · ")
  const temaElegido = themes.find((theme) => theme.id === themeId)
  // La vista previa enseña lo elegido, Pro incluido, igual que en el alta: es
  // donde se decide, y el aviso de debajo dice que con Lite se guarda y se
  // activa al pasar a Pro. La tarjeta publicada usa el tema efectivo.
  const themeCode = temaElegido?.code ?? null
  const warnsOfPro = accountPlan === "LITE" && ((themeId !== (initialThemeId ?? "") && temaElegido?.plan === "PRO") || (finishCode && finishCode !== (initialFinishCode ?? "")))

  return (
    <div className="space-y-8 rounded-2xl bg-muted/40 p-3 sm:p-6">
      <div className="space-y-3">
        <Button asChild variant="ghost" className="-ml-2 min-h-11 w-fit gap-2 text-muted-foreground">
          <Link href={`/dashboard/cards/${cardId}`}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Volver a la tarjeta
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-foreground text-balance">Editar tarjeta</h1>
          <p className="text-muted-foreground">
            Actualiza los datos y elige si esta será la tarjeta principal.
          </p>
        </div>
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-6">
          <section className="space-y-5 rounded-2xl border border-border bg-card p-6">
            <div className="space-y-2">
              <Label htmlFor="edit-recompensa">Recompensa</Label>
              <Input
                id="edit-recompensa"
                name="edit-reward"
                value={reward}
                onChange={(e) => { setReward(e.target.value); limpiarError("recompensa") }}
                placeholder="Escribe la recompensa"
                aria-invalid={!!errors.recompensa}
              />
              {errors.recompensa && (
                <p role="alert" className="text-sm text-destructive">{errors.recompensa}</p>
              )}
            </div>

            <div className="space-y-2">
              <CardStampGoalPicker value={stampsRequired} onChange={setStampsRequired} />
              {/* La tarjeta pudo publicarse con un número que no está entre los
                  sugeridos, así que se puede escribir. */}
              <div className="flex items-center gap-2">
                <Label htmlFor="edit-stamps-otro" className="text-xs text-muted-foreground">
                  Otro:
                </Label>
                <Input
                  id="edit-stamps-otro"
                  placeholder="Sellos"
                  name="edit-stamps-required"
                  type="number"
                  min={1}
                  max={100}
                  value={stampsRequired}
                  onChange={(e) =>
                    setStampsRequired(Math.min(100, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="w-24"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-nombre">¿Cómo se llama la tarjeta?</Label>
              <Input
                id="edit-nombre"
                name="edit-name"
                value={name}
                onChange={(e) => { setName(e.target.value); limpiarError("nombre") }}
                placeholder="Escribe el nombre de la tarjeta"
                aria-invalid={!!errors.nombre}
              />
              {errors.nombre && (
                <p role="alert" className="text-sm text-destructive">{errors.nombre}</p>
              )}
            </div>
          </section>

          <PrimaryCardCheckbox
            inputId="edit-card-primary"
            checked={isPrimary}
            onCheckedChange={(checked) => {
              primaryChoiceTouched.current = true
              setIsPrimary(checked)
            }}
            plan={accountPlan}
            cardName={name}
            cardId={cardId}
            currentPrimaryCardId={primaryCardId}
            currentPrimaryName={primaryCardName}
            disabled={accountPlan === "LITE" && isPrimary}
          />

          <section className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-6">
            <CardBrandColorPicker value={color} onChange={setColor} brandPreset={{ color: businessColor, businessName }} />

            <div className="space-y-2">
              <Label>Color del texto</Label>
              <TextColorPicker value={textColor} onChange={setTextColor} brandColor={color} themeCode={finishCode || themeCode} />
              <AvisoDeColorDeTexto brandColor={color} themeCode={finishCode || themeCode} textColor={textColor} />
            </div>

            <CardIconFields
              iconName={iconName}
              stampIconName={stampIconName}
              onIconChange={setIconName}
              onStampIconChange={setStampIconName}
              businessLogoUrl={businessLogo}
            />

            <CardThemePicker themes={themes} value={themeId} finishCode={finishCode}
              onFinishChange={(value) => { setFinishCode(value); setProThemeBlocked(false) }} brandColor={color}
              iconName={iconName} textColor={textColor} onChange={(value) => { setThemeId(value); setProThemeBlocked(false) }} />
            {(proThemeBlocked || warnsOfPro) && <TemaProRequiereProAlert />}
          </section>

          <Disclosure title="Opciones adicionales" description={resumenDeDefectos} open={showOptions} onOpenChange={setShowOptions}>

            <div className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="edit-description">Descripción</Label>
                <Textarea
                  id="edit-description"
                  name="edit-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Escribe una descripción"
                  className="resize-none"
                  rows={3}
                  maxLength={200}
                />
              </div>

              <div className="space-y-2">
                <Label>Vencimiento</Label>
                <ExpirationPicker value={expiresAt} onChange={setExpiresAt} />
              </div>

              <div className="space-y-3">
                <div>
                  <Label>Recompensas sorpresa</Label>
                  <p className="text-xs text-muted-foreground">
                    Bonos que caen con probabilidad al llegar a un sello.
                  </p>
                </div>

                {milestones.length === 0 && (
                  <p className="text-sm text-muted-foreground">Ninguna configurada.</p>
                )}

                {milestones.map((m, i) => (
                  <div key={m.id ?? `nueva-${i}`} className="space-y-3 rounded-xl border border-border p-4">
                    <div className="flex items-end justify-between gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor={`edit-sorpresa-${i}`} className="text-xs">En el sello</Label>
                        <Select value={String(m.stampNumber)} onValueChange={(value) => cambiarSorpresa(i, { stampNumber: Number(value) })}>
                          <SelectTrigger id={`edit-sorpresa-${i}`} aria-invalid={!!errors[`sorpresa-${i}`]} className="min-h-11">
                            <SelectValue placeholder="Selecciona un sello" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {Array.from({ length: stampsRequired }, (_, k) => k + 1).map((n) => (
                                <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setMilestones((prev) => prev.filter((_, j) => j !== i))}
                        aria-label={`Quitar la sorpresa del sello ${m.stampNumber}`}
                        className="min-h-11 text-muted-foreground"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    {errors[`sorpresa-${i}`] && (
                      <p role="alert" className="text-sm text-destructive">{errors[`sorpresa-${i}`]}</p>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor={`edit-sorpresa-${i}-label`} className="text-xs">Recompensa</Label>
                      <Input
                        id={`edit-sorpresa-${i}-label`}
                        value={m.label}
                        onChange={(e) => cambiarSorpresa(i, { label: e.target.value })}
                        placeholder="Escribe la recompensa sorpresa"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">Ícono</Label>
                      <IconPicker
                        value={m.iconName}
                        onChange={(v) => cambiarSorpresa(i, { iconName: v })}
                        businessLogoUrl={businessLogo}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs font-medium">Probabilidad</span>
                      <div className="flex items-center gap-2">
                        <Slider
                          thumbLabel="Probabilidad"
                          value={[m.probability]}
                          onValueChange={([probability]) => cambiarSorpresa(i, { probability })}
                          className="min-h-8 flex-1"
                        />
                        <span className="w-10 text-right font-mono text-sm">{m.probability}%</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className="inline-block h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: getRarityColor(m.probability) }}
                        />
                        <span className="w-20 shrink-0 font-medium">{getRarityLabel(m.probability)}</span>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="w-14 shrink-0 text-right text-muted-foreground">
                              {getRarityRange(m.probability)}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent side="top">{getRarityDescription(m.probability)}</TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                  </div>
                ))}

                <Button
                  type="button"
                  variant="outline"
                  onClick={añadirSorpresa}
                  disabled={milestones.length >= stampsRequired}
                  className="min-h-11 w-full"
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Añadir sorpresa
                </Button>
              </div>
            </div>
          </Disclosure>
        </div>

        <div className="h-fit xl:sticky xl:top-24">
          <div className="rounded-2xl border border-border bg-muted/30 p-6">
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">Así queda</h2>
              <div className="flex w-full overflow-hidden rounded-lg border border-border text-xs sm:w-auto">
                {(["normal", "sellada"] as const).map((modo) => (
                  <button
                    key={modo}
                    type="button"
                    aria-pressed={previewMode === modo}
                    onClick={() => setPreviewMode(modo)}
                    className={cn(
                      "min-h-10 flex-1 px-3 transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:flex-none",
                      previewMode === modo
                        ? "bg-action text-action-foreground"
                        : "bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {modo === "normal" ? "A medias" : "Completa"}
                  </button>
                ))}
              </div>
            </div>

            <LoyaltyCardPreview
              businessName={businessName}
              businessLogo={businessLogo ?? undefined}
              iconName={iconName}
              stampIconName={stampIconName}
              customerName="Cliente Feliz"
              currentStamps={previewMode === "sellada" ? stampsRequired : Math.floor(stampsRequired * 0.6)}
              maxStamps={stampsRequired}
              reward={reward || "Tu recompensa"}
              expirationDate={
                expiresAt ? new Date(expiresAt + "T12:00:00").toLocaleDateString("es-MX") : undefined
              }
              brandColor={color}
              themeCode={themeCode}
              finishCode={finishCode || null}
              textColor={textColor}
            />

            <Button type="button" onClick={handleSave} disabled={saving} className="mt-6 min-h-11 w-full">
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              {saving ? "Guardando…" : "Guardar cambios"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
