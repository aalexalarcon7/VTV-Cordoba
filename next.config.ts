import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components desactivado a propósito: es una aplicación interna donde
  // cada pantalla depende de la sesión; el renderizado dinámico es más simple
  // y predecible (ver docs/decisiones.md · D-04).
  // La demo local (configuración vtv-cordoba-demo) compila en su propia carpeta
  // para poder correr junto a la app conectada a Supabase.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
