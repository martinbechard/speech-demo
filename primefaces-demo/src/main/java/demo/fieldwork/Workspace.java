package demo.fieldwork;

import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Named;
import java.util.List;
import java.util.Map;

/**
 * AI attribution: Generated with AI assistance.
 * Responsibility: Supply Fieldwork sample data and the current view to Facelets.
 * Faces creates this request bean; for example view=projects selects the Projects page.
 */
@Named
@RequestScoped
public class Workspace {
    private static final Map<String, String> VIEWS = Map.of(
            "overview", "Overview", "projects", "Projects", "team", "Team", "settings", "Settings");
    private String view = "overview";

    /** Return the selected navigation ID for rendering active links. */
    public String getView() { return view; }

    /** Accept a query-string view ID; unknown IDs display Overview. */
    public void setView(String view) { this.view = view != null && VIEWS.containsKey(view) ? view : "overview"; }

    /** Return the page label for the selected view. */
    public String getLabel() { return VIEWS.get(view); }

    /** Return whether this view displays the sample project dashboard. */
    public boolean isProjectView() { return view.equals("overview") || view.equals("projects"); }

    /** Return immutable sample cards, shared in appearance with the React demo. */
    public List<Project> getProjects() {
        return List.of(
                new Project("Customer portal", "Product & engineering", "In progress", 68, "JL · AK", "#397d80"),
                new Project("Brand refresh", "Design studio", "In review", 90, "MR · CS", "#a37c49"),
                new Project("Onboarding flow", "Customer experience", "In progress", 42, "AK · RT", "#6d76a1"));
    }

    /** Immutable project data; Facelets reads the record properties through EL. */
    public record Project(String name, String team, String status, int progress, String people, String color) {}
}
