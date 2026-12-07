import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import {
  createCustomerForm,
  registerCustomerForm,
  type CustomerFields,
} from "@/lib/customer-form"
// AI attribution: Generated with AI assistance.
// Responsibility: Display sample customer data on the React page beside the Faces pages.
import { HYBRID_DESTINATIONS } from "@/lib/hybrid-navigation"

const sampleCustomers = [
  {
    id: "C001",
    name: "Alex Morgan",
    company: "Example Studio",
    city: "Toronto",
    email: "alex.morgan@example.com",
  },
  {
    id: "C002",
    name: "Jordan Lee",
    company: "Sample Supply",
    city: "Ottawa",
    email: "jordan.lee@example.com",
  },
  {
    id: "C003",
    name: "Taylor Smith",
    company: "Demo Services",
    city: "Vancouver",
    email: "taylor.smith@example.com",
  },
  {
    id: "C004",
    name: "Casey Brown",
    company: "Example Works",
    city: "Calgary",
    email: "casey.brown@example.com",
  },
  {
    id: "C005",
    name: "Riley Chen",
    company: "Sample Design",
    city: "Montreal",
    email: "riley.chen@example.com",
  },
]

const icons = {
  overview: "pi-th-large",
  projects: "pi-folder",
  customer: "pi-id-card",
  team: "pi-users",
  settings: "pi-cog",
}

/** Render the React-owned page; the shared host entry mounts chat separately. */
export function Customer() {
  const [form] = useState(() =>
    createCustomerForm(
      {
        getItem: (key) => localStorage.getItem(key),
        setItem: (key, value) => localStorage.setItem(key, value),
      },
      sampleCustomers
    )
  )
  const {
    rows: customers,
    draft,
    message,
    dialogOpen,
  } = useSyncExternalStore(form.subscribe, form.getSnapshot)
  useEffect(() => registerCustomerForm(form), [form])
  const [selectedId, setSelectedId] = useState("")
  const dialogRef = useRef<HTMLDialogElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (dialogOpen && !dialog.open) dialog.show()
    if (!dialogOpen && dialog.open) {
      const hadFocus = dialog.contains(document.activeElement)
      dialog.close()
      if (hadFocus) addRef.current?.focus()
    }
  }, [dialogOpen])
  const fields: {
    key: keyof CustomerFields
    label: string
    required?: boolean
  }[] = [
    { key: "name", label: "Name", required: true },
    { key: "company", label: "Company" },
    { key: "city", label: "City" },
    { key: "email", label: "Email", required: true },
  ]
  return (
    <div className="workspace" data-assistant-page>
      <aside className="sidebar">
        <a className="brand" href="/index.xhtml">
          <span className="brand-mark">f.</span>fieldwork
          <span className="brand-dot">®</span>
        </a>
        <div className="workspace-name">
          <span className="workspace-avatar">S</span>
          <div>
            Studio workspace<small>React page · Quarkus demo</small>
          </div>
        </div>
        <p className="nav-label">WORKSPACE</p>
        <nav aria-label="Workspace navigation">
          {HYBRID_DESTINATIONS.map((page) => {
            const icon = icons[page.id as keyof typeof icons]
            return (
              <a
                key={page.id}
                href={page.url}
                className={page.id === "customer" ? "active" : ""}
                aria-current={page.id === "customer" ? "page" : undefined}
              >
                <i className={`pi ${icon}`} aria-hidden="true" />
                {page.label}
              </a>
            )
          })}
        </nav>
        <div className="sidebar-note">
          <span className="live-dot" /> Room to do your best work.
          <p>Projects, people, and a helping hand when you need it.</p>
        </div>
        <div className="profile">
          <span className="workspace-avatar">MB</span>
          <div>
            Martin Bechard<small>Workspace owner</small>
          </div>
        </div>
      </aside>
      <div className="workspace-main">
        <header className="topbar">
          <div>
            Workspace <span>/</span> <strong>Customers</strong>
          </div>
          <div className="topbar-right">
            <span className="demo-label">React page · Quarkus demo</span>
          </div>
        </header>
        <main className="dashboard">
          <div className="page-heading">
            <div>
              <p className="eyebrow">CUSTOMER DATA</p>
              <h1>Customers</h1>
              <p className="technology-subtitle">
                Built with React · Served by Quarkus
              </p>
              <p>View customer details or add someone new.</p>
            </div>
          </div>
          <dialog
            ref={dialogRef}
            className="demo-page customer-dialog"
            onCancel={(event) => {
              event.preventDefault()
              form.close()
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault()
                form.close()
              }
            }}
            aria-labelledby="add-customer-heading"
          >
            <div className="customer-dialog-header">
              <h2 id="add-customer-heading">Add a customer</h2>
              <button
                type="button"
                aria-label="Close customer dialog"
                onClick={form.close}
              >
                ×
              </button>
            </div>
            <p>
              Enter the details below, or ask the assistant to fill them in.
              Name and email are required.
            </p>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                form.apply({
                  fields: {
                    name: null,
                    company: null,
                    city: null,
                    email: null,
                  },
                  submit: true,
                })
              }}
              noValidate
            >
              <div className="customer-fields">
                {fields.map(({ key, label, required }) => (
                  <label key={key} htmlFor={`customer-${key}`}>
                    {label}
                    {required ? " *" : ""}
                    <input
                      id={`customer-${key}`}
                      name={key}
                      type={key === "email" ? "email" : "text"}
                      required={required}
                      maxLength={key === "email" ? 254 : 200}
                      value={draft[key]}
                      onChange={(event) => form.edit(key, event.target.value)}
                    />
                  </label>
                ))}
              </div>
              <div className="customer-form-actions">
                <button type="submit">Add customer</button>
                <button type="button" onClick={form.reset}>
                  Clear form
                </button>
              </div>
              <p role="status" aria-live="polite">
                {message}
              </p>
            </form>
            <p className="customer-storage-note">
              Demo customers are saved only in this browser. Use fictional
              details.
            </p>
          </dialog>
          <section className="demo-page">
            <h2>Customer list</h2>
            <p>Select a customer to delete, or add someone new.</p>
            <div className="customer-form-actions">
              <button
                ref={addRef}
                type="button"
                className="customer-add"
                onClick={form.open}
              >
                Add customer
              </button>
              <button
                type="button"
                disabled={!selectedId}
                onClick={() => {
                  if (form.remove(selectedId)) setSelectedId("")
                }}
              >
                Delete
              </button>
            </div>
            {!dialogOpen && (
              <p role="status" aria-live="polite">
                {message}
              </p>
            )}
            <div
              className="customer-table-scroll"
              role="region"
              aria-label="Customer list"
              tabIndex={0}
            >
              <table className="customer-table">
                <caption>Sample customers and contact details</caption>
                <thead>
                  <tr>
                    <th scope="col">Select</th>
                    <th scope="col">ID</th>
                    <th scope="col">Name</th>
                    <th scope="col">Company</th>
                    <th scope="col">City</th>
                    <th scope="col">Email</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr
                      key={customer.id}
                      className={
                        selectedId === customer.id
                          ? "customer-selected"
                          : undefined
                      }
                    >
                      <td>
                        <input
                          type="radio"
                          name="selected-customer"
                          aria-label={`Select ${customer.name}`}
                          checked={selectedId === customer.id}
                          onChange={() => setSelectedId(customer.id)}
                        />
                      </td>
                      <th scope="row">{customer.id}</th>
                      <td>{customer.name}</td>
                      <td>{customer.company}</td>
                      <td>{customer.city}</td>
                      <td>{customer.email}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              <a className="hybrid-page-link" href="/index.xhtml">
                Back to Overview · PrimeFaces
              </a>
            </p>
          </section>
          <footer className="workspace-footer">
            FIELDWORK / STUDIO WORKSPACE
            <span>Sample customer data · Live assistant</span>
          </footer>
        </main>
      </div>
    </div>
  )
}
