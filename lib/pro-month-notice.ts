import { fechaLocal } from "@/lib/dia-local"

export type ProMonthNotice = { title: string; description: string }

export function getProMonthNotice(end: Date | null, timezone: string, now = new Date()): ProMonthNotice | null {
  if (!end || end.getTime() - now.getTime() > 7 * 24 * 60 * 60 * 1000) return null

  const ended = fechaLocal(now, timezone) > fechaLocal(end, timezone)
  const date = new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: timezone }).format(end)
  return {
    title: ended ? "Tu mes Pro terminó" : "Tu mes Pro está por terminar",
    description: `Tu mes Pro ${ended ? "terminó" : "termina"} el ${date}. Seguirás teniendo acceso a Pro hasta que el equipo de Koda aplique un cambio de plan.`,
  }
}
