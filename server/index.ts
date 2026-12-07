// AI attribution: Modified with AI assistance.
// Responsibility: Serve the chat API and React application from Node.
// Design: public/design.html#api-routing
import { config } from "dotenv"
import express from "express"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { resolve } from "node:path"
import { POST } from "./chat"
import { transcriptionRouter } from "./transcription"
import { apiCors } from "./api-cors"

// Keep secrets in the Node process; Vite only exposes VITE_ variables to React.
config({ path: ".env.local" })
config({ path: ".env" })
const app = express()
app.use("/api/chat", apiCors())
app.use("/api/speech", transcriptionRouter())
app.post(
  "/api/chat",
  express.text({ type: "application/json", limit: "1mb" }),
  async (req, res) => {
    const controller = new AbortController()
    res.on("close", () => controller.abort())
    try {
      const request = new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: req.body,
        signal: controller.signal,
      })
      const response = await POST(request)
      res.status(response.status)
      response.headers.forEach((value, key) => res.setHeader(key, value))
      if (response.body)
        await pipeline(
          Readable.fromWeb(
            response.body as import("node:stream/web").ReadableStream
          ),
          res
        )
      else res.end()
    } catch {
      if (!res.headersSent)
        res.status(500).json({
          error:
            "Chat request failed. Check the server configuration and try again.",
        })
      else res.end()
    }
  }
)
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" })
})
if (process.argv.includes("--production")) {
  app.use(express.static(resolve("dist")))
  app.get("/{*path}", (_req, res) => res.sendFile(resolve("dist/index.html")))
} else {
  const { createServer } = await import("vite")
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: "spa",
  })
  app.use(vite.middlewares)
}
const port = Number(process.env.PORT || 3100)
app.listen(port, process.env.HOST || "127.0.0.1", () =>
  console.log(`React app ready at http://127.0.0.1:${port}`)
)
