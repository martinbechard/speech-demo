// AI attribution: Generated with AI assistance.
// Responsibility: Mount the React Customer and shared chat alongside PrimeFaces pages.
import { createRoot } from "react-dom/client"
import { ChatWidget } from "@/components/chat-widget"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Customer } from "./customer"
import {
  HYBRID_CHAT_STORAGE_KEY,
  HYBRID_DESTINATIONS,
  navigateHybridPage,
} from "@/lib/hybrid-navigation"
import "./globals.css"
import "./workspace.css"

const customer = document.getElementById("customer-root")
if (customer) createRoot(customer).render(<Customer />)

const mount = document.getElementById("fieldwork-chat")
if (mount) {
  createRoot(mount).render(
    <TooltipProvider>
      <ChatWidget
        storageKey={HYBRID_CHAT_STORAGE_KEY}
        destinations={HYBRID_DESTINATIONS}
        onNavigate={navigateHybridPage}
      />
    </TooltipProvider>
  )
}
