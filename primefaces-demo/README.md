# Fieldwork PrimeFaces demo

This second Fieldwork UI runs on **http://127.0.0.1:3200**. Its tagline is **PrimeFaces + Java demo**. The original React demo runs on **http://127.0.0.1:3100** and has the tagline **React demo**. Both taglines appear in the sidebar and top bar, including on narrow screens where the sidebar is hidden.

Quarkus serves the Faces pages, Java workspace data, PrimeFaces controls, and the bundled React assistant. The React widget mounts outside the Faces form and AJAX update targets. Refresh projects performs a PrimeFaces AJAX request without remounting chat. Sidebar and assistant navigation load server-rendered pages; session storage restores completed conversations and the open state on the new page. Unsent drafts survive same-tab navigation and refresh through session storage; assistant voice navigation waits for 1.8 seconds of quiet playback and captions, without requiring a new spoken response. Pending backend work postpones the handoff. Live voice reconnects on the destination page using a tab-scoped session flag; manual stop, inactivity, and connection errors clear it. Browser audio restrictions may require clicking Play assistant voice after reconnect.

The Java servlet forwards `/api/chat` and the three `/api/speech/*` endpoints to the existing Node AI service on port 3100. Both apps therefore use the same server-side SDK key and AI implementation. This is a Java host integration demo; the AI SDK execution remains in Node. The Java app serves its dashboard without Node, but chat and OpenAI voice features require that service. Each origin has separate browser storage.

## Build and run

Requires Java 21 or newer, Maven, Node, and the root project's installed dependencies. Run these commands from the repository root:

```powershell
# Optional clean must run before building the generated widget.
mvn -f primefaces-demo/pom.xml clean
pnpm run build
pnpm run build:primefaces
mvn -f primefaces-demo/pom.xml package
```

Start the existing AI service in one terminal (it loads the root `.env.local` and `.env`):

```powershell
pnpm start
```

Start Java in a second terminal:

```powershell
java -jar primefaces-demo/target/quarkus-app/quarkus-run.jar
```

Open [React](http://127.0.0.1:3100) and [PrimeFaces](http://127.0.0.1:3200). Both bind to loopback by default. Stop each process with Ctrl+C.

If pnpm's environment-specific pre-run install check fails, the same frontend builds can be invoked directly on Windows:

```powershell
& .\node_modules\.bin\tsc.cmd --noEmit
& .\node_modules\.bin\vite.cmd build
& .\node_modules\.bin\vite.cmd build --config vite.widget.config.ts
& .\node_modules\.bin\tsx.cmd server/index.ts --production
```

Run Maven `package` again after changing Java, Facelets, or the widget bundle. `target/generated-resources` is generated and ignored; Maven packages it into the application. Keep the entire `target/quarkus-app` directory when moving the packaged app.

Override Java's port with `-Dquarkus.http.port=3201` before `-jar`. If the Node service moves, set `-Dfieldwork.chat-origin=http://127.0.0.1:3101` as well. The default Java port does not consume Node's `PORT` variable.

## Verification

### React and PrimeFaces page navigation

The [Customer](http://127.0.0.1:3200/customer.html) is a React page displaying five fictional customers with IDs, names, companies, cities, and email addresses, served by the same Quarkus application. Open it from the PrimeFaces sidebar menu. Its sidebar and “Back to Overview · PrimeFaces” link return to the Faces pages.

Both page types load the same widget bundle, storage key, and host callback from `lib/hybrid-navigation.ts`. Ask the assistant “Open Customer” or “Go back to Overview” to exercise the same destinations. The callback accepts only registered routes on the current origin. Full document navigation preserves completed messages, the selected model, and the panel's open state through session storage; it also preserves unsent drafts, while live voice establishes a new connection using the saved session flag. Browser Back/Forward and direct loading of `/customer.html` are supported. `get_current_page_path` returns only the current path and query string from the request snapshot, allowing location checks without page content. `read_page` reads the customer list on Customer and the server-rendered content on Faces pages.

The host stylesheet opts into a short [same-origin document transition](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/%40view-transition). Browsers without support use ordinary navigation; reduced-motion preferences disable the animation. No iframe or HTML-fragment replacement is used.

Run `node --import tsx --test tests/hybrid-navigation.test.ts tests/chat-session.test.ts` from the repository root to check route handoffs and session persistence.

### Java integration tests

`mvn -f primefaces-demo/pom.xml test` runs Quarkus on a random port with a local mock upstream. Tests cover rendered Java data and page navigation, PrimeFaces resources, bundled React assets, chat protocol forwarding, speech bodies, upstream errors, and rejection of foreign origins and unknown routes. Tests do not use the SDK key or make paid AI calls.

The servlet checks browser origins, allows only the existing AI routes, bounds incoming bodies, and streams responses without collecting the whole reply. The demo has no authentication; retain loopback binding for local use, as with the existing React demo.

Dependencies follow the [Quarkiverse PrimeFaces extension](https://docs.quarkiverse.io/quarkus-primefaces/dev/index.html): extension 4.16.1, Quarkus 3.33.4, PrimeFaces 16.0.1, and MyFaces 4.1.4. Only JVM packaging is exercised here.
