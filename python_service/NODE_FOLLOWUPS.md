# Deferred Node follow-ups

Python is the primary service as of 2026-12-07. Record service changes here for a later Node update; shared frontend changes continue to apply to both.

## Navigation prompt and context review

Already mirrored before the decision to defer Node updates:
- Optional `currentRequest` field in the voice-agent input.
- Explicit navigation intent, destination selection, and retry instructions.
- Live delegation instructions and a trailing historical-context boundary on reconnect.
- Navigation tool description requiring a call for a current navigation request.

Still to verify when updating Node:
- Run the expanded `tests/navigation-live.test.ts` against Node: it now includes conflicting historical navigation, an assistant acknowledgement after the current request, synonyms, retries, French, and a non-navigation request that must not replay history.
- Confirm reconnect consumes restored conversation as history and stays silent until fresh speech. This requires a real Live microphone test; backend model tests do not cover it.
- Compare `server/live-agent.ts`, `server/transcription.ts`, and `tools/navigate.ts` with Python's current owning implementations before making further changes. Do not assume continued parity.

Shared frontend now sends the latest user utterance as `currentRequest` and removes the current session's transcript messages from the separate history field. It still supplies the live transcript for conversational context. Navigation quiet timing is unchanged.

## Final-response voice navigation (Python only)

Python now excludes `navigate` from voice tools and requests a strict final response `{text, navigation}`; navigation is null or an allowlisted destination object. It validates complete output before returning it. Lookup tools remain available, and typed chat retains navigation tools. Port `voice_reply.py`, the voice-specific graph handling and prompt, and tests to Node in a later task. The shared browser supports both the new reply and legacy Node `destination` shape; it invalidates pending results/navigation on new user transcript content. The expanded live navigation test now asserts the Python structured-action contract and is not a Node test until Node is migrated. Re-run real-model and microphone workflows after that migration.

Python Live now acknowledges each fresh navigation request with one short sentence naming the understood destination (for example, Opening the Customer page), in the user's language. It must not use only Sure/Okay or add a post-arrival confirmation. Mirror this voice prompt change when migrating Node. The final navigation response and quiet timing are unchanged.

## Customers form controls (Python only)

Port the conditional `customer_form` text tool, customer form snapshot/input validation, and final voice `customerForm` action from `customer_actions.py`, `contracts.py`, `graph.py`, and `voice_reply.py`. Include the missing-detail, fill-only, submit, unavailable-page, and conflicting-action tests. The shared frontend supports the action already; Node does not advertise it. Browser storage and validation belong to the registered Customers form controller, not backend tools or arbitrary DOM selectors.


## Delegation model and thinking settings

The shared Settings dialog now offers a separate delegation model (or Use chat model) and Model default/Low/Medium/High thinking. `/api/speech/agent` receives the resolved `model` plus optional `reasoningEffort`. Python validates effort and sends `reasoning.effort` on every Responses step. Port that validation and forwarding to Node before claiming thinking-level parity; Node model selection already uses the request model. The Live speech model and client-delegation mode are unchanged. Preferences persist under `<widget storage key>:delegation` in localStorage.
