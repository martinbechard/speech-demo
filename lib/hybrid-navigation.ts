import { traceBrowser } from "./browser-trace"
// AI attribution: Generated with AI assistance.
// Responsibility: Share destinations and safe page handoffs across the Quarkus-hosted UIs.
import type { NavigationDestination } from "./chat-session"

/** Both frameworks use this key so completed conversations survive page handoffs. */
export const HYBRID_CHAT_STORAGE_KEY = "fieldwork:primefaces:chat:v1"

/** Pages available to both the host navigation and the assistant, on the same origin. */
export const HYBRID_DESTINATIONS: NavigationDestination[] = [
  { id: "overview", label: "Overview", url: "/index.xhtml" },
  { id: "projects", label: "Projects", url: "/index.xhtml?view=projects" },
  {
    id: "customer",
    label: "Customers",
    url: "/customer.html",
  },
  { id: "team", label: "Team", url: "/index.xhtml?view=team" },
  { id: "settings", label: "Settings", url: "/index.xhtml?view=settings" },
]

/**
 * Navigate to an approved React or Faces page. The chat saves its completed turn
 * before invoking this callback. Unknown routes and other origins throw.
 * The optional location target supports hosts and tests without a browser global.
 */
export function navigateHybridPage(
  url: string,
  target: Pick<Location, "origin" | "assign"> = window.location
) {
  const destination = new URL(url, target.origin)
  if (
    !HYBRID_DESTINATIONS.some(
      (page) => new URL(page.url, target.origin).href === destination.href
    )
  ) {
    throw new Error("This page is not available in the workspace.")
  }
  traceBrowser("navigation.assign", {
    destination: destination.pathname + destination.search,
  })
  target.assign(destination.href)
}
