package demo.fieldwork;

import jakarta.inject.Inject;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Set;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * AI attribution: Generated with AI assistance.
 * Responsibility: Stream same-origin chat and speech requests to the existing AI service.
 * Quarkus manages this blocking servlet; POST /api/chat forwards to the configured origin.
 */
@WebServlet(urlPatterns = "/api/*")
public class ChatProxy extends HttpServlet {
    private static final Set<String> PATHS = Set.of("/chat", "/speech/whisper", "/speech/session", "/speech/agent");
    private static final int MAX_BODY = 25 * 1024 * 1024;
    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NEVER).build();

    @Inject
    @ConfigProperty(name = "fieldwork.chat-origin")
    String chatOrigin;

    @Override
    protected void doPost(HttpServletRequest request, HttpServletResponse response) throws IOException {
        response.setHeader("Cache-Control", "no-store");
        String origin = request.getHeader("Origin");
        String localOrigin = request.getScheme() + "://" + request.getHeader("Host");
        if ("cross-site".equals(request.getHeader("Sec-Fetch-Site"))
                || (origin != null && !origin.equals(localOrigin))) {
            error(response, 403, "Requests must come from this app.");
            return;
        }
        if (request.getPathInfo() == null || !PATHS.contains(request.getPathInfo())) {
            error(response, 404, "Not found.");
            return;
        }
        if (request.getContentLengthLong() > MAX_BODY) {
            error(response, 413, "Request is too large.");
            return;
        }
        byte[] body = request.getInputStream().readNBytes(MAX_BODY + 1);
        if (body.length > MAX_BODY) {
            error(response, 413, "Request is too large.");
            return;
        }
        HttpRequest.Builder upstream = HttpRequest.newBuilder(
                URI.create(chatOrigin).resolve("/api" + request.getPathInfo()))
                .timeout(Duration.ofMinutes(3))
                .POST(HttpRequest.BodyPublishers.ofByteArray(body));
        if (request.getContentType() != null) upstream.header("Content-Type", request.getContentType());
        // The browser origin is checked above; no browser credentials or origin are forwarded.
        try {
            HttpResponse<InputStream> result = client.send(upstream.build(), HttpResponse.BodyHandlers.ofInputStream());
            try (InputStream stream = result.body()) {
                response.setStatus(result.statusCode());
                for (String header : Set.of("content-type", "x-vercel-ai-ui-message-stream")) {
                    result.headers().firstValue(header).ifPresent(value -> response.setHeader(header, value));
                }
                byte[] buffer = new byte[4096];
                int count;
                while ((count = stream.read(buffer)) != -1) {
                    response.getOutputStream().write(buffer, 0, count);
                    response.flushBuffer();
                }
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            if (!response.isCommitted()) error(response, 502, "The assistant request was interrupted.");
        } catch (IOException unavailable) {
            if (!response.isCommitted()) error(response, 502, "The assistant service is unavailable. Start the React service on port 3100.");
            else throw unavailable;
        }
    }

    private static void error(HttpServletResponse response, int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.getWriter().write("{\"error\":\"" + message + "\"}");
    }

    /** Release the upstream client when Quarkus stops this servlet. */
    @Override
    public void destroy() {
        client.close();
        super.destroy();
    }
}
