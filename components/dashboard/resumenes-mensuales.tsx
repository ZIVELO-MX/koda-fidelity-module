"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowUp, CalendarDays, Download, Minus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { conActividad, etiquetaDelMes, textosDelResumen, type ResumenMensual } from "@/lib/resumen-mensual"

const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1)

/**
 * Resumen de un mes cerrado, solo para el administrador. Lee la instantánea
 * que guardó el servidor; el PDF se arma en el navegador con la misma.
 */
export function ResumenesMensuales({ meses, resumen, negocio }: { meses: string[]; resumen: ResumenMensual | null; negocio: string }) {
  const router = useRouter()
  const [navegando, startTransition] = useTransition()
  const [generando, setGenerando] = useState(false)
  const textos = resumen && conActividad(resumen) ? textosDelResumen(resumen) : null

  async function descargarPdf() {
    if (!resumen) return
    setGenerando(true)
    try {
      const [{ pdf }, { ResumenMensualPdf }] = await Promise.all([import("@react-pdf/renderer"), import("./resumen-mensual-pdf")])
      const url = URL.createObjectURL(await pdf(<ResumenMensualPdf resumen={resumen} negocio={negocio} />).toBlob())
      const enlace = document.createElement("a")
      enlace.href = url
      enlace.download = `resumen-${resumen.month}.pdf`
      enlace.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      toast.error("No fue posible generar el PDF. Intenta de nuevo.")
    } finally {
      setGenerando(false)
    }
  }

  return (
    <section id="resumenes" aria-labelledby="resumenes-titulo" aria-busy={navegando} className="scroll-mt-6 space-y-5 rounded-2xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />
          </div>
          <div>
            <h2 id="resumenes-titulo" className="font-semibold text-foreground">Resúmenes mensuales</h2>
            <p className="text-sm text-muted-foreground">El cierre de cada mes, con las cifras guardadas al terminar.</p>
          </div>
        </div>
        {meses.length > 0 && resumen && (
          <div className="flex flex-wrap items-center gap-2">
            <Select value={resumen.month} onValueChange={mes => startTransition(() => router.push(`/dashboard/stats?mes=${mes}`, { scroll: false }))} disabled={navegando}>
              <SelectTrigger aria-label="Mes" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {meses.map(mes => <SelectItem key={mes} value={mes}>{conMayuscula(etiquetaDelMes(mes))}</SelectItem>)}
              </SelectContent>
            </Select>
            {textos && (
              <Button type="button" variant="outline" size="sm" onClick={() => void descargarPdf()} disabled={generando || navegando}>
                {generando ? <Spinner aria-hidden="true" /> : <Download aria-hidden="true" />}
                {generando ? "Generando PDF…" : "Descargar PDF"}
              </Button>
            )}
          </div>
        )}
      </div>

      {meses.length === 0 || !resumen ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><CalendarDays aria-hidden="true" /></EmptyMedia>
            <EmptyTitle>Aún no cierra ningún mes</EmptyTitle>
            <EmptyDescription>Tu primer resumen estará disponible el día 1 del próximo mes.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : !textos ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><CalendarDays aria-hidden="true" /></EmptyMedia>
            <EmptyTitle>Sin actividad en {etiquetaDelMes(resumen.month)}</EmptyTitle>
            <EmptyDescription>Ese mes no hubo sellos, tarjetas llenadas ni canjes.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className={navegando ? "opacity-60 transition-opacity" : undefined}>
          {/* Colores de Koda Fidelity (`COLORES_KODA`), no los del negocio: naranja sobre tinta da 6:1. */}
          <div className="overflow-hidden rounded-2xl bg-[#1C1B17] text-[#FAFAF7]">
            <div className="space-y-6 p-6 sm:p-8">
              <div>
                <p className="text-sm font-medium text-[#FF6B35]">Tu mes en {negocio}</p>
                <p className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{conMayuscula(textos.mes)}</p>
              </div>
              <dl className="grid gap-6 sm:grid-cols-3">
                {textos.cifras.map(cifra => {
                  const Icono = cifra.direccion === null ? null : cifra.direccion > 0 ? ArrowUp : cifra.direccion < 0 ? ArrowDown : Minus
                  return (
                    <div key={cifra.etiqueta} className="space-y-1">
                      <dt className="text-sm">{cifra.etiqueta}</dt>
                      <dd className="text-5xl font-bold tracking-tight tabular-nums text-[#FF6B35]">{cifra.valor}</dd>
                      {cifra.cambio && (
                        <dd className="flex items-center gap-1 text-xs">
                          {Icono && <Icono aria-hidden="true" className="size-3.5 shrink-0" />}
                          {cifra.cambio}
                        </dd>
                      )}
                    </div>
                  )
                })}
              </dl>
              <dl className="space-y-1 rounded-xl bg-[#FAFAF7]/10 p-5">
                <dt className="text-sm">{textos.tiempo.etiqueta}</dt>
                <dd className="text-3xl font-bold tracking-tight text-[#FF6B35]">{textos.tiempo.valor}</dd>
                <dd className="text-xs">{textos.tiempo.nota}</dd>
              </dl>
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{textos.periodo} · {textos.zona}. {textos.guardado}</p>
        </div>
      )}
    </section>
  )
}
