/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: ["192.168.1.188"],
  async headers() {
    // Estas rutas pueden incluir datos de la sesión, del negocio o del titular.
    const privateEndpoints = [
      "account", "billing", "business", "cards", "customer-profile", "customer",
      "customers", "dashboard", "join", "me", "my-cards", "onboarding", "passes",
      "stamps", "subscription", "subscription-requests", "users",
    ]
    return privateEndpoints.map(endpoint => ({
      source: `/api/${endpoint}/:path*`,
      headers: [{ key: "Cache-Control", value: "private, no-store" }],
    }))
  },
}

export default nextConfig
