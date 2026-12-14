"use client"

export function Switch({ checked, onCheckedChange, label, disabled }: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button type="button" role="switch" aria-label={label} aria-checked={checked}
      disabled={disabled} onClick={() => onCheckedChange(!checked)}
      className="group inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-border bg-muted-foreground/40 p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 aria-checked:bg-primary">
      <span aria-hidden className="size-4.5 rounded-full bg-white shadow-sm transition-transform group-aria-checked:translate-x-5 motion-reduce:transition-none" />
    </button>
  )
}
