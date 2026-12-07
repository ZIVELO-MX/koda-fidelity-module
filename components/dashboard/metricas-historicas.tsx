"use client"

import { ActivityRow } from "./activity-row"
import { CustomerCardListIcon } from "./customer-card-list-icon"
import { RetryAlert } from "@/components/ui/retry-alert"
import { useCallback, useEffect, useState } from "react"
import { Download, Loader2, TrendingUp } from "lucide-react"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { fallaDe, SIN_CONEXION, type Fallo } from "@/lib/fallos-de-api"
import { cn } from "@/lib/utils"
import styles from "./metricas-historicas.module.css"

/**
 * El histórico del panel, servido por `GET /api/dashboard/stats`.
 *
 * El resto del panel consulta Prisma desde el servidor y pinta el día de hoy.
 * Esto es lo otro: el periodo, su serie diaria y qué tarjetas mueven de verdad.
 * Va por la API a propósito, porque es la superficie donde el contrato FID-C1
 * tiene que sostenerse entero: carga, vacío, permiso, error y dato parcial.
 *
 * Nada se inventa. Un canje sin ciclos completados no es 0%, es que todavía no
 * hay de dónde sacarlo, y una tarjeta sin movimiento no lleva fecha falsa.
 */

const CARGA_MINIMA_MS = 1_000
const PERIODOS = [7, 30, 90] as const

type Periodo = (typeof PERIODOS)[number]

type Estadisticas = {
  period: { from: string; to: string; timezone: string }
  totals: {
    activeCards: number
    activeCustomers: number
    stamps: number
    redemptions: number
    completedCycles: number
    /** `null` cuando no hay ciclos completados: es falta de dato, no un cero. */
    redemptionRate: number | null
  }
  daily: { date: string; stamps: number; redemptions: number }[]
  weeklyNewCustomers: { weekStart: string; count: number }[]
  topCards: { id: string; name: string; brandColor?: string; iconName?: string | null; stamps: number; redemptions: number; lastActivityAt: string | null }[]
}

const DIA_CORTO = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" })

const numero = new Intl.NumberFormat("es-MX")

const metricasPendientes = [
  { titulo: "Clientes registrados", detalle: "Total de clientes del negocio." },
  { titulo: "Clientes activos", detalle: "Clientes que cumplen el criterio de actividad." },
  { titulo: "Frecuencia de visitas", detalle: "Tiempo habitual entre visitas." },
  { titulo: "Retención de clientes", detalle: "Clientes nuevos que regresaron." },
]

export function MetricasHistoricas({ businessLogo = null, mostrarBorrador = false }: {
  businessLogo?: string | null
  mostrarBorrador?: boolean
}) {
  const [dias, setDias] = useState<Periodo>(30)
  const [resultado, setResultado] = useState<{ datos: Estadisticas; dias: Periodo } | null>(null)
  const [intento, setIntento] = useState(0)
  const datos = resultado?.datos ?? null
  const [fallo, setFallo] = useState<Fallo | null>(null)
  const [cargando, setCargando] = useState(true)

  const pedir = useCallback(async (periodo: Periodo, alTerminar: (actualizar: () => void) => void) => {
    setCargando(true)
    setFallo(null)
    let respuesta: Response
    try {
      respuesta = await fetch(`/api/dashboard/stats?days=${periodo}`)
    } catch {
      // Sin respuesta no hay `requestId` que enseñar: la petición no llegó.
      alTerminar(() => setFallo(SIN_CONEXION))
      return
    }
    const requestId = respuesta.headers.get("x-request-id") ?? undefined
    const cuerpo = (await respuesta.json().catch(() => null)) as Record<string, unknown> | null
    alTerminar(() => {
      if (!respuesta.ok) {
        setFallo(fallaDe(respuesta.status, cuerpo, requestId, "tus métricas"))
        if (respuesta.status === 401 || respuesta.status === 403) setResultado(null)
      } else if (!cuerpo || typeof cuerpo !== "object" || !("totals" in cuerpo)) {
        // Contrato roto: se dice, no se pinta un panel vacío como si no hubiera
        // pasado nada.
        setFallo({ titulo: "La respuesta no tiene la forma esperada", detalle: "El servidor contestó algo que esta pantalla no sabe leer.", requestId, reintentable: true })
      } else {
        setResultado({ datos: cuerpo as unknown as Estadisticas, dias: periodo })
      }
    })
  }, [])

  useEffect(() => {
    let activo = true
    let fin: number | undefined
    const inicio = performance.now()
    // El primer pedido sale en el siguiente turno, no dentro del efecto: pone
    // el estado de carga, y React avisa de un setState síncrono aquí. Es el
    // mismo rodeo que usa el panel de cierre de cuenta.
    const turno = window.setTimeout(() => {
      void pedir(dias, actualizar => {
        if (!activo) return
        const restante = Math.max(0, CARGA_MINIMA_MS - (performance.now() - inicio))
        const terminar = () => {
          actualizar()
          setCargando(false)
        }
        if (restante > 0) fin = window.setTimeout(terminar, restante)
        else terminar()
      })
    }, 0)
    return () => {
      activo = false
      window.clearTimeout(turno)
      window.clearTimeout(fin)
    }
  }, [dias, intento, pedir])

  const sinActividad =
    datos !== null && datos.totals.stamps === 0 && datos.totals.redemptions === 0 && datos.totals.completedCycles === 0

  return (
    <section aria-labelledby="metricas-titulo" className="space-y-4 rounded-2xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <TrendingUp className="h-5 w-5 text-primary" aria-hidden="true" />
          </div>
          <div>
            <h2 id="metricas-titulo" className="font-semibold text-foreground">
              Cómo va tu programa
            </h2>
            <p className="text-sm text-muted-foreground">Lo que pasó en el periodo, no solo hoy.</p>
          </div>
        </div>

        <div role="radiogroup" aria-label="Periodo" className="inline-flex rounded-full border border-border p-1">
          {PERIODOS.map((periodo) => (
            <button
              key={periodo}
              type="button"
              role="radio"
              aria-checked={dias === periodo}
              onClick={() => {
                if (periodo === dias) return
                setCargando(true)
                setDias(periodo)
              }}
              className={cn(
                "inline-flex min-h-10 min-w-11 items-center justify-center rounded-full px-4 text-sm font-medium transition-colors",
                dias === periodo ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {periodo} días
            </button>
          ))}
        </div>
      </div>

      {cargando && (
        <p role="status" className="flex min-h-16 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
          <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
          Cargando tus métricas de {dias} días…
        </p>
      )}

      {cargando && !resultado && (
        <div aria-hidden="true" className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {["sellos", "canjes", "tarjetas", "proporción"].map(indicador => (
              <Skeleton key={indicador} className="h-20 w-full" />
            ))}
          </div>
          <Skeleton className="h-24 w-full" />
        </div>
      )}

      {!cargando && fallo && (
        <RetryAlert
          title={fallo.titulo}
          detail={fallo.detalle}
          action={fallo.accion}
          reference={fallo.requestId}
          onRetry={fallo.reintentable ? () => {
            setCargando(true)
            setIntento(actual => actual + 1)
          } : undefined}
        />
      )}

      {resultado && resultado.dias !== dias && (
        <p className="text-sm text-muted-foreground">Mostrando el último resultado de {resultado.dias} días.</p>
      )}

      {resultado && (
        <div key={resultado.dias} data-slot="period-results" className={cn(styles.periodEnter, "space-y-6")}>
          {sinActividad ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><TrendingUp aria-hidden="true" /></EmptyMedia>
                <EmptyTitle>Todavía no hay movimiento en estos {resultado.dias} días</EmptyTitle>
                <EmptyDescription>Aquí aparecerán los sellos, canjes y tarjetas completadas cuando haya actividad.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Resumen datos={resultado.datos} dias={resultado.dias} businessLogo={businessLogo} />
          )}

          {mostrarBorrador && (
            <section aria-labelledby="metricas-pendientes-titulo" className="space-y-3 border-t border-border pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 id="metricas-pendientes-titulo" className="text-sm font-semibold text-foreground">Próximas métricas</h3>
                <Button type="button" variant="outline" size="sm" disabled>
                  <Download aria-hidden="true" />
                  Exportar CSV · Próximamente
                </Button>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2">
                {metricasPendientes.map(({ titulo, detalle }) => (
                  <li key={titulo} className="rounded-xl border border-dashed border-border bg-muted/30 p-4">
                    <p className="text-sm font-medium text-foreground">{titulo}</p>
                    <p className="mt-2 text-sm text-muted-foreground">Por implementar</p>
                    <p className="mt-1 text-xs text-muted-foreground">{detalle}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </section>
  )
}

function Resumen({ datos, dias, businessLogo }: { datos: Estadisticas; dias: Periodo; businessLogo: string | null }) {
  const { totals, daily, topCards } = datos
  const tope = Math.max(1, ...daily.map((d) => d.stamps + d.redemptions))

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Dato etiqueta="Sellos" valor={numero.format(totals.stamps)} />
        <Dato etiqueta="Canjes" valor={numero.format(totals.redemptions)} />
        <Dato etiqueta="Tarjetas llenadas" valor={numero.format(totals.completedCycles)} />
        {/* `null` no es cero: es que no hay ciclos completados de los que salga
            un porcentaje. Decir 0% sería inventar un dato malo. */}
        <Dato
          etiqueta="Canje por tarjeta llena"
          valor={totals.redemptionRate === null ? "—" : `${Math.round(totals.redemptionRate * 100)}%`}
          nota={totals.redemptionRate === null ? "Sin tarjetas llenas todavía" : undefined}
        />
      </dl>

      <figure className="space-y-2">
        <figcaption className="text-xs text-muted-foreground">
          Sellos y canjes por día, {dias} días
        </figcaption>
        {/* La serie se dibuja con la escala de su propio máximo, y cada barra
            lleva su cifra en el título para quien no distingue alturas. */}
        <div className="flex h-24 items-end gap-px overflow-x-auto" role="img" aria-label={`Serie diaria de ${dias} días`}>
          {daily.map((dia) => {
            const total = dia.stamps + dia.redemptions
            return (
              <div
                key={dia.date}
                title={`${DIA_CORTO.format(new Date(`${dia.date}T12:00:00`))}: ${dia.stamps} sellos, ${dia.redemptions} canjes`}
                className="flex min-w-[6px] flex-1 flex-col justify-end"
                style={{ height: "100%" }}
              >
                <div
                  className="w-full rounded-t-sm bg-primary/70"
                  style={{ height: `${Math.round((total / tope) * 100)}%` }}
                />
              </div>
            )
          })}
        </div>
      </figure>

      <div className="space-y-2">
        <h3 className="text-sm font-medium text-foreground">Tus tarjetas, por movimiento</h3>
        {topCards.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no tienes tarjetas.</p>
        ) : (
          <ul className="divide-y divide-border">
            {topCards.map((tarjeta) => (
              <ActivityRow
                key={tarjeta.id}
                icon={
                  <CustomerCardListIcon
                    iconName={tarjeta.iconName ?? null}
                    businessLogo={businessLogo}
                    businessName={tarjeta.name}
                    brandColor={tarjeta.brandColor ?? "var(--primary)"}
                    className="size-8 rounded-lg"
                  />
                }
                title={tarjeta.name}
                detail={`${numero.format(tarjeta.stamps)} sellos · ${numero.format(tarjeta.redemptions)} canjes`}
                trailing={tarjeta.lastActivityAt ? (
                  <time dateTime={tarjeta.lastActivityAt}>{DIA_CORTO.format(new Date(tarjeta.lastActivityAt))}</time>
                ) : "Sin movimiento"}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function Dato({ etiqueta, valor, nota }: { etiqueta: string; valor: string; nota?: string }) {
  return (
    <div className="space-y-1">
      <dt className="text-sm text-muted-foreground">{etiqueta}</dt>
      <dd className="text-2xl font-bold tracking-tight text-foreground tabular-nums">{valor}</dd>
      {nota && <p className="text-xs text-muted-foreground">{nota}</p>}
    </div>
  )
}
