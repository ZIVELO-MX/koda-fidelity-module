"use client"

import { ActivityRow } from "./activity-row"
import { CustomerCardListIcon } from "./customer-card-list-icon"
import { RetryAlert } from "@/components/ui/retry-alert"
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { ArrowDown, ArrowUp, Clock, Download, Minus, TrendingUp, UserRound, type LucideIcon } from "lucide-react"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { Disclosure } from "@/components/ui/disclosure"
import { fallaDe, SIN_CONEXION, type Fallo } from "@/lib/fallos-de-api"
import { csvDeEstadisticas, DEFINICIONES, fechaEnZona, MUESTRA_MINIMA, PERIODOS, VENTANA_DEL_PREMIO, variacion, type Estadisticas, type Periodo } from "@/lib/estadisticas"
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
 * hay de dónde sacarlo, y una tarjeta sin movimiento no lleva fecha falsa. Las
 * definiciones y los cálculos viven en `lib/estadisticas.ts`; aquí solo se pintan.
 */

const CARGA_MINIMA_MS = 1_000

const DIA_CORTO = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" })

const numero = new Intl.NumberFormat("es-MX")

const PASO_DE_TECLA: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** `detalle` es la vista de Estadísticas del administrador: clientes, CSV y definiciones. */
export function MetricasHistoricas({ businessLogo = null, detalle = false }: {
  businessLogo?: string | null
  detalle?: boolean
}) {
  const [dias, setDias] = useState<Periodo>(30)
  const [resultado, setResultado] = useState<{ datos: Estadisticas; dias: Periodo } | null>(null)
  const [intento, setIntento] = useState(0)
  const datos = resultado?.datos ?? null
  const [fallo, setFallo] = useState<Fallo | null>(null)
  const [cargando, setCargando] = useState(true)
  const radios = useRef<(HTMLButtonElement | null)[]>([])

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

  const elegir = (periodo: Periodo) => {
    if (periodo === dias) return
    setCargando(true)
    setDias(periodo)
  }

  // Patrón de radiogroup: las flechas mueven el foco y eligen; Tab entra y sale.
  const conTeclado = (evento: KeyboardEvent, indice: number) => {
    const paso = PASO_DE_TECLA[evento.key]
    if (!paso) return
    evento.preventDefault()
    const siguiente = (indice + paso + PERIODOS.length) % PERIODOS.length
    radios.current[siguiente]?.focus()
    elegir(PERIODOS[siguiente])
  }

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
          {PERIODOS.map((periodo, indice) => (
            <button
              key={periodo}
              ref={boton => { radios.current[indice] = boton }}
              type="button"
              role="radio"
              aria-checked={dias === periodo}
              tabIndex={dias === periodo ? 0 : -1}
              onClick={() => elegir(periodo)}
              onKeyDown={evento => conTeclado(evento, indice)}
              className={cn(
                "inline-flex min-h-10 min-w-11 items-center justify-center rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                dias === periodo ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {periodo} días
            </button>
          ))}
        </div>
      </div>

      {cargando && (
        <div role="status" className="flex min-h-48 flex-col items-center justify-center gap-3 text-center">
          <Spinner role="presentation" aria-hidden="true" className="size-9 text-primary motion-reduce:animate-none" />
          <p className="text-sm leading-relaxed text-muted-foreground">
            Consultando la actividad de los últimos {dias} días…
          </p>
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

      {!cargando && !fallo && resultado?.dias === dias && (
        <div key={resultado.dias} data-slot="period-results" className={cn(styles.periodEnter, "space-y-6")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {rango(resultado.datos.period.from, resultado.datos.period.to, resultado.datos.period.timezone)} · Zona horaria del negocio: {resultado.datos.period.timezone}
            </p>
            {detalle && (
              <Button type="button" variant="outline" size="sm" onClick={() => descargar(resultado.datos)}>
                <Download aria-hidden="true" />
                Exportar CSV
              </Button>
            )}
          </div>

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

          {detalle && conClientes(resultado.datos) && resultado.datos.customers.registered > 0 && <Clientes datos={resultado.datos} dias={resultado.dias} />}

          {detalle && resultado.datos.toRecover && resultado.datos.toRecover.length > 0 && <PorRecuperar clientes={resultado.datos.toRecover} />}

          {detalle && (
            <Disclosure title="Cómo se calculan estas cifras" description="Definiciones, periodo anterior y muestras mínimas">
              <dl className="space-y-3 text-sm">
                {DEFINICIONES.map(({ termino, texto }) => (
                  <div key={termino}>
                    <dt className="font-medium text-foreground">{termino}</dt>
                    <dd className="text-muted-foreground">{texto}</dd>
                  </div>
                ))}
              </dl>
            </Disclosure>
          )}
        </div>
      )}
    </section>
  )
}

function Resumen({ datos, dias, businessLogo }: { datos: Estadisticas; dias: Periodo; businessLogo: string | null }) {
  const { totals, previousTotals, daily, topCards } = datos
  const tope = Math.max(1, ...daily.map((d) => d.stamps + d.redemptions))
  // La última actividad es un instante: se fecha en la zona del negocio, no en la del navegador.
  const diaDelNegocio = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: datos.period.timezone })

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Dato etiqueta="Sellos otorgados" valor={numero.format(totals.stamps)} cambio={<Cambio actual={totals.stamps} anterior={previousTotals.stamps} dias={dias} />} />
        <Dato etiqueta="Recompensas canjeadas" valor={numero.format(totals.redemptions)} cambio={<Cambio actual={totals.redemptions} anterior={previousTotals.redemptions} dias={dias} />} />
        <Dato etiqueta="Tarjetas llenadas" valor={numero.format(totals.completedCycles)} cambio={<Cambio actual={totals.completedCycles} anterior={previousTotals.completedCycles} dias={dias} />} />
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
                  <time dateTime={tarjeta.lastActivityAt}>{diaDelNegocio.format(new Date(tarjeta.lastActivityAt))}</time>
                ) : "Sin movimiento"}
              />
            ))}
          </ul>
        )}
      </div>

      {/* MET-06: el sellador también lo ve; los nombres ya los ve en Clientes y en el escáner. */}
      {datos.frequentCustomers.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-foreground">Tus clientes más frecuentes</h3>
          <ul className="divide-y divide-border">
            {datos.frequentCustomers.map((cliente, indice) => (
              <ActivityRow
                key={`${indice}-${cliente.name}`}
                icon={<IconoDeLista icono={UserRound} />}
                title={cliente.name}
                detail={cliente.cards}
                trailing={`${numero.format(cliente.visits)} ${cliente.visits === 1 ? "visita" : "visitas"}`}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

type ConClientes = Estadisticas & Required<Pick<Estadisticas, "customers" | "visits" | "retention">>

const conClientes = (datos: Estadisticas): datos is ConClientes => Boolean(datos.customers && datos.visits && datos.retention)

/** MET-07, a hoy y sin acción todavía: solo se consulta. */
function PorRecuperar({ clientes }: { clientes: NonNullable<Estadisticas["toRecover"]> }) {
  return (
    <section aria-labelledby="recuperar-titulo" className="space-y-2 border-t border-border pt-5">
      <h3 id="recuperar-titulo" className="text-sm font-semibold text-foreground">Por recuperar ({clientes.length})</h3>
      <p className="text-xs text-muted-foreground">Clientes que solían venir y llevan más tiempo del habitual sin visitarte. Calculado a hoy.</p>
      <ul className="divide-y divide-border">
        {clientes.map((cliente, indice) => (
          <ActivityRow
            key={`${indice}-${cliente.name}`}
            icon={<IconoDeLista icono={Clock} />}
            title={cliente.name}
            detail={`${cliente.card} · ${cliente.missing === 0 ? "ya puede canjear" : cliente.missing === 1 ? "le falta 1 sello" : `le faltan ${cliente.missing} sellos`}`}
            trailing={`hace ${numero.format(cliente.daysAway)} días`}
          />
        ))}
      </ul>
    </section>
  )
}

function IconoDeLista({ icono: Icono }: { icono: LucideIcon }) {
  return (
    <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10">
      <Icono className="size-4 text-primary" />
    </div>
  )
}

/** Clientes registrados, activos, visitas, frecuencia y retención (solo administrador). */
function Clientes({ datos, dias }: { datos: ConClientes; dias: Periodo }) {
  const { customers, visits, retention, rewardEffect, previousPeriod, period } = datos
  const zona = period.timezone
  const retencion =
    retention.cohort === 0 ? `Sin clientes nuevos en los ${dias} días anteriores`
    : retention.rate === null ? `Muestra insuficiente: ${retention.cohort} de ${MUESTRA_MINIMA} clientes nuevos`
    : `${retention.returned} de ${retention.cohort} clientes con primera visita del ${rango(previousPeriod.from, previousPeriod.to, zona)} volvieron`

  return (
    <section aria-labelledby="clientes-titulo" className="space-y-3 border-t border-border pt-5">
      <h3 id="clientes-titulo" className="text-sm font-semibold text-foreground">Clientes y visitas</h3>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Dato
          etiqueta="Clientes registrados"
          valor={numero.format(customers.registered)}
          nota={`Acumulado al cierre del periodo: ${numero.format(customers.newInPeriod)} ${customers.newInPeriod === 1 ? "nuevo" : "nuevos"} · ${numero.format(customers.withActiveMembership)} con membresía vigente hoy`}
        />
        <Dato
          etiqueta="Clientes con visitas"
          valor={numero.format(customers.withVisits)}
          nota="Activos por actividad: visitaron al menos una vez en el periodo"
          cambio={<Cambio actual={customers.withVisits} anterior={customers.withVisitsPrevious} dias={dias} />}
        />
        <Dato
          etiqueta="Visitas"
          valor={numero.format(visits.total)}
          nota="Una por cliente y día local"
          cambio={<Cambio actual={visits.total} anterior={visits.previous} dias={dias} />}
        />
        <Dato
          etiqueta="Días entre visitas"
          valor={visits.interval.days === null ? "—" : `${numero.format(visits.interval.days)} días`}
          nota={visits.interval.days === null
            ? `Muestra insuficiente: ${visits.interval.sample} de ${MUESTRA_MINIMA} intervalos`
            : `Mediana de ${numero.format(visits.interval.sample)} intervalos`}
          cambio={visits.previousInterval.days === null ? undefined : (
            <span className="text-xs text-muted-foreground">Antes: {numero.format(visits.previousInterval.days)} días en los {dias} días anteriores</span>
          )}
        />
        <Dato
          etiqueta="Clientes nuevos que volvieron"
          valor={retention.rate === null ? "—" : `${Math.round(retention.rate * 100)}%`}
          nota={retencion}
        />
        {/* MET-04 solo aparece si los datos lo muestran; si no, no se dice nada. */}
        {rewardEffect?.visible && rewardEffect.near.days !== null && rewardEffect.rest.days !== null && (
          <Dato
            etiqueta="Cerca del premio vuelven en"
            valor={`${numero.format(rewardEffect.near.days)} días`}
            nota={`Cuando les faltan 1 o 2 sellos; con 3 o más, en ${numero.format(rewardEffect.rest.days)} días. Últimos ${VENTANA_DEL_PREMIO} días.`}
          />
        )}
      </dl>
    </section>
  )
}

function Dato({ etiqueta, valor, nota, cambio }: { etiqueta: string; valor: string; nota?: string; cambio?: ReactNode }) {
  return (
    <div className="space-y-1">
      <dt className="text-sm text-muted-foreground">{etiqueta}</dt>
      <dd className="text-2xl font-bold tracking-tight text-foreground tabular-nums">{valor}</dd>
      {nota && <dd className="text-xs text-muted-foreground">{nota}</dd>}
      {/* text-xs en el dd para que el renglón no herede el alto del texto base. */}
      {cambio && <dd className="text-xs">{cambio}</dd>}
    </div>
  )
}

/** Cambio frente al periodo anterior: flecha, signo y texto, sin depender del color. */
function Cambio({ actual, anterior, dias }: { actual: number; anterior: number; dias: Periodo }) {
  const cambio = variacion(actual, anterior)
  if (cambio.tipo === "sin-datos") return null
  const contra = `los ${dias} días anteriores`
  if (cambio.tipo === "sin-porcentaje") {
    return <span className="text-xs text-muted-foreground">Antes: {numero.format(cambio.anterior)} en {contra}</span>
  }
  const Icono = cambio.valor > 0 ? ArrowUp : cambio.valor < 0 ? ArrowDown : Minus
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground">
      <Icono aria-hidden="true" className="size-3.5 shrink-0" />
      {cambio.valor === 0 ? `Igual que ${contra}` : `${cambio.valor > 0 ? "+" : "−"}${Math.abs(cambio.valor)}% frente a ${contra}`}
    </span>
  )
}

function rango(desde: string, hasta: string, zona: string) {
  return new Intl.DateTimeFormat("es-MX", { timeZone: zona, day: "numeric", month: "short", year: "numeric" }).formatRange(new Date(desde), new Date(hasta))
}

function descargar(datos: Estadisticas) {
  const zona = datos.period.timezone
  const url = URL.createObjectURL(new Blob([csvDeEstadisticas(datos)], { type: "text/csv;charset=utf-8" }))
  const enlace = document.createElement("a")
  enlace.href = url
  enlace.download = `estadisticas-${fechaEnZona(datos.period.from, zona)}-a-${fechaEnZona(datos.period.to, zona)}.csv`
  enlace.click()
  // El clic ya entregó el archivo al navegador; soltar la URL después.
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}
