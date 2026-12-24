// Patrón y catálogo de Koda Fidelity (temas-de-tarjeta y patron-de-iconos).
export const NOMBRES_DE_TEMA: Record<string, string> = {
  panaderia: "Panadería",
  taqueria: "Taquería",
  cafeteria: "Cafetería",
  hamburguesas: "Hamburguesas",
  pizzeria: "Pizzería",
  barberia: "Barbería",
  "salon-belleza": "Salón de belleza",
  gimnasio: "Gimnasio",
  futbol: "Fútbol",
  sushi: "Sushi",
  veterinaria: "Veterinaria",
  farmacia: "Farmacia",
  heladeria: "Heladería",
  navidad: "Navidad",
}

export const ICONOS_POR_GIRO: Record<string, readonly string[]> = {
  panaderia: ["croissant", "wheat", "cookie", "cake"],
  taqueria: ["flame", "citrus", "leaf", "utensils"],
  cafeteria: ["coffee", "croissant", "cookie", "milk"],
  hamburguesas: ["sandwich", "flame", "cup-soda", "utensils-crossed"],
  pizzeria: ["pizza", "flame", "leaf", "citrus"],
  barberia: ["scissors", "paintbrush", "droplet", "sparkles"],
  "salon-belleza": ["sparkles", "scissors", "droplet", "heart"],
  gimnasio: ["dumbbell", "timer", "trophy", "flame"],
  futbol: ["trophy", "target", "medal", "flag"],
  sushi: ["fish", "leaf", "utensils-crossed", "droplet"],
  veterinaria: ["paw-print", "bone", "heart", "stethoscope"],
  farmacia: ["pill", "cross", "syringe", "thermometer"],
  heladeria: ["ice-cream-cone", "ice-cream-bowl", "cherry", "candy"],
  // De temporada, no de giro: es Lite para que cualquier negocio la use en diciembre.
  navidad: ["tree-pine", "snowflake", "gift", "candy-cane"],
}

export const POSICIONES = [
  { x: 34, y: 30, tamano: 30, giro: -14 },
  { x: 104, y: 52, tamano: 22, giro: 20 },
  { x: 60, y: 96, tamano: 26, giro: 10 },
  { x: 118, y: 112, tamano: 18, giro: -26 },
  { x: 22, y: 120, tamano: 16, giro: 34 },
  { x: 126, y: 22, tamano: 16, giro: 6 },
]

export const LADO = 150

/** El diseño dibuja a 1.7 sobre un viewBox de 24. */
export function grosor(tamano: number): number {
  return (1.7 * 24) / tamano
}


export const suggestedColors: Readonly<Partial<Record<string, string>>> = {
  barberia: "#1e3a5f",
  cafeteria: "#704226",
  farmacia: "#0f6562",
  futbol: "#216247",
  gimnasio: "#4b3b74",
  hamburguesas: "#8a451b",
  heladeria: "#943d71",
  navidad: "#14532d",
  panaderia: "#8b5519",
  pizzeria: "#8a3826",
  "salon-belleza": "#774382",
  sushi: "#a1283a",
  taqueria: "#4b642b",
  veterinaria: "#17647c",
}
