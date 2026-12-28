package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.help.QbHelp;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.QbRoles;
import com.jabiz.quizbuks.wallet.BankTopUps;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The first admin pages described for OneDesk (plan Q116, platform decision D85) work as a client reads them: the
 * description names the template a page lists, the detail a row opens and the processes a row offers; this test
 * does only what the description says, with column names compared without case as clients do.
 */
class ConsoleIT extends HelpItSupport {

    private static final ZoneId TOKYO = ZoneId.of("Asia/Tokyo");

    private static boolean bankSetUp;

    // ---- reading the description as a client --------------------------------------------------------------------

    private Map<String, Object> console(String token) {
        return client.get().uri("/api/meta/console").header(HttpHeaders.AUTHORIZATION, token)
            .header("Accept-Language", "zh").exchange().expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> pages(Map<String, Object> console) {
        return (List<Map<String, Object>>) console.get("pages");
    }

    private static Map<String, Object> page(Map<String, Object> console, String id) {
        return pages(console).stream().filter(page -> id.equals(page.get("id"))).findFirst()
            .orElseThrow(() -> new AssertionError("no page " + id));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> source(Map<String, Object> page, String tab) {
        if (tab == null) {
            return (Map<String, Object>) page.get("source");
        }
        return ((List<Map<String, Object>>) page.get("tabs")).stream().filter(t -> tab.equals(t.get("id")))
            .map(t -> (Map<String, Object>) t.get("source")).findFirst().orElseThrow();
    }

    /** The rows of a source, keys in lower case as the template API gives them. */
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> rows(String token, Map<String, Object> source, Map<String, Object> more) {
        Map<String, Object> params = new LinkedHashMap<>((Map<String, Object>) source.get("params"));
        params.putAll(more);
        return items((String) source.get("template"), token, Map.of("params", params, "limit", 100)).stream()
            .map(ConsoleIT::lower).toList();
    }

    private static Map<String, Object> lower(Map<String, Object> row) {
        Map<String, Object> lower = new LinkedHashMap<>();
        row.forEach((key, value) -> lower.put(key.toLowerCase(Locale.ROOT), value));
        return lower;
    }

    private static Object column(Map<String, Object> row, Object column) {
        return row.get(((String) column).toLowerCase(Locale.ROOT));
    }

    /** The actions the description offers on this row: their {@code when} holds for it. */
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> offered(List<Map<String, Object>> actions, Map<String, Object> row) {
        return actions.stream().filter(action -> {
            Map<String, Object> when = (Map<String, Object>) action.get("when");
            return when == null || ((List<Object>) when.get("values")).contains(String.valueOf(column(row,
                when.get("column"))));
        }).toList();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> actions(Map<String, Object> page, String kind) {
        return (List<Map<String, Object>>) page.get(kind);
    }

    private static Map<String, Object> action(List<Map<String, Object>> actions, String process) {
        return actions.stream().filter(action -> process.equals(action.get("process"))).findFirst()
            .orElseThrow(() -> new AssertionError("not offered: " + process));
    }

    /** The action's input: what it takes from the row, then what the user types. */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> input(Map<String, Object> action, Map<String, Object> row, Object... typed) {
        Map<String, Object> input = new LinkedHashMap<>();
        ((Map<String, Map<String, Object>>) action.get("inputs")).forEach((name, from) ->
            input.put(name, column(row, from.get("column"))));
        input.putAll(body(typed));
        return input;
    }

    /** The detail a row opens: its summary row, run with the page's key. */
    @SuppressWarnings("unchecked")
    private Map<String, Object> opened(String token, Map<String, Object> console, Map<String, Object> list,
        Map<String, Object> row) {
        Map<String, Object> opens = (Map<String, Object>) list.get("opens");
        Map<String, Object> detail = page(console, (String) opens.get("page"));
        Map<String, Object> summary = (Map<String, Object>) detail.get("summary");
        List<Map<String, Object>> rows = rows(token, summary, Map.of((String) detail.get("key"),
            column(row, opens.get("column"))));
        assertThat(rows).as("the summary of " + detail.get("id")).hasSize(1);
        return rows.getFirst();
    }

    // ---- the pages ---------------------------------------------------------------------------------------------

    private String topicAdmin() {
        return TestTokens.bearer(tokens, "console-topic-admin", QbPermissions.ADMIN_TOPIC_READ,
            QbPermissions.ADMIN_TOPIC_WRITE);
    }

    @Test
    void aTopicIsAddedStoppedAndOfferedAgainAsTheDescriptionSays() {
        String admin = topicAdmin();
        Map<String, Object> console = console(admin);
        Map<String, Object> topics = page(console, "qb.topics");
        assertThat(topics).containsEntry("label", "主题词").containsEntry("legacy", "/admin/qb/topics");
        String code = "q116-" + UUID.randomUUID().toString().substring(0, 8);
        Map<String, Object> add = action(actions(topics, "pageActions"), "QB_TOPIC_ADD");
        run((String) add.get("process"), admin, body("topicId", code, "nameZh", "测试", "nameJa", "テスト",
            "nameEn", "Test"));

        Map<String, Object> row = rows(admin, source(topics, null), Map.of()).stream()
            .filter(r -> code.equals(r.get("topicid"))).findFirst().orElseThrow();
        assertThat(row).containsEntry("state", "ACTIVE");
        List<Map<String, Object>> rowActions = actions(topics, "rowActions");
        assertThat(offered(rowActions, row)).extracting(a -> a.get("process"))
            .containsExactly("QB_TOPIC_RENAME", "QB_TOPIC_DEACTIVATE", "QB_TOPIC_MERGE");
        run("QB_TOPIC_DEACTIVATE", admin, input(action(rowActions, "QB_TOPIC_DEACTIVATE"), row));

        Map<String, Object> stopped = rows(admin, source(topics, null), Map.of()).stream()
            .filter(r -> code.equals(r.get("topicid"))).findFirst().orElseThrow();
        assertThat(stopped).containsEntry("state", "INACTIVE");
        assertThat(offered(rowActions, stopped)).extracting(a -> a.get("process"))
            .containsExactly("QB_TOPIC_RENAME", "QB_TOPIC_REACTIVATE", "QB_TOPIC_MERGE");
    }

    /** The receiving account and the limits (four eyes), once per class (as {@code BankTopUpIT}). */
    private void bankSetUp() {
        if (bankSetUp) {
            return;
        }
        bankSetUp = true;
        for (Map.Entry<String, String> param : Map.of(QbParams.BANK_RECEIVING_BANK, "Mizuho Bank (0001)",
            QbParams.BANK_RECEIVING_BRANCH, "Head office (100)", QbParams.BANK_RECEIVING_TYPE, "Ordinary",
            QbParams.BANK_RECEIVING_NUMBER, "1234567", QbParams.BANK_RECEIVING_HOLDER, "クイズブックス（カ",
            QbParams.TOPUP_BANK_MIN, "1000", QbParams.TOPUP_BANK_MAX, "1000000").entrySet()) {
            Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", proposer(), body("targetEntity", "SysParam",
                "values", Map.of("paramKey", param.getKey(), "value", param.getValue()), "reason", "Bank"));
            run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", change.get("changeId")));
        }
    }

    @Test
    void aBankTopUpIsRecordedFromItsRowAndApprovedOnItsDetail() {
        bankSetUp();
        String sponsor = newSponsor("s-console-bank");
        String topUpId = (String) run(BankTopUps.START, sponsorToken(sponsor), body("amount", 30_000)).get("topUpId");
        String finance = tokenOf(user("console-finance"), QbRoles.ADMIN_FINANCE);

        Map<String, Object> console = console(finance);
        Map<String, Object> list = page(console, "qb.bank-topups");
        Map<String, Object> row = rows(finance, source(list, null), Map.of()).stream()
            .filter(r -> topUpId.equals(r.get("topupid"))).findFirst().orElseThrow();
        Map<String, Object> record = action(offered(actions(list, "rowActions"), row), "QB_TOPUP_BANK_RECORD");
        // The amount starts as what the sponsor asked for; the rest the user types.
        Map<String, Object> input = input(record, row, "receivedOn",
            LocalDate.ofInstant(clock.instant(), TOKYO).toString(), "bankReference", "ST-Q116");
        assertThat(String.valueOf(input.get("amount"))).isEqualTo(String.valueOf(row.get("requestedamount")));
        assertThat(run("QB_TOPUP_BANK_RECORD", finance, input)).containsEntry("status", "REVIEW");

        Map<String, Object> summary = opened(finance, console, list, row);
        Object pending = summary.get("pendingapprovalid");
        assertThat(pending).isNotNull();
        assertThat(page(console, "qb.bank-topup")).containsEntry("approval", Map.of("column", "pendingApprovalId"));
        // Another administrator decides it, with the platform's approval (the one who recorded it may not).
        run("APPROVAL_DECIDE", tokenOf(user("console-content"), QbRoles.ADMIN_CONTENT),
            body("requestId", pending, "decision", "APPROVE"));
        deliverEvents();
        Map<String, Object> decided = opened(finance, console, list, row);
        assertThat(decided).containsEntry("status", "PAID").containsEntry("pendingapprovalid", null);
    }

    @Test
    @SuppressWarnings("unchecked")
    void aHelpConversationWaitingForUsIsAnsweredOnItsDetail() {
        String taker = newTaker("t-console-help-" + UUID.randomUUID(), "JP");
        String threadId = (String) escalate(taker(taker), null, QbHelp.APP, "Where is my prize?").get("threadId");
        String staff = hqHelp();

        Map<String, Object> console = console(staff);
        Map<String, Object> list = page(console, "qb.help");
        Map<String, Object> row = rows(staff, source(list, "waiting"), Map.of()).stream()
            .filter(r -> threadId.equals(r.get("threadid"))).findFirst().orElseThrow();
        Map<String, Object> summary = opened(staff, console, list, row);
        Map<String, Object> detail = page(console, "qb.help-thread");
        Map<String, Object> messages = ((List<Map<String, Object>>) detail.get("sections")).getFirst();
        assertThat(rows(staff, Map.of("template", messages.get("template"), "params", Map.of()),
            Map.of((String) detail.get("key"), threadId))).extracting(m -> m.get("body"))
            .contains("Where is my prize?");

        Map<String, Object> reply = action(offered(actions(detail, "actions"), summary), "QB_HELP_REPLY");
        run("QB_HELP_REPLY", staff, input(reply, summary, "text", "It is on its way.", "close", false));
        assertThat(rows(staff, source(list, "waiting"), Map.of())).noneMatch(r -> threadId.equals(r.get("threadid")));
    }

    @Test
    void eachAdministratorSeesTheirOwnPages() {
        assertThat(pages(console(topicAdmin()))).extracting(p -> p.get("id")).containsExactly("qb.topics");
        assertThat(pages(console(hqHelp()))).extracting(p -> p.get("id")).containsExactly("qb.help", "qb.help-thread");
        Map<String, Object> finance = console(tokenOf(user("console-finance-pages"), QbRoles.ADMIN_FINANCE));
        assertThat(pages(finance)).extracting(p -> p.get("id")).contains("qb.bank-topups", "qb.bank-topup",
            "qb.manual-credits", "qb.manual-credit", "qb.bank-withdrawals").doesNotContain("qb.topics", "qb.help");
    }

    // ---- users and reviews (Q116c) ----------------------------------------------------------------------------

    /**
     * Every template of every page each headquarters role sees runs as described: sources with their parameters,
     * details with their key. (An operator's pages need an operator's session, which these are not.)
     */
    @Test
    void everyDescribedTemplateRunsAsDescribed() {
        java.util.Set<Object> seen = new java.util.HashSet<>();
        for (String token : List.of(tokenOf(user("console-all-super"), QbRoles.ADMIN_SUPER),
            tokenOf(user("console-all-finance"), QbRoles.ADMIN_FINANCE),
            tokenOf(user("console-all-content"), QbRoles.ADMIN_CONTENT), sponsorReviewer(), hqHelp())) {
            seen.addAll(runEveryPage(token));
        }
        assertThat(seen).contains("qb.topics", "qb.bank-topups", "qb.help", "qb.users", "qb.user",
            "qb.publication-reviews", "qb.publication-review", "qb.sponsor-reviews", "qb.sponsor-review",
            "qb.sponsor-page-reviews", "qb.sponsor-page-review",
            // Q117a
            "qb.quizzes", "qb.publications", "qb.sponsor-pages", "qb.sponsor-products", "qb.shared-videos",
            "qb.shared-video", "qb.sponsor-verifications", "qb.sponsor-verification", "qb.blocks", "qb.exposure", "qb.video-views",
            "qb.cash-rewards", "qb.redemptions", "qb.digital-prizes", "qb.referrals", "qb.operators",
            "qb.operator-reviews", "qb.distribution-prices", "qb.exposure-prices",
            // Q117b
            "qb.topups", "qb.operator-withdrawals", "qb.distribution-settlements", "qb.exposure-settlements",
            "qb.fee-request", "qb.journal-mapping", "qb.journal-accounts");
    }

    @SuppressWarnings("unchecked")
    private List<Object> runEveryPage(String all) {
        Map<String, Object> console = console(all);
        for (Map<String, Object> page : pages(console)) {
            if ("list".equals(page.get("kind"))) {
                List<Map<String, Object>> sources = page.get("source") != null
                    ? List.of((Map<String, Object>) page.get("source"))
                    : ((List<Map<String, Object>>) page.get("tabs")).stream()
                        .map(tab -> (Map<String, Object>) tab.get("source")).toList();
                sources.forEach(source -> rows(all, source, Map.of()));
            } else if ("detail".equals(page.get("kind"))) {
                // No such object: every template answers, with no row.
                Map<String, Object> key = Map.of((String) page.get("key"), UUID.randomUUID().toString());
                assertThat(rows(all, (Map<String, Object>) page.get("summary"), key)).as(page.get("id") + "").isEmpty();
                for (Map<String, Object> section : (List<Map<String, Object>>) page.get("sections")) {
                    if (section.get("template") != null) {
                        rows(all, Map.of("template", section.get("template"), "params", Map.of()), key);
                    }
                }
            }
        }
        return pages(console).stream().map(page -> page.get("id")).toList();
    }

    @Test
    @SuppressWarnings("unchecked")
    void aUserIsOpenedFromTheListWithEverySection() {
        String name = "t-console-user-" + UUID.randomUUID();
        String taker = newTaker(name, "JP");
        String admin = tokenOf(user("console-super"), QbRoles.ADMIN_SUPER);
        Map<String, Object> console = console(admin);
        Map<String, Object> list = page(console, "qb.users");
        Map<String, Object> row = rows(admin, source(list, null), Map.of("q", name)).stream()
            .filter(r -> taker.equals(String.valueOf(r.get("userid")))).findFirst().orElseThrow();
        assertThat(opened(admin, console, list, row)).containsEntry("countrycode", "JP");
        Map<String, Object> detail = page(console, "qb.user");
        List<Map<String, Object>> sections = (List<Map<String, Object>>) detail.get("sections");
        assertThat(sections).extracting(section -> section.get("id")).containsExactly("attempts", "consents",
            "certificates", "rewards", "transfers", "payout-accounts", "topups", "payouts");
        assertThat(sections.getLast()).containsEntry("legacy", "/admin/qb/users/{userId}");
    }

    @Test
    void aSponsorApplicationIsReviewedFromTheQueueAndApprovedOnItsDetail() {
        String applicant = userWithRole(unique("console-applicant"), QbRoles.SPONSOR);
        run("QB_SPONSOR_APPLY", tokenOf(applicant, QbRoles.SPONSOR), body("displayName", "Q116",
            "company", "Q116 Co " + applicant, "acceptTerms", true));
        // Who reviews sponsors (qb.review.sponsor) sees the approval and decides it.
        String admin = sponsorReviewer();

        Map<String, Object> console = console(admin);
        Map<String, Object> queue = page(console, "qb.sponsor-reviews");
        Map<String, Object> row = rows(admin, source(queue, null), Map.of()).stream()
            .filter(r -> applicant.equals(r.get("userid"))).findFirst().orElseThrow();
        Map<String, Object> summary = opened(admin, console, queue, row);
        Object pending = summary.get("pendingapprovalid");
        assertThat(pending).isNotNull();
        run("APPROVAL_DECIDE", admin, body("requestId", pending, "decision", "APPROVE"));
        deliverEvents();
        assertThat(opened(admin, console, queue, row)).containsEntry("reviewstatus", "APPROVED")
            .containsEntry("pendingapprovalid", null);
        // Out of the queue once decided.
        assertThat(rows(admin, source(queue, null), Map.of())).noneMatch(r -> applicant.equals(r.get("userid")));
    }

    @Test
    void thePublicationReviewNamesTheOldPageAndOffersNoApproval() {
        Map<String, Object> review = page(console(tokenOf(user("console-publications"), QbRoles.ADMIN_CONTENT)),
            "qb.publication-review");
        assertThat(review).containsEntry("approval", null)
            .containsEntry("legacy", "/admin/qb/reviews/publications/{publicationId}");
    }

    // ---- content, rewards and the operators (Q117a) -------------------------------------------------------------

    private Map<String, Object> rowOf(String token, Map<String, Object> source, String column, Object value) {
        return rows(token, source, Map.of()).stream().filter(r -> value.equals(column(r, column))).findFirst()
            .orElseThrow(() -> new AssertionError("no row with " + column + " " + value));
    }

    private static List<Object> processes(List<Map<String, Object>> actions) {
        return actions.stream().map(action -> action.get("process")).toList();
    }

    @Test
    void aSponsorProductIsTakenDownAndPutBackFromItsRow() {
        String sponsor = newSponsor(unique("s-console-product"));
        String productId = (String) run(com.jabiz.quizbuks.page.SponsorProductProcesses.SAVE, sponsorToken(sponsor),
            body("name", "Q117 tea", "description", "Good tea", "price", "100", "currency", "JPY",
                "shopUrl", "https://shop.example/q117-tea", "listed", true)).get("productId");
        String admin = TestTokens.bearer(tokens, "console-products", QbPermissions.ADMIN_PUBLICATION_READ,
            QbPermissions.ADMIN_CONTENT_WRITE);

        Map<String, Object> list = page(console(admin), "qb.sponsor-products");
        List<Map<String, Object>> rowActions = actions(list, "rowActions");
        // Headquarters is offered its own takedown, not an operator's.
        assertThat(processes(rowActions)).containsExactly("QB_PRODUCT_TAKEDOWN", "QB_PRODUCT_RESTORE");
        Map<String, Object> row = rowOf(admin, source(list, null), "productId", productId);
        assertThat(processes(offered(rowActions, row))).containsExactly("QB_PRODUCT_TAKEDOWN");
        run("QB_PRODUCT_TAKEDOWN", admin, input(action(rowActions, "QB_PRODUCT_TAKEDOWN"), row, "reason", "Fake"));

        Map<String, Object> down = rowOf(admin, source(list, null), "productId", productId);
        assertThat(down).containsEntry("status", "TAKEN_DOWN");
        assertThat(processes(offered(rowActions, down))).containsExactly("QB_PRODUCT_RESTORE");
        run("QB_PRODUCT_RESTORE", admin, input(action(rowActions, "QB_PRODUCT_RESTORE"), down));
        assertThat(rowOf(admin, source(list, null), "productId", productId)).containsEntry("status", "UNLISTED");
    }

    /** Gives the user a verified address (a new version of the platform's user, as {@code SponsorVerificationIT}). */
    private void verifiedAddress(String userId, String address) {
        List<String> columns = query("SELECT column_name FROM information_schema.columns WHERE table_schema = "
            + "current_schema() AND table_name = 'sec_user_version' AND column_name NOT IN ('row_id', 'version_no', "
            + "'verified_email', 'email') ORDER BY ordinal_position").stream().map(r -> (String) r.get("column_name"))
            .toList();
        String list = String.join(", ", columns);
        execute("INSERT INTO sec_user_version (" + list + ", version_no, email, verified_email) SELECT " + list
            + ", version_no + 1, ?, ? FROM sec_user_version WHERE user_id = ?::uuid ORDER BY version_no DESC LIMIT 1",
            address, address, userId);
    }

    @Test
    void aCompanyVerificationIsOpenedFromTheListApprovedAndWithdrawnOnItsDetail() {
        NewOperator operator = newOperatorWithLead(operatorsAdmin(), unique("Q117 Verify"), null);
        String member = verifiedUser(unique("console-verify-member"));
        run(com.jabiz.quizbuks.operator.OperatorProcesses.MEMBER_ADD, operatorsAdmin(), body("operatorId",
            operator.operatorId(), "userId", member, "lead", false));
        String sponsor = newSponsor(unique("s-console-verify"));
        run(com.jabiz.quizbuks.operator.OperatorProcesses.ASSIGN, operatorsAdmin(), body("userId", sponsor,
            "operatorId", operator.operatorId(), "reason", "Q117"));
        String domain = "q117-" + UUID.randomUUID().toString().substring(0, 8) + ".example";
        verifiedAddress(sponsor, "owner@" + domain);
        Map<String, Object> submit = new LinkedHashMap<>();
        submit.put("companyName", "Q117 K.K.");
        submit.put("domain", domain);
        submit.put("confirmAddress", null);
        String verificationId = (String) run(com.jabiz.quizbuks.verification.VerificationProcesses.SUBMIT,
            sponsorToken(sponsor), submit).get("verificationId");
        String hq = TestTokens.bearer(tokens, "console-verifications", QbPermissions.ADMIN_VERIFICATION_READ,
            QbPermissions.VERIFICATION_REVOKE);

        Map<String, Object> console = console(hq);
        Map<String, Object> list = page(console, "qb.sponsor-verifications");
        Map<String, Object> row = rowOf(hq, source(list, null), "verificationId", verificationId);
        Map<String, Object> detail = page(console, "qb.sponsor-verification");
        assertThat(detail).containsEntry("approval", Map.of("column", "approvalRequestId"))
            .containsEntry("legacy", "/admin/qb/sponsor-verifications/{verificationId}");
        Map<String, Object> summary = opened(hq, console, list, row);
        assertThat(summary).containsEntry("status", "REVIEW");
        assertThat(offered(actions(detail, "actions"), summary)).isEmpty();
        // The sponsor's operator decides it.
        run("APPROVAL_DECIDE", memberSession(member, operator.operatorId()), body("requestId",
            summary.get("approvalrequestid"), "decision", "APPROVE"));
        deliverEvents();

        Map<String, Object> approved = opened(hq, console, list, row);
        assertThat(approved).containsEntry("status", "APPROVED");
        Map<String, Object> revoke = action(offered(actions(detail, "actions"), approved),
            "QB_SPONSOR_VERIFICATION_REVOKE");
        run("QB_SPONSOR_VERIFICATION_REVOKE", hq, input(revoke, approved, "reason", "Checked again"));
        assertThat(opened(hq, console, list, row)).containsEntry("status", "REVOKED");
    }

    @Test
    void anOperatorsDistributionPriceIsChangedFromItsRowStartingFromThePriceInForce() {
        String operatorId = newOperator(operatorsAdmin(), unique("Q117 Price"));
        String fees = TestTokens.bearer(tokens, "console-prices", QbPermissions.FEE_MANAGE);
        run("QB_DISTRIBUTION_PRICE_SET", fees, body("operatorId", operatorId, "rate", "0.05", "unitFloor", "1",
            "unitCeiling", "20", "minimumDeposit", 500, "reason", "Q117"));

        Map<String, Object> list = page(console(fees), "qb.distribution-prices");
        Map<String, Object> row = rowOf(fees, source(list, null), "operatorId", operatorId);
        Map<String, Object> set = action(actions(list, "rowActions"), "QB_DISTRIBUTION_PRICE_SET");
        // The form starts from the price in force; the user changes the ceiling and gives a reason.
        Map<String, Object> input = input(set, row, "unitCeiling", "30", "reason", "Higher ceiling");
        assertThat(new java.math.BigDecimal(String.valueOf(input.get("rate")))).isEqualByComparingTo("0.05");
        assertThat(new java.math.BigDecimal(String.valueOf(input.get("minimumDeposit")))).isEqualByComparingTo("500");
        run("QB_DISTRIBUTION_PRICE_SET", fees, input);
        assertThat(new java.math.BigDecimal(String.valueOf(rowOf(fees, source(list, null), "operatorId", operatorId)
            .get("unitceiling")))).isEqualByComparingTo("30");
    }

    // ---- finance (Q117b) ---------------------------------------------------------------------------------------

    @Test
    @SuppressWarnings("unchecked")
    void aFeeRequestIsOpenedByItsKeyAndApprovedOnItsDetail() {
        String sponsor = newSponsor(unique("s-console-fee"));
        String finance = tokenOf(user("console-fee-finance"), QbRoles.ADMIN_FINANCE);
        String requestId = (String) run(com.jabiz.quizbuks.fee.FeeRequests.RECORD, finance, body("kind", "MANUAL",
            "sponsorId", sponsor, "amount", 1_000, "reason", "Q117 by hand")).get("requestId");

        Map<String, Object> console = console(finance);
        Map<String, Object> detail = page(console, "qb.fee-request");
        assertThat(detail).containsEntry("approval", Map.of("column", "approvalRequestId"))
            .containsEntry("legacy", "/admin/qb/finance/fees/requests/{requestId}");
        Map<String, Object> key = Map.of((String) detail.get("key"), requestId);
        List<Map<String, Object>> summary = rows(finance, (Map<String, Object>) detail.get("summary"), key);
        assertThat(summary).singleElement().satisfies(r -> assertThat(r).containsEntry("kind", "MANUAL")
            .containsEntry("sponsorid", sponsor));
        // A fee by hand is about no invoice: the section is empty.
        Map<String, Object> invoice = ((List<Map<String, Object>>) detail.get("sections")).getFirst();
        assertThat(rows(finance, Map.of("template", invoice.get("template"), "params", Map.of()), key)).isEmpty();

        run("APPROVAL_DECIDE", tokenOf(user("console-fee-content"), QbRoles.ADMIN_CONTENT), body("requestId",
            summary.getFirst().get("approvalrequestid"), "decision", "APPROVE"));
        deliverEvents();
        assertThat(rows(finance, (Map<String, Object>) detail.get("summary"), key)).singleElement()
            .satisfies(r -> assertThat(r.get("status")).isNotEqualTo(summary.getFirst().get("status")));
    }

    @Test
    void financeSeesTheWithdrawalsActionsAndTheAccountCodesAsControlledSettings() {
        Map<String, Object> console = console(tokenOf(user("console-finance-q117b"), QbRoles.ADMIN_FINANCE));
        Map<String, Object> withdrawals = page(console, "qb.operator-withdrawals");
        assertThat(processes(actions(withdrawals, "rowActions"))).containsExactly("QB_OPERATOR_WITHDRAWAL_PAY",
            "QB_OPERATOR_WITHDRAWAL_REJECT");
        assertThat(actions(withdrawals, "rowActions")).allSatisfy(action -> assertThat(action)
            .containsEntry("when", Map.of("column", "status", "values", List.of("REQUESTED"))));
        Map<String, Object> accounts = page(console, "qb.journal-accounts");
        assertThat(accounts).containsEntry("kind", "controlled")
            .containsEntry("params", QbParams.JOURNAL_ACCOUNTS)
            .containsEntry("legacy", "/admin/qb/finance/journal/mapping");
    }
}
