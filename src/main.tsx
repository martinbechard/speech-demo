import React from "react"
import { createRoot } from "react-dom/client"
import {
  ArrowUpRight,
  LayoutDashboard,
  FolderKanban,
  Users,
  Settings,
  Search,
  Bell,
  Circle,
  CheckCircle2,
} from "lucide-react"
import { ChatWidget } from "@/components/chat-widget"
import { TooltipProvider } from "@/components/ui/tooltip"
import "./globals.css"
import "./workspace.css"

const projects = [
  {
    name: "Customer portal",
    team: "Product & engineering",
    status: "In progress",
    progress: 68,
    people: "JL · AK",
    color: "#397d80",
  },
  {
    name: "Brand refresh",
    team: "Design studio",
    status: "In review",
    progress: 90,
    people: "MR · CS",
    color: "#a37c49",
  },
  {
    name: "Onboarding flow",
    team: "Customer experience",
    status: "In progress",
    progress: 42,
    people: "AK · RT",
    color: "#6d76a1",
  },
]
const destinations = [
  { id: "overview", label: "Overview", url: "/" },
  { id: "projects", label: "Projects", url: "/projects" },
  { id: "team", label: "Team", url: "/team" },
  { id: "settings", label: "Settings", url: "/settings" },
]
function App() {
  const [path, setPath] = React.useState(location.pathname)
  React.useEffect(() => {
    const update = () => setPath(location.pathname)
    window.addEventListener("popstate", update)
    return () => window.removeEventListener("popstate", update)
  }, [])
  const navigate = React.useCallback((url: string) => {
    window.history.pushState(null, "", url)
    setPath(location.pathname)
  }, [])
  const view =
    destinations.find((destination) => destination.url === path)?.label ??
    "Overview"
  return (
    <TooltipProvider>
      <div className="workspace" data-assistant-page>
        <aside className="sidebar">
          <a
            className="brand"
            href="/"
            onClick={(event) => {
              event.preventDefault()
              navigate("/")
            }}
          >
            <span className="brand-mark">f.</span>fieldwork
            <span className="brand-dot">®</span>
          </a>
          <div className="workspace-name">
            <span className="workspace-avatar">S</span>
            <div>
              Studio workspace<small>React demo</small>
            </div>
          </div>
          <p className="nav-label">WORKSPACE</p>
          <nav aria-label="Workspace navigation">
            {[
              ["Overview", LayoutDashboard],
              ["Projects", FolderKanban],
              ["Team", Users],
              ["Settings", Settings],
            ].map(([name, Icon]) => {
              const NavIcon = Icon as typeof LayoutDashboard
              return (
                <button
                  key={name as string}
                  className={view === name ? "active" : ""}
                  onClick={() =>
                    navigate(
                      destinations.find(
                        (destination) => destination.label === name
                      )!.url
                    )
                  }
                >
                  <NavIcon size={18} />
                  {name as string}
                  {name === "Projects" && <span className="nav-count">3</span>}
                </button>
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
              Workspace <span>/</span> <strong>{view}</strong>
            </div>
            <div className="topbar-right">
              <span className="demo-label">React demo</span>
              <Search size={18} aria-hidden="true" />
              <Bell size={18} aria-hidden="true" />
            </div>
          </header>
          <main className="dashboard">
            <div className="page-heading">
              <div>
                <p className="eyebrow">YOUR WORK, IN FOCUS</p>
                <h1>
                  {view === "Overview"
                    ? "A good day to move things forward."
                    : view}
                </h1>
                <p className="technology-subtitle">Built with React</p>
                <p>A shared space for the details and the bigger picture.</p>
              </div>
              <span className="date-label">Friday, December 4</span>
            </div>
            {view === "Overview" || view === "Projects" ? (
              <>
                <section
                  className="summary-grid"
                  aria-label="Workspace summary"
                >
                  <article>
                    <span>Active projects</span>
                    <strong>
                      03<small>Across 3 teams</small>
                    </strong>
                    <div className="summary-rule" />
                  </article>
                  <article>
                    <span>Tasks completed</span>
                    <strong>
                      24<small>This week</small>
                    </strong>
                    <div className="summary-rule amber" />
                  </article>
                  <article>
                    <span>Team members</span>
                    <strong>
                      08<small>Working together</small>
                    </strong>
                    <div className="summary-rule lilac" />
                  </article>
                </section>
                <section className="project-section">
                  <div className="section-heading">
                    <h2>Work in motion</h2>
                    <span>3 active projects</span>
                  </div>
                  <div className="project-grid">
                    {projects.map((project, index) => (
                      <article className="project-card" key={project.name}>
                        <div className="project-card-top">
                          <span
                            className="project-symbol"
                            style={{ color: project.color }}
                          >
                            <FolderKanban size={23} />
                          </span>
                          <span className="project-number">0{index + 1}</span>
                        </div>
                        <h3>{project.name}</h3>
                        <p>{project.team}</p>
                        <div className="progress-label">
                          <span>{project.status}</span>
                          <strong>{project.progress}%</strong>
                        </div>
                        <div className="progress-track">
                          <div
                            style={{
                              width: `${project.progress}%`,
                              background: project.color,
                            }}
                          />
                        </div>
                        <footer>
                          <span className="team-initials">
                            {project.people}
                          </span>
                          <ArrowUpRight size={18} />
                        </footer>
                      </article>
                    ))}
                  </div>
                </section>
                <section className="activity-section">
                  <div className="section-heading">
                    <h2>The latest</h2>
                    <span>Sample activity</span>
                  </div>
                  <div className="activity-row">
                    <CheckCircle2 size={19} />
                    <div>
                      <strong>Portal wireframes approved</strong>
                      <p>Jamie moved the design milestone to complete.</p>
                    </div>
                    <time>32 min ago</time>
                  </div>
                  <div className="activity-row">
                    <Circle size={19} />
                    <div>
                      <strong>A fresh direction for the brand</strong>
                      <p>Casey shared the updated visual concepts.</p>
                    </div>
                    <time>2 hours ago</time>
                  </div>
                </section>
              </>
            ) : (
              <section className="demo-page">
                <h2>
                  {view === "Team"
                    ? "Good work takes good people."
                    : "Make room for your way of working."}
                </h2>
                <p>
                  This is a sample {view.toLowerCase()} page. The assistant in
                  the corner is live—open it to start a conversation.
                </p>
              </section>
            )}
            <footer className="workspace-footer">
              FIELDWORK / STUDIO WORKSPACE
              <span>Sample data · Live assistant</span>
            </footer>
          </main>
        </div>
        <ChatWidget destinations={destinations} onNavigate={navigate} />
      </div>
    </TooltipProvider>
  )
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
