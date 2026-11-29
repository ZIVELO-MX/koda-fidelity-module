"use client"

import { useState, useEffect, Suspense, useCallback, useRef } from "react"
import Image from "next/image"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { QRScanner } from "@/components/scan/qr-scanner"
import {
  Camera,
  Stamp,
  Check,
  Gift,
  ArrowLeft,
  Search,
  User,
  X,
  Loader2,
  Scan,
  AlertTriangle,
} from "lucide-react"
import { daysUntilExpiry } from "@/lib/card-utils"
import { getCardIcon } from "@/lib/card-icons"
import { clienteEscaneado, parseClientesResponse, type ClienteBuscado } from "@/lib/clientes-buscados"
import { derivarMarca } from "@/lib/color-marca"
import { ejecutarSellado, SelladoRechazado } from "@/lib/sellado"

type SearchCustomer = ClienteBuscado

type FalloDeBusqueda = {
  mensaje: string
  accion?: string
  requestId?: string
  reintentable: boolean
}

type ScanState = "idle" | "scanning" | "found" | "stamped" | "redeemed"

function ScanPageInner() {
  const searchParams = useSearchParams()
  const cardIdFilter = searchParams.get("cardId")
  const [scanState, setScanState] = useState<ScanState>("idle")
  const [selectedCustomer, setSelectedCustomer] = useState<SearchCustomer | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [searchResults, setSearchResults] = useState<SearchCustomer[]>([])
  const [searching, setSearching] = useState(false)
  // Una lista vacía y una búsqueda que falló no son lo mismo: antes las dos
  // pintaban "No se encontraron clientes", así que una sesión caída, un permiso
  // que falta o un contrato roto se veían como un cliente que no existe.
  const [searchError, setSearchError] = useState<FalloDeBusqueda | null>(null)
  const [searchTotal, setSearchTotal] = useState(0)
  const [searchPage, setSearchPage] = useState(1)
  const [actionLoading, setActionLoading] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [milestoneClaim, setMilestoneClaim] = useState<{ id: string; label: string; iconName: string | null } | null>(null)
  // La cámara abre sola: sellar es la razón por la que se entra a esta pantalla.
  const [useCamera, setUseCamera] = useState(true)
  const [cameraError, setCameraError] = useState<string | null>(null)

  const requestInFlight = useRef<AbortController | null>(null)

  const buscar = useCallback(
    async (pagina: number, acumular: boolean) => {
      requestInFlight.current?.abort()
      const request = new AbortController()
      requestInFlight.current = request
      setSearching(true)
      setSearchError(null)
      try {
        const params = new URLSearchParams({ q: searchQuery, page: String(pagina) })
        if (cardIdFilter) params.set("cardId", cardIdFilter)

        let res: Response
        try {
          res = await fetch(`/api/customers?${params}`, { signal: request.signal })
        } catch {
          if (request.signal.aborted) return
          setSearchError({ mensaje: "No hay conexión con el servidor.", reintentable: true })
          return
        }

        const cuerpo = await res.json().catch(() => null)
        if (request.signal.aborted) return

        if (!res.ok) {
          const sobre = (cuerpo ?? {}) as { error?: string; action?: string; requestId?: string; retryable?: boolean }
          setSearchError({
            mensaje:
              res.status === 401
                ? "Tu sesión expiró."
                : res.status === 403
                  ? "Tu cuenta no tiene permiso para ver los clientes."
                  : res.status >= 500
                    ? "El servidor no pudo completar la búsqueda."
                    : sobre.error || "No pudimos buscar clientes.",
            accion:
              res.status === 401
                ? "Vuelve a entrar y repite la búsqueda."
                : res.status === 403
                  ? "Pídele a un administrador que te dé acceso."
                  : sobre.action,
            requestId: sobre.requestId ?? res.headers.get("x-request-id") ?? undefined,
            reintentable: sobre.retryable ?? res.status >= 500,
          })
          return
        }

        // El contrato se valida: si la respuesta no trae `items`, es un fallo de
        // contrato y se dice, en vez de pintar una lista vacía.
        const pagina_ = parseClientesResponse(cuerpo)
        setSearchTotal(pagina_.total)
        setSearchPage(pagina_.page)
        setSearchResults((previos) => (acumular ? [...previos, ...pagina_.items] : pagina_.items))
      } catch (err) {
        setSearchError({
          mensaje: "La respuesta del servidor no tiene la forma esperada.",
          accion: err instanceof Error ? err.message : undefined,
          reintentable: false,
        })
      } finally {
        if (!request.signal.aborted) setSearching(false)
      }
    },
    [searchQuery, cardIdFilter],
  )

  useEffect(() => {
    if (!searchQuery.trim()) {
      queueMicrotask(() => {
        setSearchResults([])
        setSearching(false)
        setSearchError(null)
        setSearchTotal(0)
      })
      return
    }

    const timer = setTimeout(() => {
      void buscar(1, false)
    }, 300)

    return () => {
      clearTimeout(timer)
      requestInFlight.current?.abort()
    }
  }, [searchQuery, cardIdFilter, buscar])

  const handleScanResult = async (customerId: string) => {
    setScanState("scanning")
    setCameraError(null)
    setActionError(null)
    setUseCamera(false)

    try {
      const res = await fetch(`/api/join?id=${encodeURIComponent(customerId)}`)
      if (!res.ok) {
        const details = await res.json().catch(() => null)
        if (res.status === 409 && typeof details?.error === "string") throw new Error(details.error)
        if (res.status === 401) throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.")
        if (res.status === 404) throw new Error("Este QR no corresponde a un cliente de tu negocio.")
        throw new Error("No pudimos consultar el QR. Intenta de nuevo o busca por nombre.")
      }
      const data = await res.json()
      setSelectedCustomer(clienteEscaneado(data.customer))
      setScanState("found")
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Error al buscar cliente")
      setScanState("idle")
    }
  }

  // La acción se pide, no se adivina: la pantalla ofrece sellar y canjear, y
  // quien sella elige. El tipo viaja explícito al servidor.
  const ejecutar = async (type: "stamp" | "redeem") => {
    if (!selectedCustomer || selectedCustomer.operationUnavailable) return
    setActionLoading(true)
    setActionError(null)

    try {
      const data = await ejecutarSellado(selectedCustomer.id, type)

      if (data.event === "redeem") {
        setSelectedCustomer({ ...selectedCustomer, stamps: 0 })
        setScanState("redeemed")
      } else {
        setSelectedCustomer({ ...selectedCustomer, stamps: selectedCustomer.stamps + 1 })
        setMilestoneClaim(data.milestoneClaim ?? null)
        setScanState("stamped")
      }
    } catch (err) {
      if (err instanceof SelladoRechazado) {
        if (err.status === 401 || err.status === 403) {
          setActionError(err.status === 401
            ? "Tu sesión expiró. Vuelve a iniciar sesión."
            : "Tu cuenta no tiene permiso para realizar esta operación.")
          return
        }
        if (err.status === 404 || err.status === 423 || (err.status === 400 && err.message === "Esta tarjeta ya venció.")) {
          setSelectedCustomer({ ...selectedCustomer, operationUnavailable: err.message })
          return
        }
      }
      setActionError(err instanceof Error ? err.message : "No fue posible procesar la operación.")
    } finally {
      setActionLoading(false)
    }
  }

  const resetScan = () => {
    setScanState("idle")
    setSelectedCustomer(null)
    setSearchQuery("")
    setSearchResults([])
    setActionError(null)
    setMilestoneClaim(null)
    setCameraError(null)
    setUseCamera(true)
  }

  const selectCustomer = (customer: SearchCustomer) => {
    setActionError(null)
    setSelectedCustomer(customer)
    setScanState("found")
  }

  const marca = selectedCustomer ? derivarMarca(selectedCustomer.cardBrandColor) : null

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b border-border bg-card sticky top-0 z-10">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center justify-between">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-5 w-5" />
            <span className="text-sm">Panel</span>
          </Link>
          <div className="flex items-center gap-2">
            <Image
              src="/short-logo.svg"
              alt="Koda"
              width={32}
              height={32}
              className="size-8 shrink-0"
            />
            <span className="font-semibold text-foreground">Escáner de Sellos</span>
          </div>
          <div className="w-20" />
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          {scanState === "idle" && (
            <div className="space-y-6">
              <div className="space-y-3">
                {useCamera && (
                  <QRScanner
                    onScan={handleScanResult}
                    onError={(err) => {
                      // Si la cámara falló, se apaga: así el botón ofrece
                      // reintentar en vez de decir que sigue encendida.
                      setCameraError(err)
                      setUseCamera(false)
                    }}
                  />
                )}

                {/* No poder abrir la cámara no es un error de quien sella: es un
                    estado con salida, y la salida es buscar por nombre. */}
                {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
                {cameraError && (
                  <div
                    role="status"
                    className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-300"
                  >
                    <p className="font-medium">{cameraError}</p>
                    <p className="mt-0.5">Puedes sellar buscando al cliente por su nombre.</p>
                  </div>
                )}

                {/* El botón solo apaga la cámara, o la recupera cuando el permiso
                    falló. Abrirla no es una decisión que haya que tomar cada vez. */}
                <Button
                  onClick={() => {
                    setCameraError(null)
                    setUseCamera(!useCamera)
                  }}
                  variant="outline"
                  className="w-full min-h-11"
                  size="lg"
                >
                  {useCamera ? (
                    <>
                      <Scan className="h-5 w-5 mr-2" />
                      Apagar cámara
                    </>
                  ) : (
                    <>
                      <Camera className="h-5 w-5 mr-2" />
                      {cameraError ? "Reintentar cámara" : "Encender cámara"}
                    </>
                  )}
                </Button>
              </div>

              <div className="space-y-3">
                <label htmlFor="buscar-cliente" className="text-sm font-medium text-foreground">
                  Buscar por nombre
                </label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="buscar-cliente"
                    placeholder="Nombre del cliente"
                    className="pl-10"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                {searching && searchResults.length === 0 && (
                  <div className="flex items-center justify-center p-4">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                )}

                {searchResults.length > 0 && (
                  <div className="bg-card rounded-xl border border-border overflow-hidden">
                    <div className="divide-y divide-border">
                      {searchResults.map((customer) => (
                        <button
                          key={customer.id}
                          onClick={() => selectCustomer(customer)}
                          className="w-full p-4 flex items-center justify-between hover:bg-muted/50 transition-colors text-left"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                              <User className="h-5 w-5 text-primary" />
                            </div>
                            <div>
                              <p className="font-medium text-foreground">{customer.name}</p>
                              <p className="text-xs text-muted-foreground">{customer.cardName}</p>
                              {customer.operationUnavailable && (
                                <p className="text-xs text-destructive">{customer.operationUnavailable}</p>
                              )}
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-medium text-foreground">
                              {customer.stamps}/{customer.maxStamps}
                            </p>
                            <p className="text-xs text-muted-foreground">sellos</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {searchError && (
                  <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
                    <p className="text-sm font-medium text-foreground">{searchError.mensaje}</p>
                    {searchError.accion && (
                      <p className="mt-1 text-sm text-muted-foreground">{searchError.accion}</p>
                    )}
                    {searchError.reintentable && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-3 min-h-10"
                        onClick={() => void buscar(1, false)}
                      >
                        Reintentar
                      </Button>
                    )}
                    {searchError.requestId && (
                      <p className="mt-3 text-xs text-muted-foreground">
                        Referencia para soporte: <span className="font-mono">{searchError.requestId}</span>
                      </p>
                    )}
                  </div>
                )}

                {/* La API pagina, así que la lista puede estar recortada. Decirlo
                    y dejar traer el resto es más honesto que enseñar veinte y
                    callar que hay cuarenta. */}
                {!searchError && searchResults.length > 0 && searchResults.length < searchTotal && (
                  <div className="space-y-2 text-center">
                    <p className="text-xs text-muted-foreground">
                      {searchResults.length} de {searchTotal} clientes
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-10"
                      disabled={searching}
                      onClick={() => void buscar(searchPage + 1, true)}
                    >
                      Ver más resultados
                    </Button>
                  </div>
                )}

                {!searching && !searchError && searchQuery && searchResults.length === 0 && (
                  <p className="p-4 text-sm text-muted-foreground text-center">
                    No se encontraron clientes
                  </p>
                )}
              </div>
            </div>
          )}

          {scanState === "scanning" && (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          )}

          {scanState === "found" && selectedCustomer && (
            <div className="space-y-6">
              <div className="bg-card rounded-2xl p-6 border border-border">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
                      <User className="h-7 w-7 text-primary" />
                    </div>
                    <div>
                      <p className="font-semibold text-lg text-foreground">{selectedCustomer.name}</p>
                      <p className="text-sm text-muted-foreground">{selectedCustomer.cardName}</p>
                    </div>
                  </div>
                  <button
                    onClick={resetScan}
                    className="p-2 hover:bg-muted rounded-lg transition-colors"
                    aria-label="Cerrar"
                  >
                    <X className="h-5 w-5 text-muted-foreground" />
                  </button>
                </div>

                <div className="mb-6">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-muted-foreground">Progreso</span>
                    <span className="text-sm font-medium text-foreground">
                      {selectedCustomer.stamps}/{selectedCustomer.maxStamps} sellos
                    </span>
                  </div>
                  <div className="grid grid-cols-10 gap-1.5">
                    {Array.from({ length: selectedCustomer.maxStamps }).map((_, i) => (
                      <div
                        key={i}
                        className={`aspect-square rounded-lg ${i < selectedCustomer.stamps ? "" : "bg-muted border border-border"}`}
                        style={i < selectedCustomer.stamps ? { backgroundColor: selectedCustomer.cardBrandColor } : undefined}
                      />
                    ))}
                  </div>
                </div>

                {selectedCustomer.operationUnavailable ? (
                  <p role="status" className="text-sm text-destructive">{selectedCustomer.operationUnavailable}</p>
                ) : selectedCustomer.stamps >= selectedCustomer.maxStamps ? (
                  <div className="bg-green-50 border border-green-200 rounded-xl p-4 flex items-center gap-3 dark:bg-green-950/30 dark:border-green-800">
                    <Gift className="h-6 w-6 text-green-600 dark:text-green-400" />
                    <div>
                      <p className="font-medium text-green-800 dark:text-green-300">¡Recompensa Lista!</p>
                      {/* green-600 sobre green-50 daba 3.15:1; green-700 da 4.79:1. */}
                      <p className="text-sm text-green-700 dark:text-green-400">El cliente puede canjear su recompensa</p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl p-4 flex items-center gap-3" style={{ backgroundColor: marca?.soft }}>
                    <Stamp className="h-6 w-6" style={{ color: marca?.ink }} />
                    <div>
                      <p className="font-medium text-foreground">
                        {selectedCustomer.maxStamps - selectedCustomer.stamps} más para la meta
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Agrega un sello por esta visita
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {actionError && (
                <p className="text-sm text-red-500 text-center">{actionError}</p>
              )}

              {(() => {
                const completa = selectedCustomer.stamps >= selectedCustomer.maxStamps
                return (
                  <div className="space-y-3">
                    <Button
                      onClick={() => ejecutar("stamp")}
                      disabled={actionLoading || completa || Boolean(selectedCustomer.operationUnavailable)}
                      size="lg"
                      variant={completa ? "outline" : "default"}
                      className="w-full h-16 text-lg"
                      style={completa ? undefined : { backgroundColor: marca?.base, color: marca?.texto }}
                    >
                      {actionLoading ? (
                        <Loader2 className="h-6 w-6 mr-3 animate-spin" />
                      ) : (
                        <Stamp className="h-6 w-6 mr-3" />
                      )}
                      Agregar Sello
                    </Button>

                    {completa && (
                      <p className="text-sm text-muted-foreground text-center">
                        La tarjeta está llena. Canjea la recompensa para volver a sellar.
                      </p>
                    )}

                    <Button
                      onClick={() => ejecutar("redeem")}
                      disabled={actionLoading || !completa || Boolean(selectedCustomer.operationUnavailable)}
                      size="lg"
                      variant={completa ? "default" : "outline"}
                      className="w-full h-12 text-base"
                      style={completa ? { backgroundColor: "#15803d", color: "#FFFFFF" } : undefined}
                    >
                      <Gift className="h-5 w-5 mr-3" />
                      Canjear Recompensa
                    </Button>

                    {!completa && (
                      <p className="text-sm text-muted-foreground text-center">
                        Faltan {selectedCustomer.maxStamps - selectedCustomer.stamps} sellos para poder canjear.
                      </p>
                    )}
                  </div>
                )
              })()}
            </div>
          )}

          {(scanState === "stamped" || scanState === "redeemed") && selectedCustomer && (
            <div className="text-center space-y-6">
              <div
                className="w-24 h-24 rounded-full flex items-center justify-center mx-auto"
                style={scanState === "redeemed"
                  ? { backgroundColor: "#dcfce7" }
                  : { backgroundColor: marca?.soft }
                }
              >
                {scanState === "redeemed" ? (
                  <Gift className="h-12 w-12 text-green-600" />
                ) : (
                  <Check className="h-12 w-12" style={{ color: marca?.ink }} />
                )}
              </div>

              <div>
                <h2 className="text-2xl font-bold text-foreground mb-2">
                  {scanState === "redeemed" ? "¡Recompensa Canjeada!" : "¡Sello Agregado!"}
                </h2>
                <p className="text-muted-foreground">
                  {scanState === "redeemed"
                    ? `${selectedCustomer.name} ha canjeado su recompensa`
                    : `${selectedCustomer.name} ahora tiene ${selectedCustomer.stamps} sellos`}
                </p>
              </div>

              {scanState === "stamped" && (
                <div className="bg-card rounded-xl p-4 border border-border">
                  <div className="grid grid-cols-10 gap-1.5">
                    {Array.from({ length: selectedCustomer.maxStamps }).map((_, i) => (
                      <div
                        key={i}
                        className={`aspect-square rounded-lg ${i >= selectedCustomer.stamps ? "bg-muted border border-border" : ""}`}
                        style={{
                          ...(i < selectedCustomer.stamps ? { backgroundColor: selectedCustomer.cardBrandColor } : {}),
                          ...(i === selectedCustomer.stamps - 1 ? { outline: `2px solid ${selectedCustomer.cardBrandColor}`, outlineOffset: "2px" } : {}),
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* El bono se anuncia en la propia pantalla. Un diálogo bloqueante
                  obligaba a despacharlo antes de seguir atendiendo. */}
              {milestoneClaim && (() => {
                const milestoneIcon = getCardIcon(milestoneClaim.iconName)
                const MilestoneIconComp = milestoneIcon?.Icon
                return (
                  <div
                    role="status"
                    className="anuncio-entra flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left dark:border-amber-800 dark:bg-amber-950/20"
                  >
                    <div
                      className="w-11 h-11 rounded-full flex items-center justify-center shrink-0"
                      style={{ backgroundColor: selectedCustomer.cardBrandColor }}
                    >
                      {MilestoneIconComp ? (
                        <MilestoneIconComp className="h-6 w-6 text-white" />
                      ) : (
                        <Gift className="h-6 w-6 text-white" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-amber-800 dark:text-amber-300">
                        Bono sorpresa: {milestoneClaim.label}
                      </p>
                      <p className="text-sm text-amber-700 dark:text-amber-400">
                        Avísale a {selectedCustomer.name} antes de que se vaya.
                      </p>
                    </div>
                  </div>
                )
              })()}

              {scanState === "stamped" && (() => {
                const days = daysUntilExpiry(selectedCustomer.cardExpiresAt)
                if (days === null || days > 3) return null
                return (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      {days === 0
                        ? "Esta tarjeta vence hoy — avisa al cliente."
                        : `Esta tarjeta vence en ${days} día${days !== 1 ? "s" : ""} — avisa al cliente.`}
                    </span>
                  </div>
                )
              })()}

              <Button
                onClick={resetScan}
                size="lg"
                className="w-full text-white"
                style={{ backgroundColor: selectedCustomer.cardBrandColor }}
              >
                Escanear Siguiente Cliente
              </Button>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

export default function ScanPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>}>
      <ScanPageInner />
    </Suspense>
  )
}
