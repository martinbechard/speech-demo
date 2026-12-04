import { createContext, useContext } from "react"

export type VoiceProvider = "browser" | "whisper" | "realtime" | "live"
export const VoiceSettingsContext = createContext<VoiceProvider>("browser")
export const useVoiceProvider = () => useContext(VoiceSettingsContext)

export const VoiceTimeoutContext = createContext(60)
export const useVoiceTimeout = () => useContext(VoiceTimeoutContext)

export const PrimeDictationContext = createContext(false)
export const usePrimeDictation = () => useContext(PrimeDictationContext)
