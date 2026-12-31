package com.jabiz.quizbuks.messaging;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.i18n.I18nText;
import com.jabiz.quizbuks.content.QbTexts;

import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Who runs the site: the name, representative, address, telephone and invoice registration number the legal texts show
 * (the requester, 2026-12-31: an empty one must not keep the system from starting, and it is filled in in the
 * administration afterwards). One record, made empty by {@code QB_SETUP} and edited on the platform's generic page by
 * the content administrators.
 *
 * <p>The texts keep the blanks (【運営者名】…) as published; readers get them filled, so that filling a detail in needs
 * no new version and no new consent. A detail not given: the name is the product's, and the list line that shows the
 * other is left out. {@link #fill} is the SQL function {@code qb_legal_text} (V191): change both together.
 */
public final class SiteOwner {

    public static final String ENTITY = "QbSiteOwner";
    public static final String DATASET = QbLegal.defaultDataset(ENTITY);
    /** The details as the public legal pages show them. */
    public static final String PUBLIC_DATASET = "urn:jabiz:dataset:public:" + ENTITY;
    public static final String KEY_DICTIONARY = "urn:jabiz:dict:quizbuks:site-owner";
    /** The one record's key. */
    public static final String KEY = "SITE";

    /** The blanks of the legal texts the details fill. */
    public static final Set<String> BLANKS = Set.of("【運営者名】", "【代表者名】", "【住所】", "【電話番号】",
        "【適格請求書発行事業者登録番号】");

    static final String UNNAMED = "QuizBuks";

    public static final EntityDefinition DEFINITION = EntityDefinition.define(ENTITY, eb -> {
        eb.physicalTable("qb_site_owner_version");
        eb.primaryKey("ownerId");
        eb.field("ownerId", f -> f.physicalColumn("owner_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:site-owner"));
        eb.field("ownerKey", f -> f.physicalColumn("owner_key").immutable(true).required(true)
            .asCode(KEY_DICTIONARY, KEY));
        eb.field("name", f -> f.physicalColumn("name").apply(I18nText.of(200)));
        eb.field("representative", f -> f.physicalColumn("representative").apply(I18nText.of(200)));
        eb.field("address", f -> f.physicalColumn("address").apply(I18nText.of(300)));
        eb.field("phone", f -> f.physicalColumn("phone").asText(40));
        eb.field("registrationNo", f -> f.physicalColumn("registration_no").asText(20));
        eb.unique("uk_qb_site_owner_key", "ownerKey");
        eb.display("name");
        eb.temporal(t -> t.allowScheduled(false));
        eb.listView("default", lv -> lv
            .columns("name", "representative", "address", "phone", "registrationNo")
            .sorts("ownerKey")
            .defaultSort("ownerKey", true));
    });

    /** The details, each null while it is not given. */
    public record Details(Map<?, ?> name, Map<?, ?> representative, Map<?, ?> address, String phone,
        String registrationNo) {

        public static final Details NONE = new Details(null, null, null, null, null);
    }

    private static final Pattern UNFILLED_LINE = Pattern.compile("(^|\\n)- [^\\n]*【[^】\\n]{1,40}】[^\\n]*");

    /** The text in one language as its readers see it. */
    public static String fill(String text, String language, Details owner) {
        if (text == null) {
            return null;
        }
        String name = in(owner.name(), language);
        String filled = text.replace("【運営者名】", name == null ? UNNAMED : name);
        filled = replace(filled, "【代表者名】", in(owner.representative(), language));
        filled = replace(filled, "【住所】", in(owner.address(), language));
        filled = replace(filled, "【電話番号】", owner.phone());
        filled = replace(filled, "【適格請求書発行事業者登録番号】", owner.registrationNo());
        return UNFILLED_LINE.matcher(filled).replaceAll(Matcher.quoteReplacement(""));
    }

    private static String replace(String text, String blank, String value) {
        return value == null || value.isBlank() ? text : text.replace(blank, value);
    }

    private static String in(Map<?, ?> texts, String language) {
        return QbTexts.in(texts, language, "ja");
    }

    private SiteOwner() {}
}
