import nodemailer from "nodemailer"
import { DEMO_RECIPIENT, GIROS, SUCURSALES, type DemoRequest } from "@/lib/demo-request-contract"

export function demoMailTransport() {
  const local = process.env.KODA_LOCAL_ENVIRONMENT === "true"
  const host = local ? "127.0.0.1" : process.env.SMTP_HOST
  const port = local ? 55435 : Number(process.env.SMTP_PORT ?? 465)
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || (!local && (!user || !pass))) return null
  return {
    from: local ? "demo-local@example.test" : user,
    transporter: nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: !local && port !== 465,
      auth: local ? undefined : { user, pass },
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    }),
  }
}

export async function sendDemoRequest(
  mail: NonNullable<ReturnType<typeof demoMailTransport>>,
  input: DemoRequest,
  id: string,
) {
  await mail.transporter.sendMail({
    from: mail.from,
    to: DEMO_RECIPIENT,
    subject: "Solicitud de demo de Koda Fidelity",
    messageId: `<demo-${id}@zivelo.dev>`,
    text: [
      `Folio: ${id}`,
      `Nombre: ${input.nombre}`,
      `Negocio: ${input.negocio}`,
      `Giro: ${GIROS.find(giro => giro.valor === input.giro)?.etiqueta}`,
      `Sucursales: ${SUCURSALES.find(sucursales => sucursales.valor === input.sucursales)?.etiqueta}`,
      `Contacto: ${input.contacto}`,
      `Plan de interés: ${input.plan || "sin decidir"}`,
    ].join("\n"),
  })
}

export function demoMailWasRejected(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const { responseCode, command, code } = error as { responseCode?: number; command?: string; code?: string }
  return (typeof responseCode === "number" && responseCode >= 400 && responseCode < 600) ||
    command === "CONN" || code === "EAUTH" || code === "EDNS" || code === "EENVELOPE"
}
