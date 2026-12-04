import type { ReactNode } from "react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { cn } from "@/lib/utils"

export function Disclosure({ title, description, children, className, open, onOpenChange }: {
  title: string
  description?: string
  children: ReactNode
  className?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  return (
    <Accordion type="single" collapsible value={open === undefined ? undefined : open ? "content" : ""}
      onValueChange={onOpenChange && ((value) => onOpenChange(value === "content"))} className={cn("rounded-2xl border border-border bg-card", className)}>
      <AccordionItem value="content">
        <AccordionTrigger className="min-h-11 items-center px-4 py-4 hover:no-underline sm:px-6">
          <span className="min-w-0">
            <span className="block font-medium text-foreground">{title}</span>
            {description && <span className="block text-xs text-muted-foreground">{description}</span>}
          </span>
        </AccordionTrigger>
        <AccordionContent className="border-t border-border px-4 py-4 sm:px-6">{children}</AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}
