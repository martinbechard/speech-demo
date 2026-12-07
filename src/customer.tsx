// AI attribution: Generated with AI assistance.
// Responsibility: Display sample customer data on the React page beside the Faces pages.
import { HYBRID_DESTINATIONS } from "@/lib/hybrid-navigation"

const customers = [
  { id: "C001", name: "Alex Morgan", company: "Example Studio", city: "Toronto", email: "alex.morgan@example.com" },
  { id: "C002", name: "Jordan Lee", company: "Sample Supply", city: "Ottawa", email: "jordan.lee@example.com" },
  { id: "C003", name: "Taylor Smith", company: "Demo Services", city: "Vancouver", email: "taylor.smith@example.com" },
  { id: "C004", name: "Casey Brown", company: "Example Works", city: "Calgary", email: "casey.brown@example.com" },
  { id: "C005", name: "Riley Chen", company: "Sample Design", city: "Montreal", email: "riley.chen@example.com" },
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
            Workspace <span>/</span> <strong>Customer</strong>
          </div>
          <div className="topbar-right">
            <span className="demo-label">React page · Quarkus demo</span>
          </div>
        </header>
        <main className="dashboard">
          <div className="page-heading">
            <div>
              <p className="eyebrow">CUSTOMER DATA</p>
              <h1>Customer</h1>
              <p className="technology-subtitle">Built with React · Served by Quarkus</p>
              <p>View customer names, companies, and contact details.</p>
            </div>
          </div>
          <section className="demo-page">
            <h2>Customer list</h2>
            <p>Fictional sample data for this demo.</p>
            <div className="customer-table-scroll" role="region" aria-label="Customer list" tabIndex={0}>
              <table className="customer-table">
                <caption>Sample customers and contact details</caption>
                <thead>
                  <tr>
                    <th scope="col">ID</th>
                    <th scope="col">Name</th>
                    <th scope="col">Company</th>
                    <th scope="col">City</th>
                    <th scope="col">Email</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id}>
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
