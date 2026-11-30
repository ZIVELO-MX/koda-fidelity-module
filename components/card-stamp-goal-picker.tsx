import { cn } from "@/lib/utils"

const stampGoals = [5, 8, 10, 12, 15]

export function CardStampGoalPicker({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium text-foreground">Sellos para la recompensa</legend>
      <div className="flex flex-wrap gap-2">
        {stampGoals.map((goal) => (
          <button key={goal} type="button" aria-pressed={value === goal} onClick={() => onChange(goal)}
            className={cn(
              "min-h-11 min-w-12 rounded-xl border px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              value === goal
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:border-primary/60",
            )}>
            {goal}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
