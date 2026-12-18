import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// BASE_PATH: where the site is served. Preview: /api/web/ (served by the FastAPI backend).
// Hosting on its own domain: BASE_PATH=/ and VITE_API_URL=https://your-backend-host
export default defineConfig({
  base: process.env.BASE_PATH || "/api/web/",
  plugins: [react()],
  resolve: {
    alias: [{ find: /^@\/src\/(.*)$/, replacement: fileURLToPath(new URL("./src/shared/$1", import.meta.url)) }],
  },
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 2000 },
});
