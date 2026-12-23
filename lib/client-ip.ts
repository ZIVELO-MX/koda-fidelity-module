/**
 * La IP de la persona, para que Core cuente sus intentos. Amplify la entrega
 * con el puerto en `CloudFront-Viewer-Address` y reemplaza lo que mande el
 * navegador. `X-Forwarded-For` no sirve: empieza con lo que escribió el
 * navegador y termina con una IP interna que comparten todas las visitas.
 */
export function clientIp(headers: Pick<Headers, "get">) {
  return headers.get("cloudfront-viewer-address")?.replace(/:\d+$/, "").trim() || undefined
}
