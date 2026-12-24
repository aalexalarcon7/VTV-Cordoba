import { defineConfig } from "@playwright/test";

const PORT = 3100;

/**
 * Recorridos completos en el navegador, siempre contra la demo: base ficticia en
 * memoria, nueva en cada corrida. Las variables de Supabase van vacías a
 * propósito para que nunca use la base real, aunque exista `.env.local`.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: 2,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Edge viene con Windows. En otro sistema: E2E_CHANNEL=chrome
    channel: process.env.E2E_CHANNEL ?? "msedge",
    locale: "es-AR",
    timezoneId: "America/Argentina/Cordoba",
    viewport: { width: 1280, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    // Nunca reutilizar otro servidor: podría ser la app conectada a Supabase.
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      NEXT_DIST_DIR: ".next-e2e",
    },
  },
});
