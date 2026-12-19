package com.jabiz.quizbuks.consult;

import com.jabiz.quizbuks.content.QbTexts;
import com.jabiz.quizbuks.content.ai.ConsultReply;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * An AI message of a consultation as stored ({@code QbAiConsultMessage.body}): the reply's JSON document, the one form
 * the pages and the administrators' page read; and the opening question, the platform's own (asked before any call,
 * so that starting a consultation costs nothing), in the three languages the pages write it in too.
 */
public final class ConsultMessages {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** The opening of a Sponsor's consultation (board SAI-s ①), by language. */
    static final Map<String, ConsultReply> SPONSOR_OPENING = Map.of(
        "zh", opening("我能看到你的知识问答、发布、技能与成就和奖励。我先问几个问题，再给你一份方案。这次最想解决什么？",
            List.of("让更多人来店里", "推新品", "老客多回来几次", "合格的人少", "员工培训", "其他（在下面写）")),
        "ja", opening("あなたのクイズ、公開、スキルと実績、報酬を見ることができます。いくつか質問してから、プランをお出しします。"
                + "今回いちばん解決したいことは何ですか？",
            List.of("もっと来店してほしい", "新商品を広めたい", "常連にもっと来てほしい", "合格する人が少ない", "スタッフの研修",
                "その他（下に書く）")),
        "en", opening("I can see your quizzes, publications, skills and achievements, and rewards. I'll ask a few "
                + "questions, then give you a plan. What do you most want to solve this time?",
            List.of("More people visiting the shop", "Launching a new product", "Regulars coming back more",
                "Few people pass", "Staff training", "Something else (write below)")));

    /**
     * The opening of a business-site visitor's consultation (boards B11 ①, Ai): the industry, the first of the five
     * questions in their fixed order. The greeting above it is the page's own (it names the brand, from the brand
     * profile); this is the question and its options, stored as the consultation's first message.
     */
    static final Map<String, ConsultReply> VISITOR_OPENING = Map.of(
        "zh", opening("你做什么行业？", List.of("餐饮", "零售与自有品牌", "美容美发与健身", "教育培训", "B2B 软件与服务",
            "其他行业（在下面写）")),
        "ja", opening("どんな業種ですか？", List.of("飲食", "小売・自社ブランド", "美容・理容・フィットネス", "教育・スクール",
            "B2B ソフトウェア・サービス", "その他の業種（下に書く）")),
        "en", opening("What industry are you in?", List.of("Food and drink", "Retail and own brands",
            "Beauty, hair and fitness", "Education and training", "B2B software and services",
            "Another industry (write below)")));

    private ConsultMessages() {}

    private static ConsultReply opening(String text, List<String> options) {
        return new ConsultReply(ConsultReply.QUESTION, text, null, options, List.of(), List.of(), null, null, null);
    }

    /** The languages the opening is written in, each by itself: what {@link QbTexts} picks among. */
    private static final Map<String, String> OPENING_LANGUAGES = Map.of("zh", "zh", "ja", "ja", "en", "en");

    /**
     * The opening question of a Sponsor's consultation in {@code language}: picked by the one rule ({@link QbTexts}),
     * the platform's own text written in English first for any other language.
     */
    public static ConsultReply sponsorOpening(String language) {
        return SPONSOR_OPENING.get(QbTexts.in(OPENING_LANGUAGES, language, "en"));
    }

    /** The opening question of a visitor's consultation in {@code language}, by the same rule as the Sponsor's. */
    public static ConsultReply visitorOpening(String language) {
        return VISITOR_OPENING.get(QbTexts.in(OPENING_LANGUAGES, language, "en"));
    }

    public static String toJson(ConsultReply reply) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("kind", reply.kind());
        body.put("text", reply.text());
        if (reply.notAvailable() != null) {
            body.put("notAvailable", reply.notAvailable());
        }
        body.put("options", reply.options());
        if (ConsultReply.PLAN.equals(reply.kind())) {
            body.put("cases", reply.cases());
            List<Map<String, Object>> steps = new ArrayList<>();
            reply.steps().forEach(step -> steps.add(Map.of("area", step.area(), "text", step.text())));
            body.put("steps", steps);
        }
        return JSON.writeValueAsString(body);
    }

    /**
     * What the AI said in a stored message, as the conversation sent with the next answer: its words, the "not
     * available" note, the options or the plan's steps, in one plain text.
     */
    public static String historyText(String body) {
        JsonNode root;
        try {
            root = JSON.readTree(body);
        } catch (JacksonException e) {
            return body;
        }
        StringBuilder text = new StringBuilder();
        if (root.hasNonNull("notAvailable")) {
            text.append(root.get("notAvailable").asString()).append('\n');
        }
        text.append(root.path("text").asString(""));
        JsonNode options = root.get("options");
        if (options != null && options.isArray() && !options.isEmpty()) {
            text.append("\nOptions: ");
            List<String> values = new ArrayList<>();
            options.forEach(option -> values.add(option.asString()));
            text.append(String.join(" | ", values));
        }
        JsonNode steps = root.get("steps");
        if (steps != null && steps.isArray()) {
            JsonNode cases = root.get("cases");
            if (cases != null && cases.isArray() && !cases.isEmpty()) {
                List<String> values = new ArrayList<>();
                cases.forEach(item -> values.add(item.asString()));
                text.append("\nCases: ").append(String.join(" | ", values));
            }
            steps.forEach(step -> text.append("\n").append(step.path("area").asString("")).append(": ")
                .append(step.path("text").asString("")));
        }
        return text.toString();
    }
}
