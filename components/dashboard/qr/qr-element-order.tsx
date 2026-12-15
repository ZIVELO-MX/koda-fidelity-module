import { useId, useRef, useState, type PointerEvent, type ReactNode } from "react"
import { GripVertical } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { QrElement } from "./qr-artwork"

const labels: Record<QrElement, string> = {
  title: "Título del negocio",
  primary: "Mensaje principal",
  qr: "Código QR",
  secondary: "Mensaje secundario",
}

export type QrDropTarget = { item: QrElement; after: boolean }

export function FidelityQrElementOrder({ order, onMove, renderElement }: {
  order: readonly QrElement[]
  onMove: (item: QrElement, target: QrDropTarget) => void
  renderElement: (item: QrElement, grip: ReactNode) => ReactNode
}) {
  const hintId = useId()
  const list = useRef<HTMLOListElement>(null)
  const pointer = useRef<{ item: QrElement; id: number } | null>(null)
  const [target, setTarget] = useState<QrDropTarget>()
  const [dragged, setDragged] = useState<QrElement>()
  const [announcement, setAnnouncement] = useState("")

  function targetAt(event: PointerEvent, item: QrElement) {
    const container = list.current
    const bounds = container?.getBoundingClientRect()
    if (!container || !bounds || event.clientX < bounds.left || event.clientX > bounds.right
      || event.clientY < bounds.top || event.clientY > bounds.bottom) return
    const row = Array.from(container.querySelectorAll<HTMLElement>(":scope > li")).find(
      element => element.getBoundingClientRect().bottom >= event.clientY,
    )
    if (!row) return
    const targetItem = row.dataset.qrOrderItem as QrElement
    if (targetItem === item) return
    const rowBounds = row.getBoundingClientRect()
    return { item: targetItem, after: event.clientY >= rowBounds.top + rowBounds.height / 2 }
  }

  function finish(item: QrElement, destination: QrDropTarget) {
    onMove(item, destination)
    setAnnouncement(`${labels[item]} ${destination.after ? "después de" : "antes de"} ${labels[destination.item]}.`)
  }

  function clear() {
    pointer.current = null
    setDragged(undefined)
    setTarget(undefined)
  }

  return (
    <div>
      <p id={hintId} className="sr-only">Arrastra el asa o usa las flechas arriba y abajo para reordenar.</p>
      <p className="sr-only" role="status">{announcement}</p>
      <ol ref={list} aria-label="Elementos de la pieza" className="grid gap-3">
        {order.map((item, index) => {
          const grip = (
            <Button type="button" variant="ghost" size="icon-sm" data-qr-grip={item}
              className="shrink-0 touch-none cursor-grab text-muted-foreground active:cursor-grabbing"
              aria-label={`Reordenar ${labels[item]}`} aria-describedby={hintId} aria-keyshortcuts="ArrowUp ArrowDown"
              title="Arrastra para reordenar"
              onKeyDown={event => {
                if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
                event.preventDefault()
                const after = event.key === "ArrowDown"
                const neighbor = order[index + (after ? 1 : -1)]
                if (!neighbor) return
                finish(item, { item: neighbor, after })
                requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>(`[data-qr-grip="${item}"]`)?.focus())
              }}
              onPointerDown={event => {
                if (event.button !== 0 || pointer.current) return
                event.currentTarget.setPointerCapture(event.pointerId)
                pointer.current = { item, id: event.pointerId }
                setDragged(item)
              }}
              onPointerMove={event => {
                if (pointer.current?.id === event.pointerId) setTarget(targetAt(event, item))
              }}
              onPointerUp={event => {
                if (pointer.current?.id !== event.pointerId) return
                const destination = targetAt(event, item)
                if (destination) finish(item, destination)
                clear()
              }}
              onPointerCancel={clear}
              onLostPointerCapture={clear}>
              <GripVertical aria-hidden />
            </Button>
          )

          return (
            <li key={item} data-qr-order-item={item}
              className={cn("relative min-w-0", dragged === item && "opacity-60",
                target?.item === item && "after:pointer-events-none after:absolute after:inset-x-0 after:h-0.5 after:rounded-full after:bg-primary",
                target?.item === item && (target.after ? "after:-bottom-1.5" : "after:-top-1.5"))}>
              {renderElement(item, grip)}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
