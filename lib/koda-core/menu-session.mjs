import { createHash, randomBytes } from "node:crypto"

const nonce = () => randomBytes(32).toString("base64url")
const digest = value => createHash("sha256").update(value).digest("base64url")
const valid = value => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value)
export const menuSessionSeconds = 900

export function createMenuSessions(query) {
  return {
    async issue(subject, challenge) {
      if (!valid(challenge)) return null
      const code = nonce()
      await query(`
        WITH expired AS (
          DELETE FROM public.koda_menu_grants WHERE expires_at <= now()
        )
        INSERT INTO public.koda_menu_grants (digest, subject, challenge, expires_at)
        VALUES ($1, $2, $3, now() + interval '90 seconds')
      `, [digest(code), subject, challenge])
      return code
    },
    async exchange(code, verifier) {
      if (!valid(code) || !valid(verifier)) return null
      const token = nonce()
      const rows = await query(`
        WITH expired AS (
          DELETE FROM public.koda_menu_sessions WHERE expires_at <= now()
        ), consumed AS (
          DELETE FROM public.koda_menu_grants
          WHERE digest = $1 AND challenge = $2 AND expires_at > now()
          RETURNING subject
        )
        INSERT INTO public.koda_menu_sessions (digest, subject, expires_at)
        SELECT $3, subject, now() + ($4::int * interval '1 second') FROM consumed
        RETURNING subject
      `, [digest(code), digest(verifier), digest(token), menuSessionSeconds])
      return rows.length ? token : null
    },
    async identify(token) {
      if (!valid(token)) return null
      const [row] = await query(`
        SELECT subject FROM public.koda_menu_sessions
        WHERE digest = $1 AND expires_at > now()
      `, [digest(token)])
      return row ? { id: row.subject } : null
    },
  }
}
