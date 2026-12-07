import { z } from "zod"

export const customerFieldsSchema = z
  .object({
    name: z.string().max(200),
    company: z.string().max(200),
    city: z.string().max(200),
    email: z.string().max(254),
  })
  .strict()
export const customerFormActionSchema = z
  .object({
    fields: z
      .object({
        name: z.string().max(200).nullable(),
        company: z.string().max(200).nullable(),
        city: z.string().max(200).nullable(),
        email: z.string().max(254).nullable(),
      })
      .strict(),
    submit: z.boolean(),
  })
  .strict()
export type CustomerFields = z.infer<typeof customerFieldsSchema>
export type CustomerFormAction = z.infer<typeof customerFormActionSchema>
export type Customer = CustomerFields & { id: string }
export type CustomerFormResult = {
  status: "filled" | "added" | "invalid" | "unavailable"
  message: string
  fields?: CustomerFields
  customer?: Customer
}
const STORAGE_KEY = "fieldwork:customers:v1"
const empty: CustomerFields = { name: "", company: "", city: "", email: "" }
const savedSchema = z
  .array(customerFieldsSchema.extend({ id: z.string().min(1) }))
  .max(1000)

/** The visible form and assistant share this controller, validation and persistence. */
export function createCustomerForm(
  storage: Pick<Storage, "getItem" | "setItem">,
  seeds: Customer[]
) {
  let added: Customer[] = []
  let deletedSeedIds: string[] = []
  let loadError = ""
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) || "[]")
    if (Array.isArray(saved)) added = savedSchema.parse(saved)
    else {
      const parsed = z
        .object({ added: savedSchema, deletedSeedIds: z.array(z.string()) })
        .strict()
        .parse(saved)
      added = parsed.added
      deletedSeedIds = parsed.deletedSeedIds
    }
  } catch {
    loadError =
      "Saved customers could not be read. New customers cannot be saved until browser storage is available."
  }
  let state = {
    rows: [
      ...seeds.filter((row) => !deletedSeedIds.includes(row.id)),
      ...added,
    ],
    dialogOpen: false,
    draft: { ...empty },
    message: loadError,
  }
  const listeners = new Set<() => void>()
  const publish = () => {
    for (const listener of listeners) listener()
  }
  const apply = (input: CustomerFormAction): CustomerFormResult => {
    const action = customerFormActionSchema.parse(input)
    const draft = { ...state.draft }
    for (const key of Object.keys(draft) as (keyof CustomerFields)[]) {
      if (action.fields[key] !== null) draft[key] = action.fields[key]!.trim()
    }
    let result: CustomerFormResult = {
      status: "filled",
      message:
        "Customer fields updated. Review them and choose Add customer to save.",
      fields: draft,
    }
    state = { ...state, draft, dialogOpen: true }
    if (action.submit) {
      let error = !draft.name
        ? "Enter a customer name."
        : !z.string().email().safeParse(draft.email).success
          ? "Enter a valid email address."
          : ""
      if (
        !error &&
        state.rows.some(
          (row) => row.email.toLowerCase() === draft.email.toLowerCase()
        )
      )
        error = "A customer with this email address already exists."
      if (!error && loadError) error = loadError
      if (!error && added.length >= 1000)
        error = "This demo has reached its customer limit."
      if (error) result = { status: "invalid", message: error, fields: draft }
      else {
        const nextId =
          Math.max(
            0,
            ...[...seeds, ...state.rows].map(
              (row) => Number(row.id.replace(/^C/, "")) || 0
            )
          ) + 1
        const customer = { id: `C${String(nextId).padStart(3, "0")}`, ...draft }
        try {
          storage.setItem(
            STORAGE_KEY,
            JSON.stringify({ added: [...added, customer], deletedSeedIds })
          )
          added = [...added, customer]
          state = {
            ...state,
            rows: [...state.rows, customer],
            dialogOpen: false,
            draft: { ...empty },
          }
          result = {
            status: "added",
            message: `Added ${customer.name} to Customers.`,
            customer,
          }
        } catch {
          result = {
            status: "invalid",
            message:
              "Could not save the customer in this browser. Your fields have been kept.",
            fields: draft,
          }
        }
      }
    }
    state = { ...state, message: result.message }
    publish()
    return result
  }
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    edit: (field: keyof CustomerFields, value: string) => {
      state = {
        ...state,
        draft: { ...state.draft, [field]: value },
        message: "",
      }
      publish()
    },
    reset: () => {
      state = { ...state, draft: { ...empty }, message: "" }
      publish()
    },
    open: () => {
      state = { ...state, dialogOpen: true, message: "" }
      publish()
    },
    close: () => {
      state = { ...state, dialogOpen: false }
      publish()
    },
    remove: (id: string) => {
      const customer = state.rows.find((row) => row.id === id)
      if (!customer) return false
      try {
        if (loadError) throw Error(loadError)
        const nextAdded = added.filter((row) => row.id !== id)
        const nextDeleted = seeds.some((row) => row.id === id)
          ? [...new Set([...deletedSeedIds, id])]
          : deletedSeedIds
        storage.setItem(
          STORAGE_KEY,
          JSON.stringify({ added: nextAdded, deletedSeedIds: nextDeleted })
        )
        added = nextAdded
        deletedSeedIds = nextDeleted
        state = {
          ...state,
          rows: state.rows.filter((row) => row.id !== id),
          message: `Deleted ${customer.name} from Customers.`,
        }
        publish()
        return true
      } catch {
        state = {
          ...state,
          message:
            "Could not delete the customer in this browser. The customer has been kept.",
        }
        publish()
        return false
      }
    },
    apply,
  }
}

type Controller = ReturnType<typeof createCustomerForm>
let active: Controller | undefined
export function registerCustomerForm(controller: Controller) {
  active = controller
  return () => {
    if (active === controller) active = undefined
  }
}
export function readCustomerForm() {
  return active ? { fields: active.getSnapshot().draft } : undefined
}
export function runCustomerFormAction(
  action: CustomerFormAction
): CustomerFormResult {
  if (!active)
    return {
      status: "unavailable",
      message: "Open the Customers page before using its form.",
    }
  return active.apply(action)
}
