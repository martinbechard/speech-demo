import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { fileURLToPath } from "node:url"

export default defineConfig({
  plugins: [react()],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      clsx: "cn",
      "tailwind-merge": "cn",
    },
  },
  build: {
    outDir: "primefaces-demo/target/generated-resources/META-INF/resources/widget",
    emptyOutDir: true,
    lib: {
      entry: "src/primefaces-chat.tsx",
      formats: ["es"],
      fileName: () => "widget.js",
      cssFileName: "widget",
    },
  },
})
