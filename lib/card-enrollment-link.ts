import { toast } from "sonner"

export function enrollmentUrl(origin: string, cardId: string) {
  return origin ? `${origin}/join/${encodeURIComponent(cardId)}` : ""
}

export async function copyEnrollment(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    toast.success("Link de registro copiado.")
  } catch {
    toast.error("No se pudo copiar el link. Selecciona la URL manualmente.")
  }
}

export async function shareEnrollment(url: string, title: string) {
  try {
    if (navigator.share) {
      await navigator.share({ title, url })
      return
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return
  }
  await copyEnrollment(url)
}
