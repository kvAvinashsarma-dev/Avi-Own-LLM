import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The Avi 1.0 engine API (FastAPI) has no CORS middleware; the dev server
// proxies /api/* to it so the browser sees a single origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5183,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
