// AI attribution: Generated with AI assistance.
// Responsibility: Store unsent composer text separately from submitted chat history.
type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">

/** Read exact draft text for one chat; unavailable storage behaves as an empty draft. */
export function readDraft(storage: DraftStorage, chatKey: string): string {
  try {
    return storage.getItem(`${chatKey}:draft`) ?? ""
  } catch {
    return ""
  }
}

/** Save each edit synchronously; empty text removes the draft. Return false on storage failure. */
export function saveDraft(
  storage: DraftStorage,
  chatKey: string,
  text: string
): boolean {
  try {
    if (text === "") storage.removeItem(`${chatKey}:draft`)
    else storage.setItem(`${chatKey}:draft`, text)
    return true
  } catch {
    return false
  }
}
