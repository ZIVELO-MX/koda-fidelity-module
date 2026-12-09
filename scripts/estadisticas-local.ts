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
  premio: { email: "premio.local@dev.invalid", name: "Admin de Café Ritmo" },
} as const

const ZONA = "America/Mexico_City"
const NEGOCIO = "business-local-estadisticas"
const VACIO = "business-local-vacio"
const PREMIO = "business-local-premio"
const CAFE = "card-local-estadisticas-cafe"
const POSTRES = "card-local-estadisticas-postres"
const RITMO = "card-local-premio"

/** `saldo` y `meta` son `balanceAfter` y `stampsRequiredSnapshot`: MET-04 los necesita. */
type Evento = { tipo: "stamp" | "redeem" | "completion"; dia: number; hora?: string; tarjeta?: string; saldo?: number; meta?: number }
type Cliente = { id: string; nombre: string; correo: string | null; altaHace: number; activo?: boolean; negocio?: string; tarjeta?: string; sellos?: number; eventos: Evento[] }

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
  { id: "cust-stats-ana-postres", nombre: "Ana Núñez", correo: "ANA.stats@dev.invalid ", altaHace: 15, tarjeta: POSTRES, eventos: [sello(14, "15:00", POSTRES)] },
  // Un canje sin sello ese día también es visita.
  { id: "cust-stats-jose", nombre: 'José "Pepe" Ruiz', correo: "jose.stats@dev.invalid", altaHace: 80, eventos: [
    sello(65), sello(35), sello(24), { tipo: "completion", dia: 24 }, { tipo: "redeem", dia: 10 }, sello(4),
  ] },
  // 23:30 y 00:10 locales: dos días aquí, el mismo día en UTC.
  { id: "cust-stats-sofia", nombre: "Sofía Ortega", correo: "sofia.stats@dev.invalid", altaHace: 80, eventos: [sello(40), sello(3, "23:30"), sello(2, "00:10")] },
  { id: "cust-stats-luis", nombre: "Luis sin correo", correo: null, altaHace: 8, eventos: [] },
  // Dada de baja: cuenta como registrada y sus visitas pasadas cuentan.
  { id: "cust-stats-marta", nombre: "Marta (baja)", correo: "marta.stats@dev.invalid", altaHace: 90, activo: false, eventos: [sello(60)] },
  ...clientesDeCafeRitmo(),
]

/**
 * Café Ritmo, meta de 10 sellos. MET-04: seis clientes vuelven en 7 días con 3
 * o 4 faltantes y en 4 días con 1 o 2; doce intervalos por grupo, medianas 4 y
 * 7. MET-07: Lupita (hace 26 días, faltan 2) y Juan (hace 46, faltan 7). Rosa
 * está de baja y Pedro pasa de 90 días: no aparecen.
 */
function clientesDeCafeRitmo(): Cliente[] {
  const ritmo = (dia: number, saldo: number): Evento => ({ tipo: "stamp", dia, saldo, meta: 10 })
  const base = { negocio: PREMIO, tarjeta: RITMO, altaHace: 130 }
  return [
    ...Array.from({ length: 6 }, (_, i): Cliente => ({
      ...base,
      id: `cust-premio-ritmo${i + 1}`,
      nombre: `Cliente constante ${i + 1}`,
      correo: `ritmo${i + 1}.premio@dev.invalid`,
      sellos: 10,
      eventos: [ritmo(24, 6), ritmo(17, 7), ritmo(10, 8), ritmo(6, 9), ritmo(2, 10)],
    })),
    { ...base, id: "cust-premio-lupita", nombre: "Lupita Gómez", correo: "lupita.premio@dev.invalid", sellos: 8, eventos: [sello(31), sello(26)] },
    { ...base, id: "cust-premio-juan", nombre: "Juan Pérez", correo: "juan.premio@dev.invalid", sellos: 3, eventos: [sello(60), sello(53), sello(46)] },
    { ...base, id: "cust-premio-rosa", nombre: "Rosa (baja)", correo: "rosa.premio@dev.invalid", sellos: 5, activo: false, eventos: [sello(40), sello(35)] },
    { ...base, id: "cust-premio-pedro", nombre: "Pedro Lejano", correo: "pedro.premio@dev.invalid", sellos: 4, eventos: [sello(120), sello(110)] },
  ]
}

export async function prepararEstadisticasLocales(prisma: PrismaClient, auth: SeedAuthAdmin, ahora = new Date()) {
  const [conDatos, vacio, premio] = [
    await ensureSeedAuthUser(auth, cuentasDeEstadisticas.conDatos, localDemoPassword),
    await ensureSeedAuthUser(auth, cuentasDeEstadisticas.vacio, localDemoPassword),
    await ensureSeedAuthUser(auth, cuentasDeEstadisticas.premio, localDemoPassword),
  ]
  const instante = (dia: number, hora = "12:00") => {
    const [h, m] = hora.split(":").map(Number)
    return new Date(inicioDelDia(ahora, ZONA, dia).getTime() + (h * 60 + m) * 60_000)
  }

  await prisma.$transaction(async tx => {
    for (const [id, name, cuenta, authUserId] of [
      [NEGOCIO, "Café Estadísticas", cuentasDeEstadisticas.conDatos, conDatos],
      [VACIO, "Negocio sin actividad", cuentasDeEstadisticas.vacio, vacio],
      [PREMIO, "Café Ritmo", cuentasDeEstadisticas.premio, premio],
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
      [RITMO, PREMIO, "Café de diario", 10],
    ] as const) {
      await tx.loyaltyCard.upsert({ where: { id }, create: { id, businessId, name, reward: "Premio", stampsRequired }, update: { name, isActive: true, status: "ACTIVE" } })
    }

    await tx.stampLog.deleteMany({ where: { businessId: { in: [NEGOCIO, VACIO, PREMIO] } } })
    for (const cliente of clientes) {
      const cardId = cliente.tarjeta ?? CAFE
      const datos = { name: cliente.nombre, email: cliente.correo, cardId, stamps: cliente.sellos ?? 0, isActive: cliente.activo ?? true, createdAt: instante(cliente.altaHace, "09:00") }
      await tx.customer.upsert({ where: { id: cliente.id }, create: { id: cliente.id, ...datos }, update: datos })
      await tx.stampLog.createMany({
        data: cliente.eventos.map(evento => ({
          businessId: cliente.negocio ?? NEGOCIO,
          cardId: evento.tarjeta ?? cardId,
          customerId: cliente.id,
          type: evento.tipo,
          balanceAfter: evento.saldo,
          stampsRequiredSnapshot: evento.meta,
          createdAt: instante(evento.dia, evento.hora),
        })),
      })
    }
  })
}
