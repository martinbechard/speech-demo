package demo.fieldwork;

import com.sun.net.httpserver.HttpServer;
import io.quarkus.test.common.QuarkusTestResourceLifecycleManager;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/**
 * AI attribution: Generated with AI assistance.
 * Responsibility: Provide a local AI-service substitute without credentials or paid requests.
 * Quarkus tests start it on a random port and override only the upstream service origin.
 */
public class AssistantStub implements QuarkusTestResourceLifecycleManager {
    private HttpServer server;

    /** Start the isolated upstream and return its runtime configuration. */
    @Override
    public Map<String, String> start() {
        try {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/api/", exchange -> {
                byte[] input = exchange.getRequestBody().readAllBytes();
                boolean chat = exchange.getRequestURI().getPath().equals("/api/chat");
                boolean failed = new String(input, StandardCharsets.UTF_8).equals("unavailable");
                exchange.getResponseHeaders().set("Content-Type", chat ? "text/event-stream" : "application/json");
                exchange.getResponseHeaders().set("x-vercel-ai-ui-message-stream", "v1");
                String result = failed ? "{\"error\":\"upstream unavailable\"}"
                        : chat ? "data: {\"type\":\"start\",\"messageId\":\"demo\"}\n\ndata: [DONE]\n\n"
                        : "{\"method\":\"" + exchange.getRequestMethod() + "\",\"bytes\":" + input.length
                            + ",\"originForwarded\":" + exchange.getRequestHeaders().containsKey("Origin") + "}";
                exchange.sendResponseHeaders(failed ? 503 : 200, 0);
                try (var output = exchange.getResponseBody()) {
                    output.write(result.getBytes(StandardCharsets.UTF_8));
                    output.flush();
                }
            });
            server.start();
            return Map.of("fieldwork.chat-origin", "http://127.0.0.1:" + server.getAddress().getPort());
        } catch (IOException failure) {
            throw new IllegalStateException("Cannot start the test assistant service", failure);
        }
    }

    /** Stop the local upstream after the test runtime finishes. */
    @Override
    public void stop() { if (server != null) server.stop(0); }
}
