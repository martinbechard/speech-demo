// AI attribution: Generated with AI assistance.
// Responsibility: Validate and restore the browser's choice of chat API server.
// Design: public/design.html#api-routing

/** Connection preferences contain a public server origin, never an API key. */
export type ApiConnection = { mode: "quarkus" | "node"; nodeOrigin: string }

/** Accept an HTTP(S) origin only; reject URL parts that would change endpoint resolution. */
export function normalizeNodeOrigin(value: string, pageOrigin: string): string {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error(
      "Enter a full Node server URL, such as http://127.0.0.1:3100."
    )
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error(
      "Use an HTTP or HTTPS origin without credentials, a path, query, or fragment."
    )
  if (new URL(pageOrigin).protocol === "https:" && url.protocol !== "https:")
    throw new Error("An HTTPS page requires an HTTPS Node server.")
  return url.origin
}

/** Restore a valid preference, falling back to the existing same-origin route. */
export function readApiConnection(
  storage: Pick<Storage, "getItem">,
  storageKey: string,
  pageOrigin: string
): ApiConnection {
  const defaultNode = new URL(pageOrigin)
  defaultNode.port = "3100"
  const fallback: ApiConnection = {
    mode: "quarkus",
    nodeOrigin: defaultNode.origin,
  }
  try {
    const saved: unknown = JSON.parse(
      storage.getItem(`${storageKey}:api-connection`) ?? "null"
    )
    if (
      !saved ||
      typeof saved !== "object" ||
      !("mode" in saved) ||
      !("nodeOrigin" in saved) ||
      (saved.mode !== "quarkus" && saved.mode !== "node") ||
      typeof saved.nodeOrigin !== "string"
    )
      return fallback
    return {
      mode: saved.mode,
      nodeOrigin: normalizeNodeOrigin(saved.nodeOrigin, pageOrigin),
    }
  } catch {
    return fallback
  }
}
