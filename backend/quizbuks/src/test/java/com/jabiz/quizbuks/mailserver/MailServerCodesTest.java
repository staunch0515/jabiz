package com.jabiz.quizbuks.mailserver;

import com.jabiz.mail.MailSenderSettings;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Properties;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/** B-5 S35-1: each refused mail-server setting has its own code and sentence in every language. */
class MailServerCodesTest {

    @Test
    void everyFieldThePlatformNamesHasItsOwnCode() {
        assertThat(List.of("host", "port", "tls", "username", "password", "fromAddress", "fromName").stream()
            .map(MailServerCodes::ofField).toList()).containsExactly(MailServerCodes.HOST, MailServerCodes.PORT,
                MailServerCodes.TLS, MailServerCodes.USERNAME, MailServerCodes.PASSWORD, MailServerCodes.FROM_ADDRESS,
                MailServerCodes.FROM_NAME);
        assertThat(MailServerCodes.ofField(null)).isEqualTo(MailServerCodes.INVALID);
        assertThat(MailServerCodes.ofField("other")).isEqualTo(MailServerCodes.INVALID);
    }

    @Test
    void theFieldOfEachPlatformProblemIsKnown() {
        MailSenderSettings bad = new MailSenderSettings("no-such-host.invalid", 1732, null, " ", null, "x",
            "n".repeat(MailSenderSettings.MAX_NAME + 1));
        assertThat(bad.problems().stream().map(QbMailServers::fieldOf).map(MailServerCodes::ofField))
            .doesNotContain(MailServerCodes.INVALID).hasSize(bad.problems().size());
    }

    @Test
    void thePortSentenceListsThePlatformsPortsInEveryLanguage() throws Exception {
        List<String> ports = MailSenderSettings.PORTS.stream().sorted().map(String::valueOf).toList();
        for (String language : List.of("en", "zh", "ja")) {
            String text = messages(language).getProperty(MailServerCodes.PORT);
            Matcher numbers = Pattern.compile("\\d+").matcher(text);
            List<String> found = numbers.results().map(r -> r.group()).toList();
            assertThat(found).as(language).isEqualTo(ports);
            for (String code : MailServerCodes.ALL) {
                assertThat(messages(language).getProperty(code)).as(language + " " + code).isNotBlank();
            }
        }
    }

    private static Properties messages(String language) throws Exception {
        Properties properties = new Properties();
        try (InputStream in = MailServerCodesTest.class.getResourceAsStream("/messages_" + language + ".properties")) {
            properties.load(new InputStreamReader(in, StandardCharsets.UTF_8));
        }
        return properties;
    }
}
