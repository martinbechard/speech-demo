import { z } from "zod"

const KEY = "fieldwork:browser-trace:v1"
const LIMIT = 600
export type TraceDetails = Record<string, string | number | boolean | null>
const entrySchema = z.object({
  sequence: z.number(),
  time: z.string(),
  pageMs: z.number(),
  pageId: z.string(),
  page: z.string(),
  event: z.string(),
  details: z.record(
    z.string(),
    z.union([z.string(), z.number(), z.boolean(), z.null()])
  ),
})
export type TraceEntry = z.infer<typeof entrySchema>

/** Bounded, local-only diagnostics; storage failures must never affect navigation. */
export function createBrowserTrace(
  storage: Pick<Storage, "getItem" | "setItem">,
  context: () => { page: string; pageId: string; pageMs: number },
  now = () => new Date().toISOString()
) {
  let entries: TraceEntry[] = []
  try {
    entries = z
      .array(entrySchema)
      .max(LIMIT)
      .parse(JSON.parse(storage.getItem(KEY) || "[]"))
  } catch {
    /* A corrupt or blocked trace must not break the application. */
  }
  let sequence = entries.at(-1)?.sequence ?? 0
  const persist = () => {
    try {
      storage.setItem(KEY, JSON.stringify(entries))
    } catch {
      /* In-memory export remains available. */
    }
  }
  return {
    record(event: string, details: TraceDetails = {}) {
      try {
        entries.push({
          sequence: ++sequence,
          time: now(),
          ...context(),
          event,
          details: Object.fromEntries(
            Object.entries(details).map(([key, value]) => [
              key,
              typeof value === "string" ? value.slice(0, 600) : value,
            ])
          ),
        })
        entries = entries.slice(-LIMIT)
        persist()
      } catch {
        /* Diagnostics never change application behavior. */
      }
    },
    restore() {
      try {
        entries = z
          .array(entrySchema)
          .max(LIMIT)
          .parse(JSON.parse(storage.getItem(KEY) || "[]"))
        sequence = Math.max(sequence, entries.at(-1)?.sequence ?? 0)
      } catch {
        /* Retain the in-memory trace if storage cannot be read. */
      }
    },
    events: () => structuredClone(entries),
    clear() {
      entries = []
      persist()
    },
  }
}

let instance: ReturnType<typeof createBrowserTrace> | undefined
function browserTrace() {
  if (typeof window === "undefined") return undefined
  if (!instance) {
    const pageId = crypto.randomUUID()
    instance = createBrowserTrace(
      {
        getItem: (key) => sessionStorage.getItem(key),
        setItem: (key, value) => sessionStorage.setItem(key, value),
      },
      () => ({
        page: location.pathname + location.search,
        pageId,
        pageMs: Math.round(performance.now()),
      })
    )
    instance.record("page.loaded", { visibility: document.visibilityState })
    window.addEventListener("pagehide", (event) =>
      traceBrowser("page.hide", { persisted: event.persisted })
    )
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) instance?.restore()
      traceBrowser("page.show", { persisted: event.persisted })
    })
    document.addEventListener("visibilitychange", () =>
      traceBrowser("page.visibility", { state: document.visibilityState })
    )
    window.fieldworkTrace = {
      events: () => instance!.events(),
      clear: clearBrowserTrace,
      download: downloadBrowserTrace,
    }
  }
  return instance
}
export function traceBrowser(event: string, details: TraceDetails = {}) {
  try {
    browserTrace()?.record(event, details)
  } catch {
    /* Best-effort diagnostics. */
  }
}
export function clearBrowserTrace() {
  browserTrace()?.clear()
}
export function downloadBrowserTrace() {
  const entries = browserTrace()?.events() ?? []
  const blob = new Blob(
    [
      JSON.stringify(
        { version: 1, exportedAt: new Date().toISOString(), entries },
        null,
        2
      ),
    ],
    { type: "application/json" }
  )
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = `fieldwork-trace-${new Date().toISOString().replace(/[:.]/g, "-")}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
declare global {
  interface Window {
    fieldworkTrace?: {
      events: () => TraceEntry[]
      clear: () => void
      download: () => void
    }
  }
}
