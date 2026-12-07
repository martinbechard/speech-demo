// AI attribution: Generated with AI assistance.
// Responsibility: Share the selected API origin with text and voice request owners.
// Design: public/design.html#api-routing
import { createContext, useContext } from "react"

/** An empty base keeps requests on the page's origin (Quarkus in the hybrid app). */
export const ApiBaseContext = createContext("")

/** Read the selected origin; callers append their fixed /api endpoint paths. */
export const useApiBase = () => useContext(ApiBaseContext)
