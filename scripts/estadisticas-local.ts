import type { PrismaClient } from "@prisma/client"
import { inicioDeFechaLocal, inicioDelDia } from "../lib/dia-local"
import { desplazarMes, ultimoMesCerrado } from "../lib/resumen-mensual"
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
  mensual: { email: "mensual.local@dev.invalid", name: "Admin de Café Mensual" },
} as const

const ZONA = "America/Mexico_City"
const NEGOCIO = "business-local-estadisticas"
const VACIO = "business-local-vacio"
const PREMIO = "business-local-premio"
const CAFE = "card-local-estadisticas-cafe"
const POSTRES = "card-local-estadisticas-postres"
const RITMO = "card-local-premio"
const MENSUAL = "business-local-mensual"
const TARJETA_MENSUAL = "card-local-mensual"
const NEGOCIOS = [NEGOCIO, VACIO, PREMIO, MENSUAL]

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

/**
 * Café Mensual, meta de 5 sellos, para el resumen del último mes cerrado (M).
 * En M: diez ciclos de 8 días con 5 visitas y canje el día 20, dos de un solo
 * día y uno que empezó el 25 del mes anterior. 61 sellos, 13 tarjetas
 * llenadas y 10 canjes; mediana de 8 días y 5 visitas con 13 tarjetas. El mes
 * anterior: 12 sellos (+408%). Dos meses antes no hay actividad. Los días van
 * del 2 al 25: existen en cualquier mes.
 */
function actividadMensual(ahora: Date) {
  const M = ultimoMesCerrado(ahora, ZONA)
  const M1 = desplazarMes(M, -1)
  const en = (mes: string, dia: number, minuto = 0) =>
    new Date(inicioDeFechaLocal(`${mes}-${String(dia).padStart(2, "0")}`, ZONA).getTime() + (12 * 60 + minuto) * 60_000)
  const clientes: { id: string; nombre: string; sellos: Date[]; lleno?: boolean; canje?: Date }[] = [
    ...Array.from({ length: 10 }, (_, i) => ({ id: `cust-mensual-puntual${i + 1}`, nombre: `Cliente puntual ${i + 1}`, sellos: [2, 4, 6, 8, 10].map(d => en(M, d)), lleno: true, canje: en(M, 20) })),
    ...Array.from({ length: 2 }, (_, i) => ({ id: `cust-mensual-rapido${i + 1}`, nombre: `Cliente de un día ${i + 1}`, sellos: [0, 1, 2, 3, 4].map(m => en(M, 12, m * 10)), lleno: true })),
    { id: "cust-mensual-cruce", nombre: "Cliente de fin de mes", sellos: [...[0, 1, 2, 3].map(m => en(M1, 25, m * 10)), en(M, 5)], lleno: true },
    ...[1, 2].map(i => ({ id: `cust-mensual-antes${i}`, nombre: `Cliente de antes ${i}`, sellos: [3, 6, 9, 12].map(d => en(M1, d)) })),
  ]
  return { alta: en(desplazarMes(M, -2), 1), clientes }
}

export async function prepararEstadisticasLocales(prisma: PrismaClient, auth: SeedAuthAdmin, ahora = new Date()) {
  const [conDatos, vacio, premio, mensual] = [
    await ensureSeedAuthUser(auth, cuentasDeEstadisticas.conDatos, localDemoPassword),
    await ensureSeedAuthUser(auth, cuentasDeEstadisticas.vacio, localDemoPassword),
    await ensureSeedAuthUser(auth, cuentasDeEstadisticas.premio, localDemoPassword),
    await ensureSeedAuthUser(auth, cuentasDeEstadisticas.mensual, localDemoPassword),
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
      [MENSUAL, "Café Mensual", cuentasDeEstadisticas.mensual, mensual],
    ] as const) {
      // Solo Café Mensual tiene el resumen mensual encendido; los demás prueban que apagado no aparece.
      const monthlySummaryEnabled = id === MENSUAL
      await tx.business.upsert({ where: { id }, create: { id, name, email: cuenta.email, timezone: ZONA, monthlySummaryEnabled }, update: { timezone: ZONA, monthlySummaryEnabled } })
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
      [TARJETA_MENSUAL, MENSUAL, "Café del mes", 5],
    ] as const) {
      await tx.loyaltyCard.upsert({ where: { id }, create: { id, businessId, name, reward: "Premio", stampsRequired }, update: { name, isActive: true, status: "ACTIVE" } })
    }

    await tx.stampLog.deleteMany({ where: { businessId: { in: NEGOCIOS } } })
    // Las instantáneas dependen de la fecha en que se corre: se rehacen con el fixture.
    await tx.monthlySummary.deleteMany({ where: { businessId: { in: NEGOCIOS } } })
    await tx.user.updateMany({ where: { businessId: { in: NEGOCIOS } }, data: { monthlySummarySeenMonth: null } })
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

    const { alta, clientes: delMes } = actividadMensual(ahora)
    await tx.business.update({ where: { id: MENSUAL }, data: { createdAt: alta } })
    const configuracion = await tx.cardConfiguration.upsert({
      where: { cardId_version: { cardId: TARJETA_MENSUAL, version: 1 } },
      create: { cardId: TARJETA_MENSUAL, version: 1, stampsRequired: 5, reward: "Premio", milestones: [] },
      update: { stampsRequired: 5 },
    })
    await tx.loyaltyCycle.deleteMany({ where: { cardId: TARJETA_MENSUAL } })
    for (const cliente of delMes) {
      const datos = { name: cliente.nombre, email: `${cliente.id}@dev.invalid`, cardId: TARJETA_MENSUAL, stamps: 0, currentCycleId: null, isActive: true, createdAt: alta }
      await tx.customer.upsert({ where: { id: cliente.id }, create: { id: cliente.id, ...datos }, update: datos })
      const lleno = cliente.lleno ? cliente.sellos[cliente.sellos.length - 1] : undefined
      const ciclo = cliente.lleno
        ? await tx.loyaltyCycle.create({ data: { customerId: cliente.id, cardId: TARJETA_MENSUAL, configurationId: configuracion.id, balance: cliente.canje ? 0 : 5, completedAt: lleno, redeemedAt: cliente.canje, createdAt: cliente.sellos[0] } })
        : null
      const base = { businessId: MENSUAL, cardId: TARJETA_MENSUAL, customerId: cliente.id, cycleId: ciclo?.id, stampsRequiredSnapshot: 5 }
      await tx.stampLog.createMany({
        data: [
          ...cliente.sellos.map((createdAt, i) => ({ ...base, type: "stamp" as const, balanceAfter: i + 1, createdAt })),
          ...(lleno ? [{ ...base, type: "completion" as const, balanceAfter: 5, createdAt: lleno }] : []),
          ...(cliente.canje ? [{ ...base, type: "redeem" as const, balanceAfter: 0, createdAt: cliente.canje }] : []),
        ],
      })
    }
  })
}
