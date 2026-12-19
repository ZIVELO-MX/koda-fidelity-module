// Fidelity 1.3.0 remains the source of truth for business identity and roles in the first POC.
export function createCoreRepository(query) {
  return {
    async account(subject) {
      const rows = await query(`
        SELECT u."businessId", b.name, u.role::text,
          ARRAY(SELECT p.product FROM public.koda_business_products p
            WHERE p.business_id = b.id ORDER BY p.product) AS products
        FROM fidelity."User" u
        JOIN fidelity."Business" b ON b.id = u."businessId"
        WHERE u."authUserId" = $1
      `, [subject])
      return {
        businesses: rows.map(({ businessId, name, role, products }) => ({
          id: businessId, name, role: role === "admin" ? "admin" : "member", products,
        })),
      }
    },
    async business(subject, businessId) {
      const [profile] = await query(`
        SELECT b.id, b.name, b."brandColor", b."logoUrl"
        FROM fidelity."Business" b
        JOIN fidelity."User" u ON u."businessId" = b.id
        WHERE u."authUserId" = $1 AND b.id = $2
      `, [subject, businessId])
      return profile ?? null
    },
    async activate(subject, businessId, product) {
      const [row] = await query(`
        WITH member AS MATERIALIZED (
          SELECT u.role::text AS role FROM fidelity."User" u
          WHERE u."authUserId" = $1 AND u."businessId" = $2 FOR SHARE
        ), activation AS (
          INSERT INTO public.koda_business_products (business_id, product)
          SELECT $2, $3 FROM member WHERE role = 'admin'
          ON CONFLICT (business_id, product) DO NOTHING
        )
        SELECT CASE
          WHEN NOT EXISTS (SELECT 1 FROM member) THEN 'missing'
          WHEN EXISTS (SELECT 1 FROM member WHERE role = 'admin') THEN 'active'
          ELSE 'forbidden'
        END AS result
      `, [subject, businessId, product])
      return row.result
    },
  }
}
