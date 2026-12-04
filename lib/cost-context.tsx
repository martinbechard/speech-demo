import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { recordCost, type CostState } from "./costs"

const CostContext = createContext<{
  state: CostState
  reset: () => string
  current: () => string
  record: (connection: string, id: string, label: string, usd: number) => void
} | null>(null)
export function CostProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CostState>(() => ({
    connection: crypto.randomUUID(),
    entries: [],
  }))
  const id = useRef(state.connection)
  const current = useCallback(() => id.current, [])
  const reset = useCallback(() => {
    id.current = crypto.randomUUID()
    setState({ connection: id.current, entries: [] })
    return id.current
  }, [])
  const record = useCallback(
    (connection: string, key: string, label: string, usd: number) => {
      setState((previous) =>
        recordCost(previous, connection, { id: key, label, usd })
      )
    },
    []
  )
  return (
    <CostContext.Provider value={{ state, reset, current, record }}>
      {children}
    </CostContext.Provider>
  )
}
export function useCosts() {
  const value = useContext(CostContext)
  if (!value) throw new Error("CostProvider is required")
  return value
}
export const DisplayCostsContext = createContext(false)
export function CostPill() {
  const enabled = useContext(DisplayCostsContext)
  const { state } = useCosts()
  if (!enabled) return null
  const total = state.entries.reduce((sum, entry) => sum + entry.usd, 0)
  return (
    <span
      aria-label="Cumulative cost"
      className="shrink-0 rounded-full border px-2 py-1 text-[10px] whitespace-nowrap text-muted-foreground tabular-nums"
      title="Estimated cumulative API cost in USD. Resets with each new connection or New chat."
    >
      ~US${total.toFixed(4)}
    </span>
  )
}
