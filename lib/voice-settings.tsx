import { createContext, useContext } from "react"

export type VoiceProvider = "browser" | "whisper" | "realtime" | "live"
export const VoiceSettingsContext = createContext<VoiceProvider>("browser")
export const useVoiceProvider = () => useContext(VoiceSettingsContext)

export const VoiceTimeoutContext = createContext(60)
export const useVoiceTimeout = () => useContext(VoiceTimeoutContext)

export const PrimeDictationContext = createContext(false)
export const usePrimeDictation = () => useContext(PrimeDictationContext)

import {
  DEFAULT_DELEGATION,
  type DelegationSettings,
} from "./delegation-settings"
export const DelegationSettingsContext =
  createContext<DelegationSettings>(DEFAULT_DELEGATION)
export const useDelegationSettings = () => useContext(DelegationSettingsContext)
