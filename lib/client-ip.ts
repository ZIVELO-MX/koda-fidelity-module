/**
 * La IP de la persona, para que Core cuente sus intentos. CloudFront agrega al
 * final de `X-Forwarded-For` la IP que se conectó; los valores anteriores los
 * escribe el navegador y no son de fiar.
 */
export function clientIp(headers: Pick<Headers, "get">) {
  return headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || undefined
}
