import type { PrismaClient } from "@prisma/client"
import { inicioDelDia } from "../lib/dia-local"
import { localDemoPassword } from "../lib/local-demo-accounts"
import { ensureSeedAuthUser } from "../prisma/seed-auth"

type SeedAuthAdmin = Parameters<typeof ensureSeedAuthUser>[0]

/**
 * Fixture de Estadísticas para el entorno local. Las fechas son relativas a
 * hoy, en la zona del negocio, y nunca caen hoy ni en los días que el periodo
 * anterior corta a la misma hora (hace 7, 30 y 90 días), así que las cifras no
 * dependen de la hora en que se corre. Volver a correrlo reemplaza la
 * actividad de estos dos negocios y no duplica nada. Cifras esperadas: SDD
 * `docs/sdd/1.3.0-estadisticas-mvp.md`.
 */

export const cuentasDeEstadisticas = {
  conDatos: { email: "stats.local@dev.invalid", name: "Admin de Estadísticas" },
  vacio: { email: "empty.local@dev.invalid", name: "Admin sin actividad" },
} as const

const ZONA = "America/Mexico_City"
const NEGOCIO = "business-local-estadisticas"
const VACIO = "business-local-vacio"
const CAFE = "card-local-estadisticas-cafe"
const POSTRES = "card-local-estadisticas-postres"

type Evento = { tipo: "stamp" | "redeem" | "completion"; dia: number; hora?: string; tarjeta?: string }
type Cliente = { id: string; nombre: string; correo: string | null; altaHace: number; activo?: boolean; eventos: Evento[] }

const sello = (dia: number, hora?: string, tarjeta?: string): Evento => ({ tipo: "stamp", dia, hora, tarjeta })

const clientes: Cliente[] = [
  // Doce clientes nuevos hace 45 días; cinco vuelven hace 20. Más uno (Sofía) da la cohorte de 13.
  ...Array.from({ length: 12 }, (_, i): Cliente => ({
    id: `cust-stats-c${String(i + 1).padStart(2, "0")}`,
    nombre: `Cliente nuevo ${i + 1}`,
    correo: `nuevo${i + 1}.stats@dev.invalid`,
    altaHace: 45,
    eventos: i < 5 ? [sello(45), sello(20)] : [sello(45)],
  })),
  // Tres sellos el mismo día, una tarjeta llenada y un canje. Su segunda
  // membresía, con el correo en mayúsculas, sella el mismo día que la primera.
  { id: "cust-stats-ana", nombre: "Ana Núñez", correo: "ana.stats@dev.invalid", altaHace: 80, eventos: [
    sello(70), sello(50), sello(28), sello(21, "10:00"), sello(21, "13:00"), sello(21, "18:00"),
    { tipo: "completion", dia: 21, hora: "18:00" }, sello(14), { tipo: "redeem", dia: 6 }, sello(6, "12:05"), sello(2),
  ] },
  { id: "cust-stats-ana-postres", nombre: "Ana Núñez", correo: "ANA.stats@dev.invalid ", altaHace: 15, eventos: [sello(14, "15:00", POSTRES)] },
  // Un canje sin sello ese día también es visita.
  { id: "cust-stats-jose", nombre: 'José "Pepe" Ruiz', correo: "jose.stats@dev.invalid", altaHace: 80, eventos: [
    sello(65), sello(35), sello(24), { tipo: "completion", dia: 24 }, { tipo: "redeem", dia: 10 }, sello(4),
  ] },
  // 23:30 y 00:10 locales: dos días aquí, el mismo día en UTC.
  { id: "cust-stats-sofia", nombre: "Sofía Ortega", correo: "sofia.stats@dev.invalid", altaHace: 80, eventos: [sello(40), sello(3, "23:30"), sello(2, "00:10")] },
  { id: "cust-stats-luis", nombre: "Luis sin correo", correo: null, altaHace: 8, eventos: [] },
  // Dada de baja: cuenta como registrada y sus visitas pasadas cuentan.
  { id: "cust-stats-marta", nombre: "Marta (baja)", correo: "marta.stats@dev.invalid", altaHace: 90, activo: false, eventos: [sello(60)] },
]

export async function prepararEstadisticasLocales(prisma: PrismaClient, auth: SeedAuthAdmin, ahora = new Date()) {
  const [conDatos, vacio] = [
    await ensureSeedAuthUser(auth, cuentasDeEstadisticas.conDatos, localDemoPassword),
    await ensureSeedAuthUser(auth, cuentasDeEstadisticas.vacio, localDemoPassword),
  ]
  const instante = (dia: number, hora = "12:00") => {
    const [h, m] = hora.split(":").map(Number)
    return new Date(inicioDelDia(ahora, ZONA, dia).getTime() + (h * 60 + m) * 60_000)
  }

  await prisma.$transaction(async tx => {
    for (const [id, name, cuenta, authUserId] of [
      [NEGOCIO, "Café Estadísticas", cuentasDeEstadisticas.conDatos, conDatos],
      [VACIO, "Negocio sin actividad", cuentasDeEstadisticas.vacio, vacio],
    ] as const) {
      await tx.business.upsert({ where: { id }, create: { id, name, email: cuenta.email, timezone: ZONA }, update: { timezone: ZONA } })
      await tx.user.upsert({
        where: { authUserId },
        create: { authUserId, email: cuenta.email, name: cuenta.name, role: "admin", businessId: id, passwordSetupRequired: false },
        update: { role: "admin", businessId: id, passwordSetupRequired: false },
      })
    }
    for (const [id, businessId, name, stampsRequired] of [
      [CAFE, NEGOCIO, "Café de la casa", 5],
      [POSTRES, NEGOCIO, 'Postres "de temporada", fríos', 8],
      ["card-local-vacio", VACIO, "Tarjeta sin uso", 10],
    ] as const) {
      await tx.loyaltyCard.upsert({ where: { id }, create: { id, businessId, name, reward: "Premio", stampsRequired }, update: { name, isActive: true, status: "ACTIVE" } })
    }

    await tx.stampLog.deleteMany({ where: { businessId: { in: [NEGOCIO, VACIO] } } })
    for (const cliente of clientes) {
      const cardId = cliente.id === "cust-stats-ana-postres" ? POSTRES : CAFE
      const datos = { name: cliente.nombre, email: cliente.correo, cardId, isActive: cliente.activo ?? true, createdAt: instante(cliente.altaHace, "09:00") }
      await tx.customer.upsert({ where: { id: cliente.id }, create: { id: cliente.id, ...datos }, update: datos })
      await tx.stampLog.createMany({
        data: cliente.eventos.map(evento => ({
          businessId: NEGOCIO,
          cardId: evento.tarjeta ?? cardId,
          customerId: cliente.id,
          type: evento.tipo,
          createdAt: instante(evento.dia, evento.hora),
        })),
      })
    }
  })
}
