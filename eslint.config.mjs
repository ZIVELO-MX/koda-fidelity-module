import nextConfig from "eslint-config-next"

const config = [
  // Los entregables de diseño no son código de producto. `docs/design/support.js`
  // es un motor de terceros que se copia para ver el documento de temas.
  { ignores: ["docs/**", ".worktrees/**", ".pnpm-store/**", ".amplify/**"] },
  ...nextConfig,
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    rules: {
      "react-hooks/error-boundaries": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
      // `images.unoptimized` está activo: <Image> no optimizaría nada y los
      // logos llegan como data URL o desde el almacenamiento de Supabase.
      "@next/next/no-img-element": "off",
    },
  },
]

export default config
