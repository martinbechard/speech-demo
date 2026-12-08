import {
  readDelegationSettings,
  type DelegationSettings,
} from "@/lib/delegation-settings"
import { traceBrowser } from "@/lib/browser-trace"
// AI attribution: Modified with AI assistance.
// Responsibility: Host persistent chat preferences and the workspace chat panel.
// Design: public/design.html#api-routing
import { CostProvider, DisplayCostsContext } from "@/lib/cost-context"
import { ApiBaseContext } from "@/lib/api-context"
import { readApiConnection, type ApiConnection } from "@/lib/api-connection"
import { useEffect, useRef, useState } from "react"
import { MessageCircle, Minus, Plus, Sparkles } from "lucide-react"
import { VoiceSettings } from "@/components/voice-settings"
import {
  VoiceSettingsContext,
  DelegationSettingsContext,
  VoiceTimeoutContext,
  PrimeDictationContext,
  type VoiceProvider,
} from "@/lib/voice-settings"
import { Chat } from "@/components/chat"
import { Button } from "@/components/ui/button"
import type { NavigationOptions } from "@/lib/chat-session"
import { MODELS } from "@/lib/models"
import { saveDraft } from "@/lib/chat-draft"

/** Keep chat mounted while minimized so messages and in-flight replies survive. */
export function ChatWidget({
  destinations = [],
  onNavigate,
  storageKey = "chat-widget:v1",
}: {
  destinations?: NavigationOptions["destinations"]
  onNavigate?: NavigationOptions["onNavigate"]
  storageKey?: string
}) {
  useEffect(() => {
    traceBrowser("widget.mounted")
  }, [])
  const [delegation, setDelegation] = useState(() =>
    readDelegationSettings(
      { getItem: (key) => localStorage.getItem(key) },
      storageKey
    )
  )
  function changeDelegation(value: DelegationSettings) {
    setDelegation(value)
    try {
      localStorage.setItem(`${storageKey}:delegation`, JSON.stringify(value))
      return "Delegation settings saved. Applies to the next backend request."
    } catch {
      return "Applied for this page only; browser storage is unavailable."
    }
  }
  const [apiConnection, setApiConnection] = useState(() =>
    readApiConnection(
      { getItem: (key) => localStorage.getItem(key) },
      storageKey,
      location.origin
    )
  )
  function changeApiConnection(value: ApiConnection) {
    setApiConnection(value)
    try {
      localStorage.setItem(
        `${storageKey}:api-connection`,
        JSON.stringify(value)
      )
      return "Connection applied."
    } catch {
      return "Connection applied for this page. Browser storage is unavailable; it will not survive a reload."
    }
  }
  const apiBase = apiConnection.mode === "node" ? apiConnection.nodeOrigin : ""
  const [open, setOpen] = useState(() => {
    try {
      return sessionStorage.getItem(`${storageKey}:open`) === "true"
    } catch {
      return false
    }
  })
  useEffect(() => {
    try {
      sessionStorage.setItem(`${storageKey}:open`, String(open))
    } catch {
      /* Optional UI preference. */
    }
  }, [open, storageKey])
  const [voiceProvider, setVoiceProvider] = useState<VoiceProvider>(() => {
    try {
      const saved = localStorage.getItem(`${storageKey}:voice`)
      return saved === "whisper" || saved === "realtime" || saved === "live"
        ? saved
        : "browser"
    } catch {
      return "browser"
    }
  })
  function changeVoiceProvider(value: VoiceProvider) {
    setVoiceProvider(value)
    try {
      localStorage.setItem(`${storageKey}:voice`, value)
    } catch {
      /* Preference is optional. */
    }
  }
  const [primeDictation, setPrimeDictation] = useState(() => {
    try {
      return localStorage.getItem(`${storageKey}:prime-dictation`) === "true"
    } catch {
      return false
    }
  })
  function changePrimeDictation(value: boolean) {
    setPrimeDictation(value)
    try {
      localStorage.setItem(`${storageKey}:prime-dictation`, String(value))
    } catch {
      /* Optional preference. */
    }
  }
  const [displayCosts, setDisplayCosts] = useState(() => {
    try {
      return localStorage.getItem(`${storageKey}:display-costs`) === "true"
    } catch {
      return false
    }
  })
  function changeDisplayCosts(value: boolean) {
    setDisplayCosts(value)
    try {
      localStorage.setItem(`${storageKey}:display-costs`, String(value))
    } catch {
      /* Optional preference. */
    }
  }
  const [voiceTimeout, setVoiceTimeout] = useState(() => {
    try {
      const saved = localStorage.getItem(`${storageKey}:voice-timeout`)
      const value = saved === null ? 60 : Number(saved)
      return Number.isFinite(value) && value >= 0 ? value : 60
    } catch {
      return 60
    }
  })
  function changeVoiceTimeout(value: number) {
    setVoiceTimeout(value)
    try {
      localStorage.setItem(`${storageKey}:voice-timeout`, String(value))
    } catch {
      /* Optional preference. */
    }
  }
  const [thread, setThread] = useState(0)
  const launcher = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (open)
      panel.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus()
  }, [open])
  function minimize() {
    setOpen(false)
    launcher.current?.focus()
  }
  return (
    <>
      <section
        ref={panel}
        id="assistant-panel"
        role="dialog"
        aria-label="Workspace assistant"
        hidden={!open}
        className="chat-panel"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.defaultPrevented) minimize()
        }}
      >
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-3">
          <div className="assistant-icon">
            <Sparkles size={19} />
          </div>
          <div className="flex-1">
            <h2 className="text-sm font-semibold">Workspace assistant</h2>
            <p className="text-xs text-muted-foreground">
              A little help, right where you work
            </p>
          </div>
          <VoiceSettings
            delegation={delegation}
            onDelegationChange={changeDelegation}
            apiConnection={apiConnection}
            onApiConnectionChange={changeApiConnection}
            voiceTimeout={voiceTimeout}
            onVoiceTimeoutChange={changeVoiceTimeout}
            displayCosts={displayCosts}
            onDisplayCostsChange={changeDisplayCosts}
            value={voiceProvider}
            onChange={changeVoiceProvider}
            primeDictation={primeDictation}
            onPrimeChange={changePrimeDictation}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label="New chat"
            onClick={() => {
              try {
                sessionStorage.removeItem(storageKey)
                saveDraft(sessionStorage, storageKey, "")
              } catch {
                /* Reset in-memory state anyway. */
              }
              setThread((value) => value + 1)
            }}
          >
            <Plus />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Minimize chat"
            onClick={minimize}
          >
            <Minus />
          </Button>
        </header>
        <ApiBaseContext.Provider value={apiBase}>
          <DelegationSettingsContext.Provider value={delegation}>
            <VoiceSettingsContext.Provider value={voiceProvider}>
              <PrimeDictationContext.Provider value={primeDictation}>
                <DisplayCostsContext.Provider value={displayCosts}>
                  <VoiceTimeoutContext.Provider value={voiceTimeout}>
                    <CostProvider key={thread}>
                      <Chat
                        key={thread}
                        models={MODELS}
                        active={open}
                        storageKey={storageKey}
                        navigation={
                          onNavigate ? { destinations, onNavigate } : undefined
                        }
                      />
                    </CostProvider>
                  </VoiceTimeoutContext.Provider>
                </DisplayCostsContext.Provider>
              </PrimeDictationContext.Provider>
            </VoiceSettingsContext.Provider>
          </DelegationSettingsContext.Provider>
        </ApiBaseContext.Provider>
      </section>
      <Button
        ref={launcher}
        className="chat-launcher"
        aria-label={open ? "Minimize chat" : "Open chat"}
        aria-expanded={open}
        aria-controls="assistant-panel"
        onClick={() => (open ? minimize() : setOpen(true))}
      >
        {open ? <Minus size={22} /> : <MessageCircle size={22} />}
        <span>{open ? "Minimize" : "Ask assistant"}</span>
      </Button>
    </>
  )
}
