export const localDemoEvents = [
  { id: "pro-to-lite", label: "Cambiar de Pro a Lite" },
  { id: "lite-to-pro", label: "Cambiar de Lite a Pro" },
  { id: "pro-ending", label: "Mes Pro por terminar" },
  { id: "pro-ended", label: "Mes Pro terminado" },
  { id: "historical-notice", label: "Aviso de un cambio anterior" },
  { id: "reset", label: "Restablecer escenario" },
] as const

export type LocalDemoEvent = typeof localDemoEvents[number]["id"]
export type LocalDemoEventResult = { message?: string; error?: string }
