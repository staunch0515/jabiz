package com.jabiz.quizbuks.it;

import com.jabiz.runtime.test.PostgresTestDatabase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The migration that fills the length of the cards' videos (V165, P13), run as written on stand-ins for the tables it
 * reads (only their columns it reads): a shared video's length, a video to watch's from its snapshot, an ordinary
 * video's from its material as the draft stood when the version was saved; whatever cannot be told for certain stays
 * none.
 */
class CardVideoLengthMigrationIT {

    private static final PostgresTestDatabase DB = PostgresTestDatabase.get();
    private static final String MIGRATION = "db/migration/V165__quizbuks_card_video_length.sql";
    private static final OffsetDateTime SAVED = OffsetDateTime.of(2026, 11, 1, 10, 0, 0, 0, ZoneOffset.UTC);
    private static final String YOUTUBE = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    private static final String VIMEO = "https://vimeo.com/76979871";
    private static final String PLAYER = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ";

    private String schema;
    private Connection c;

    @AfterEach
    void dropSchema() throws SQLException {
        if (c != null) {
            c.close();
        }
        if (schema != null) {
            DB.dropSchema(schema);
        }
    }

    @Test
    void theMigrationFillsWhatIsKnownForCertainAndNothingElse() throws Exception {
        schema = "it_vlen_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        try (Connection p = DB.connect("public")) {
            execute(p, "CREATE SCHEMA " + schema);
        }
        c = DB.connect(schema);
        execute(c, "CREATE TABLE qb_publication_card (publication_id uuid PRIMARY KEY, version_id uuid NOT NULL, "
            + "video varchar(2000), watch_required boolean NOT NULL, shared_video_id varchar(36), "
            + "video_duration_sec numeric(5, 0))");
        execute(c, "CREATE TABLE qb_shared_video (shared_video_id varchar(36) PRIMARY KEY, "
            + "duration_sec numeric(5, 0) NOT NULL)");
        execute(c, "CREATE TABLE qb_quiz_version_version (row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "
            + "version_id uuid NOT NULL, version_no integer NOT NULL, created_time timestamptz NOT NULL, "
            + "quiz_id uuid NOT NULL, content text NOT NULL)");
        execute(c, "CREATE TABLE qb_material_version (row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "
            + "material_id uuid NOT NULL, version_no integer NOT NULL, created_time timestamptz NOT NULL, "
            + "is_deleted boolean NOT NULL DEFAULT false, quiz_id uuid NOT NULL, kind varchar(20) NOT NULL, "
            + "url varchar(2000), variant_of uuid, duration_sec numeric(5, 0))");
        execute(c, "INSERT INTO qb_shared_video VALUES ('shared-1', 95)");

        Map<String, Integer> expected = new LinkedHashMap<>();
        // A shared video takes the card: its length.
        expected.put(card(quiz(video(YOUTUBE, null, false)), "shared-1", false), 95);
        // A video to watch keeps the card from a shared one: its length from the snapshot.
        expected.put(card(quiz(video(YOUTUBE, 60, true)), "shared-1", true), 60);
        // An ordinary video: its material's length as the draft stood when the version was saved, not a later one.
        UUID ordinary = quiz(video(YOUTUBE, null, false));
        UUID material = material(ordinary, YOUTUBE, 130, null, SAVED.minusDays(2));
        materialVersion(material, 2, ordinary, YOUTUBE, 200, null, SAVED.plusDays(1), false);
        expected.put(card(ordinary), 130);
        // Two videos of the same length; two of different lengths cannot tell which one the card shows.
        UUID same = quiz(video(YOUTUBE, null, false), video(VIMEO, null, false));
        material(same, YOUTUBE, 90, null, SAVED.minusDays(1));
        material(same, VIMEO, 90, null, SAVED.minusDays(1));
        expected.put(card(same), 90);
        UUID different = quiz(video(YOUTUBE, null, false), video(VIMEO, null, false));
        material(different, YOUTUBE, 90, null, SAVED.minusDays(1));
        material(different, VIMEO, 45, null, SAVED.minusDays(1));
        expected.put(card(different), null);
        // A video with no length, or one only another language's material has: none.
        UUID unknown = quiz(video(YOUTUBE, null, false));
        UUID base = material(unknown, YOUTUBE, null, null, SAVED.minusDays(1));
        material(unknown, YOUTUBE, 77, base, SAVED.minusDays(1));
        expected.put(card(unknown), null);
        // A material removed before the version was saved does not count; one given its length only later neither.
        UUID removed = quiz(video(YOUTUBE, null, false));
        UUID gone = material(removed, YOUTUBE, 40, null, SAVED.minusDays(3));
        materialVersion(gone, 2, removed, YOUTUBE, 40, null, SAVED.minusDays(2), true);
        material(removed, YOUTUBE, null, null, SAVED.minusDays(1));
        expected.put(card(removed), null);
        UUID later = quiz(video(YOUTUBE, null, false));
        material(later, YOUTUBE, 50, null, SAVED.plusHours(1));
        expected.put(card(later), null);
        // Two materials of the same address and different lengths: none.
        UUID twice = quiz(video(YOUTUBE, null, false));
        material(twice, YOUTUBE, 30, null, SAVED.minusDays(1));
        material(twice, YOUTUBE, 31, null, SAVED.minusDays(1));
        expected.put(card(twice), null);
        // A card with a length keeps it; one without a video stays without.
        UUID kept = quiz(video(YOUTUBE, 120, true));
        String keptCard = card(kept);
        execute(c, "UPDATE qb_publication_card SET video_duration_sec = 120 WHERE publication_id = '" + keptCard + "'");
        expected.put(keptCard, 120);
        UUID noVideo = quiz(video(YOUTUBE, 30, true));
        String noVideoCard = UUID.randomUUID().toString();
        insert(c, "INSERT INTO qb_publication_card (publication_id, version_id, video, watch_required) "
            + "VALUES (?::uuid, ?::uuid, NULL, false)", noVideoCard, versionOf(noVideo));
        expected.put(noVideoCard, null);

        execute(c, migration());

        for (Map.Entry<String, Integer> card : expected.entrySet()) {
            try (PreparedStatement select = c.prepareStatement(
                "SELECT video_duration_sec FROM qb_publication_card WHERE publication_id = ?::uuid")) {
                select.setString(1, card.getKey());
                try (ResultSet row = select.executeQuery()) {
                    assertThat(row.next()).isTrue();
                    Object value = row.getObject(1);
                    assertThat(value == null ? null : ((Number) value).intValue()).as(card.getKey())
                        .isEqualTo(card.getValue());
                }
            }
        }
    }

    private final Map<UUID, UUID> versions = new LinkedHashMap<>();

    private static String video(String url, Integer durationSec, boolean watch) {
        return "{\"kind\": \"VIDEO_LINK\", \"url\": \"" + url + "\""
            + (watch ? ", \"watchToAnswer\": true" : "")
            + (durationSec == null ? "" : ", \"durationSec\": " + durationSec) + "}";
    }

    /** A quiz with one version holding these materials (and a text material, which never counts). */
    private UUID quiz(String... materials) throws SQLException {
        UUID quiz = UUID.randomUUID();
        UUID version = UUID.randomUUID();
        String content = "{\"materials\": [{\"kind\": \"TEXT\", \"url\": null}, " + String.join(", ", materials)
            + "]}";
        insert(c, "INSERT INTO qb_quiz_version_version (version_id, version_no, created_time, quiz_id, content) "
            + "VALUES (?::uuid, 1, ?, ?::uuid, ?)", version.toString(), SAVED, quiz.toString(), content);
        // A later row of the version (it never changes its content) does not move the time it was saved.
        insert(c, "INSERT INTO qb_quiz_version_version (version_id, version_no, created_time, quiz_id, content) "
            + "VALUES (?::uuid, 2, ?, ?::uuid, ?)", version.toString(), SAVED.plusDays(5), quiz.toString(), content);
        versions.put(quiz, version);
        return quiz;
    }

    private String versionOf(UUID quiz) {
        return versions.get(quiz).toString();
    }

    private String card(UUID quiz) throws SQLException {
        return card(quiz, null, false);
    }

    private String card(UUID quiz, String sharedVideoId, boolean watchRequired) throws SQLException {
        String id = UUID.randomUUID().toString();
        insert(c, "INSERT INTO qb_publication_card (publication_id, version_id, video, watch_required, "
            + "shared_video_id) VALUES (?::uuid, ?::uuid, ?, ?, ?)", id, versionOf(quiz), PLAYER, watchRequired,
            sharedVideoId);
        return id;
    }

    private UUID material(UUID quiz, String url, Integer durationSec, UUID variantOf, OffsetDateTime at)
        throws SQLException {
        UUID id = UUID.randomUUID();
        materialVersion(id, 1, quiz, url, durationSec, variantOf, at, false);
        return id;
    }

    private void materialVersion(UUID id, int versionNo, UUID quiz, String url, Integer durationSec, UUID variantOf,
        OffsetDateTime at, boolean deleted) throws SQLException {
        insert(c, "INSERT INTO qb_material_version (material_id, version_no, created_time, is_deleted, quiz_id, kind, "
            + "url, variant_of, duration_sec) VALUES (?::uuid, ?, ?, ?, ?::uuid, 'VIDEO_LINK', ?, ?::uuid, ?)",
            id.toString(), versionNo, at, deleted, quiz.toString(), url,
            variantOf == null ? null : variantOf.toString(), durationSec);
    }

    private static String migration() throws IOException {
        try (InputStream in = CardVideoLengthMigrationIT.class.getClassLoader().getResourceAsStream(MIGRATION)) {
            assertThat(in).as(MIGRATION).isNotNull();
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static void execute(Connection c, String sql) throws SQLException {
        try (Statement statement = c.createStatement()) {
            statement.execute(sql);
        }
    }

    private static void insert(Connection c, String sql, Object... values) throws SQLException {
        try (PreparedStatement statement = c.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) {
                statement.setObject(i + 1, values[i]);
            }
            statement.execute();
        }
    }
}
