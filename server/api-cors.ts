// AI attribution: Generated with AI assistance.
// Responsibility: Enable cross-origin browser calls to the demo Node API.
// Design: public/design.html#api-routing
import type { RequestHandler } from "express"

/** Allow any demo page origin; answer browser preflights without invoking OpenAI. */
export function apiCors(): RequestHandler {
  return (req, res, next) => {
    res.setHeader("Cache-Control", "no-store")
    res.setHeader("Access-Control-Allow-Origin", "*")
    res.setHeader(
      "Access-Control-Expose-Headers",
      "x-vercel-ai-ui-message-stream"
    )
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS")
      res.setHeader("Access-Control-Allow-Headers", "Content-Type")
      res.status(204).end()
      return
    }
    next()
  }
}
