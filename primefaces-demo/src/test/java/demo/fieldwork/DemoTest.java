package demo.fieldwork;

import io.quarkus.test.common.QuarkusTestResource;
import io.quarkus.test.junit.QuarkusTest;
import org.junit.jupiter.api.Test;
import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

/**
 * AI attribution: Generated with AI assistance.
 * Responsibility: Verify rendered Faces pages, bundled chat resources, and the Java API boundary.
 * Runs Quarkus on a random port with a local upstream; never calls the paid AI service.
 */
@QuarkusTest
@QuarkusTestResource(AssistantStub.class)
class DemoTest {
    @Test
    void rendersJavaDataAndRealPrimeFacesControls() {
        given().get("/index.xhtml").then().statusCode(200)
                .body(containsString("PrimeFaces + Java demo"), containsString("Customer portal"),
                        containsString("ui-progressbar"), containsString("jakarta.faces.ViewState"),
                        containsString("id=\"fieldwork-chat\""), not(containsString("#{workspace")),
                        not(containsString(";jsessionid=")));
    }

    @Test
    void rendersRequestedPageAndFallsBackForUnknownView() {
        given().queryParam("view", "team").get("/index.xhtml").then().statusCode(200)
                .body(containsString("Good work takes good people."), not(containsString("Customer portal")));
        given().queryParam("view", "settings").get("/index.xhtml").then().statusCode(200)
                .body(containsString("Make room for your way of working."));
        given().queryParam("view", "unknown").get("/index.xhtml").then().statusCode(200)
                .body(containsString("A good day to move things forward."));
    }

    @Test
    void servesBundledReactAndStylesFromJava() {
        given().get("/widget/widget.js").then().statusCode(200).body(containsString("fieldwork:primefaces:chat:v1"));
        given().get("/widget/widget.css").then().statusCode(200).body(containsString(".chat-panel"));
    }

    @Test
    void servesReactCustomerAlongsideFacesAndLinksToIt() {
        given().get("/customer.html").then().statusCode(200)
                .body(containsString("id=\"customer-root\""), containsString("/widget/widget.js"),
                        containsString("id=\"fieldwork-chat\""), not(containsString("jakarta.faces.ViewState")));
        given().get("/index.xhtml").then().statusCode(200)
                .body(containsString("href=\"/customer.html\""));
    }

    @Test
    void preservesChatStreamAndProtocolHeader() {
        given().contentType("application/json").body("{}").post("/api/chat").then().statusCode(200)
                .header("x-vercel-ai-ui-message-stream", "v1")
                .header("Cache-Control", "no-store")
                .body(containsString("data: [DONE]"));
    }

    @Test
    void forwardsSpeechBodyAndDoesNotForwardBrowserOrigin() {
        given().contentType("application/octet-stream").body(new byte[] {1, 2, 3, 4})
                .post("/api/speech/whisper").then().statusCode(200)
                .body("bytes", equalTo(4), "method", equalTo("POST"), "originForwarded", equalTo(false));
    }

    @Test
    void rejectsForeignOriginsAndUnknownRoutes() {
        given().header("Origin", "https://example.org").body("{}").post("/api/chat").then().statusCode(403);
        given().header("Sec-Fetch-Site", "cross-site").body("{}").post("/api/speech/session").then().statusCode(403);
        given().body("{}").post("/api/unlisted").then().statusCode(404);
    }

    @Test
    void preservesUpstreamFailures() {
        given().body("unavailable").post("/api/speech/agent").then().statusCode(503)
                .body("error", equalTo("upstream unavailable"));
    }
}
