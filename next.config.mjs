// Valen para todas las respuestas. La política solo fija lo que no rompe nada
// hoy: nadie puede incrustar la app en un iframe (clickjacking sobre sellar,
// borrar o cambiar el plan), ni inyectar <base>, <object> o un formulario que
// envíe a otro dominio. La cámara queda solo para el escáner propio.
const cabecerasDeSeguridad = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: ["192.168.1.188"],
  async redirects() {
    return [{ source: "/dashboard", destination: "/", permanent: false }]
  },
  async headers() {
    // Estas rutas pueden incluir datos de la sesión, del negocio o del titular.
    const privateEndpoints = [
      "account", "billing", "business", "cards", "customer-profile", "customer",
      "customers", "dashboard", "join", "me", "my-cards", "onboarding", "passes",
      "stamps", "subscription", "subscription-requests", "users",
    ]
    return [
      { source: "/:path*", headers: cabecerasDeSeguridad },
      // Su dirección trae un dato de un solo uso: las demás peticiones de la
      // página envían solo el origen.
      { source: "/dashboard/update-password", headers: [{ key: "Referrer-Policy", value: "strict-origin" }] },
      ...privateEndpoints.map(endpoint => ({
        source: `/api/${endpoint}/:path*`,
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      })),
    ]
  },
}

export default nextConfig
