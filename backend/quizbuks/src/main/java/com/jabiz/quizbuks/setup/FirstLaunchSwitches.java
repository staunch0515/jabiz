package com.jabiz.quizbuks.setup;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * The one list of the money switches and the values they have at the first launch (F-F10, docs/quizbuks/plans/impl/
 * F-F10.md): each row is a parameter, the value it takes when the first launch's state is proposed, and who provides it.
 * Pure data, read by {@code QB_SETUP} ({@link #valueFor}), by the startup check ({@link FirstLaunchSwitchesCheck}) and
 * by the finance page's card (F-F10b). The declared values in {@link QbParams} stay what they were (today's behaviour,
 * which the tests rely on); a system whose {@code jabiz.web.environment} is {@link #appliesTo production or staging}
 * proposes these values instead. The first launch's value of a parameter is written here and nowhere else.
 *
 * <p>Rows of a charge group that does not exist yet are {@link Status#WAITING}: not proposed and not shown as "due",
 * only listed as waiting for their feature. Whoever adds the key to {@link QbParams#ALL} must turn the row
 * {@link Status#ACTIVE} in the same change: {@code FirstLaunchSwitchesTest} fails otherwise. No amount is written here:
 * a row of an amount has no value ({@code null}) and the declared one stands.
 */
public final class FirstLaunchSwitches {

    /** The environments whose {@code QB_SETUP} proposes the first launch's values: the real system and the staging one. */
    public static final Set<String> ENVIRONMENTS = Set.of("production", "staging");

    /**
     * How a row stands.
     * {@link #ACTIVE}: the key exists and {@code value} (if any) is what the first launch proposes.
     * {@link #WAITING}: the key does not exist yet, or does not do what the row means yet; {@code waitingFor} names the
     * feature. Not proposed.
     * {@link #MANUAL}: the parameter is deliberately not set up (not set means off or unlimited): at the first launch
     * an operator proposes a value through a controlled change when one is wanted; {@code QB_SETUP} proposes nothing.
     */
    public enum Status { ACTIVE, WAITING, MANUAL }

    /**
     * @param key        the parameter
     * @param group      the switch's group, the row of the first launch's table ({@code fundSwitch.group.<group>})
     * @param status     how the row stands
     * @param value      the first launch's value, typed as {@link QbParams.Param#value()} (Boolean or text); null for
     *                   "the declared value stands" (amounts), and for the intent of nothing
     * @param waitingFor the feature a {@link Status#WAITING} row waits for (F-M8)
     * @param why        why the value differs from the declared one; required then
     * @param prerequisite what has to be decided outside the system before the value may take effect (F-LAUNCH, plan
     *                     section 7.2): the first launch's configuration only proposes such a row, as a controlled
     *                     change another administrator publishes once it is decided; null for a row whose value takes
     *                     effect at the first launch
     */
    public record Row(String key, String group, Status status, Object value, String waitingFor, String why,
        String prerequisite) {

        /** Whether the first launch's configuration puts the value into effect, not only proposes it. */
        public boolean takesEffectAtLaunch() {
            return status == Status.ACTIVE && value != null && prerequisite == null;
        }

        /**
         * The value the first launch's configuration puts into effect, or null for none: the row's value when it
         * {@link #takesEffectAtLaunch takes effect}, and off ({@code false}) for a switch that waits for its
         * prerequisite. The requester, 2026-12-15: a reset publishes everything itself, nothing is left a proposal for
         * people; a switch whose decision is still to come is in effect as off, and turning it on later is that
         * decision's controlled change ({@code QB_SETUP} proposes {@code true} for these on staging and production, so
         * publishing the proposal would turn the AI help on before it is decided).
         */
        public Object valueAtLaunch() {
            if (takesEffectAtLaunch()) {
                return value;
            }
            return status == Status.ACTIVE && prerequisite != null && value instanceof Boolean ? Boolean.FALSE : null;
        }
    }

    /** The group of each row, in the order the card shows them. */
    public static final List<Row> ALL = List.of(
        active(QbParams.FEE_CREDIT_GRANT_ENABLED, "grant", true,
            "the sponsors' onboarding platform fee Kudos is given and used first (declared off until the prices are set)"),
        keep(QbParams.FEE_CREDIT_GRANT_BASIC, "grant"),
        keep(QbParams.FEE_CREDIT_GRANT_CERTIFIED, "grant"),
        keep(QbParams.FEE_CREDIT_VALID_DAYS, "grant"),
        awaiting(active(QbParams.HELP_ENABLED, "help", true,
            "the AI help is open to Learners and Sponsors at the launch (declared off until the AI notice is published)"),
            // 2026-12-16: the first launch publishes the AI notice; what is left are the user guides the help answers
            // from (operations.md section 4).
            "the two AI user guides (manual-sponsor, manual-app) are updated for the launch and published"),
        keep(QbParams.HELP_USER_DAILY, "help"),
        keep(QbParams.HELP_GLOBAL_MONTHLY_TOKENS, "help"),
        // The requester, 2026-12-16 ("AI 为什么不能用？…包括重置时也要打开"): on at the launch, its notice
        // (AI_NOTICE) published by the same run (QbFirstLaunch.aiNoticeSteps). Each Sponsor still applies for the AI
        // and an operator approves (QbSponsorFeatures.AI, Q125).
        active(QbParams.AI_ENABLED, "ai", true,
            "AI quiz generation and translation are open at the launch, the AI notice published by the same run "
                + "(the requester, 2026-12-16)"),
        // The AI consultation (the requester, 2026-12-18): on at the launch with the AI itself; each answer is charged
        // to the Sponsor's AI credit and needs the AI granted (Q125), so it moves no money the AI fee does not.
        active(QbParams.AI_CONSULT_ENABLED, "ai", true,
            "the AI consultation is open at the launch with AI quiz generation (the requester, 2026-12-18)"),
        active(QbParams.FEE_MONTHLY, "fees", "0", null),
        active(QbParams.CREATOR_FEE_RATE, "fees", "0", null),
        active(QbParams.TRANSFER_FEE_RATE, "fees", "0", null),
        active(QbParams.TOPUP_TARGETS, "topup", "CASH",
            "a top-up goes into the cash account only: Kudos are not for use at the launch"),
        active(QbParams.TOPUP_DEFAULT_TARGET, "topup", "CASH",
            "the default must be among the targets offered, or a top-up that names none has nowhere to go"),
        active(QbParams.KUDOS_BUY_ENABLED, "kudos", false,
            "no cash into Kudos at the launch (declared on: it is what the tests rely on)"),
        active(QbParams.KUDOS_SELL_ENABLED, "kudos", false, null),
        active(QbParams.TRANSFER_ENABLED, "kudos", false, null),
        active(QbParams.WITHDRAWAL_BANK_ENABLED, "kudos", false, null),
        active(QbParams.REWARD_KUDOS_ENABLED, "kudos", false,
            "no publication offers a Kudos reward at the launch (declared on: today's behaviour)"),
        // The requester, 2026-12-13 (audit A-03): a new Sponsor offers a digital prize or an offline redemption from the
        // start, without lighting a node; neither moves money.
        active(QbParams.REWARD_DEFAULT_METHODS, "kudos", RewardDefaults.AT_LAUNCH,
            "a new Sponsor may publish with a digital prize or an offline redemption from the start (the requester, "
                + "2026-12-13); declared empty: the tests rely on it"),
        // Kudos are only shown at the launch, not used: an entry fee is paid in Kudos, so a sponsor may not set one.
        active(QbParams.ENTRY_FEE_ENABLED, "kudos", false, null),
        // The charge groups of F-M: their rows turn ACTIVE in the pull request that adds the key (F-F10 plan, 2).
        // F-M6: on from the first launch (2026-12-13: the floor of the price per start, qb.distribution.unit-floor.min
        // = 1 yen, is the launch value); the operators' prices are their own (no row).
        active(QbParams.DISTRIBUTION_BILLING_ENABLED, "distribution", true,
            "publications pay the distribution fee from the first launch (declared off: the tests rely on it)"),
        keep(QbParams.DISTRIBUTION_UNIT_FLOOR_MIN, "distribution"),
        // F-M7 (§10.3-13): on at the launch, then whether an early end gives back the unused days, which the requester
        // decides apart (off: no refund is promised, the wizard says so).
        active(QbParams.AUDIENCE_BILLING_ENABLED, "audience", true,
            "publications pay for the audience rules they use at the launch (declared off: the tests rely on it)"),
        keep(QbParams.AUDIENCE_REFUND_UNUSED_DAYS, "audience"),
        // F-M8: on from the first launch (2026-12-13: the range of the operators' prices qb.exposure.unit.min / .max
        // = 1 / 100 yen, the fewest exposures bought qb.exposure.min-purchase = 100 and the most a top-up buys
        // qb.exposure.top-up.max = 1,000,000 are the launch values). An operator without a price charges nothing, so
        // each operator sets its own price before the first publication that uses another's video (launch checklist).
        active(QbParams.EXPOSURE_BILLING_ENABLED, "exposure", true,
            "publications that use another's video pay for their exposures from the first launch (declared off: the "
                + "tests rely on it)"),
        keep(QbParams.EXPOSURE_UNIT_MIN, "exposure"),
        keep(QbParams.EXPOSURE_UNIT_MAX, "exposure"),
        keep(QbParams.EXPOSURE_MIN_PURCHASE, "exposure"),
        keep(QbParams.EXPOSURE_TOP_UP_MAX, "exposure"),
        // F-M9a-2b: the AI credit is bought, charged by the month, given back and voided by expiry, and checked daily,
        // but the AI fee is off at the launch (#702 review M1): it is turned on after a staging run and once the markup
        // and the rate are confirmed (launch checklist 3.8). It no longer waits for the website draft (2026-12-13).
        active(QbParams.AI_FEE_ENABLED, "aifee", false,
            "off at the launch; turned on after a staging run, once the markup and the rate are confirmed"),
        // F-C7a: drafting from a website is an offline service, not offered in the system (2026-12-13): it stays off.
        active(QbParams.SITE_PROFILE_ENABLED, "aifee", false,
            "drafting from a website is an offline service and not offered in the system: it stays off"),
        // F-M13: the automatic payment is off at the launch and turned on by hand: the parameter is read at each run and
        // is on only once it is published as true, so publishing IS turning it on (the sponsors with unpaid invoices and
        // money are paid that night: tell them first, launch-checklist).
        active(QbParams.FEE_AUTO_PAY_ENABLED, "autopay", false, null),
        keep(QbParams.FEE_AUTO_PAY_MAX_INVOICES, "autopay"),
        // F-M15 b: an erased sponsor's platform fee account is wound up at the launch (declared off: the tests rely on
        // it); published after the automatic payment's switch (launch checklist).
        active(QbParams.ERASURE_CLOSE_ENABLED, "erasure", true,
            "an erased sponsor's platform fee account is invoiced, paid as far as it goes and its granted credit voided "
                + "at the launch (declared off: the tests rely on it)"),
        manual(QbParams.FEE_CREDIT_MANUAL_MAX, "grant"),
        manual(QbParams.TREE_GRANT_MAX_PER_NODE, "grant"));

    /**
     * What each switch the first launch turns on needs in effect besides itself: the parameters its feature reads
     * (staging reset, 2026-12-14: the onboarding grant was on while its amounts were still {@code QB_SETUP}'s proposals,
     * so nobody was granted anything). The first launch publishes them as {@code QB_SETUP} proposed them, since the
     * proposed range values are the launch values (the requester, 2026-12-13); its checks refuse a switch on at the
     * launch that is not listed here, and a listed parameter the run would leave without a value
     * ({@code QbFirstLaunchChecks.switchParams}).
     */
    public static final Map<String, List<String>> REQUIRES = Map.of(
        QbParams.FEE_CREDIT_GRANT_ENABLED, List.of(QbParams.FEE_CREDIT_GRANT_BASIC,
            QbParams.FEE_CREDIT_GRANT_CERTIFIED, QbParams.FEE_CREDIT_VALID_DAYS),
        QbParams.DISTRIBUTION_BILLING_ENABLED, without(QbParams.DISTRIBUTION_CONTROLLED,
            QbParams.DISTRIBUTION_BILLING_ENABLED),
        QbParams.AUDIENCE_BILLING_ENABLED, without(QbParams.AUDIENCE_BILLING_PARAMS,
            QbParams.AUDIENCE_BILLING_ENABLED),
        QbParams.EXPOSURE_BILLING_ENABLED, without(QbParams.EXPOSURE_CONTROLLED, QbParams.EXPOSURE_BILLING_ENABLED),
        // The AI reads its model, effort and limits (AiSettings.problems), and the prices of its usage.
        QbParams.AI_ENABLED, List.of(QbParams.AI_MODEL, QbParams.AI_EFFORT, QbParams.AI_SPONSOR_DAILY_JOBS,
            QbParams.AI_SPONSOR_MONTHLY_TOKENS, QbParams.AI_GLOBAL_MONTHLY_TOKENS, QbParams.AI_EXPIRE_DAYS,
            QbParams.AI_PRICE_INPUT, QbParams.AI_PRICE_OUTPUT),
        // The consultation reads the AI's own settings (listed under the AI's switch) and its ordinary answer count.
        QbParams.AI_CONSULT_ENABLED, List.of(),
        // Winding up an erased sponsor's account reads nothing more of its own.
        QbParams.ERASURE_CLOSE_ENABLED, List.of());

    private static List<String> without(List<String> keys, String key) {
        return keys.stream().filter(k -> !k.equals(key)).toList();
    }

    /**
     * The keys that are already in {@link QbParams#ALL} while their row still {@link Status#WAITING}: the key exists,
     * what it means does not do yet. Any other waiting key found in {@code ALL} is a feature that forgot its row.
     */
    public static final Set<String> KEY_BEFORE_MEANING = Set.of();

    /** Whether a system of this {@code jabiz.web.environment} proposes the first launch's values. */
    public static boolean appliesTo(String environment) {
        return environment != null && ENVIRONMENTS.contains(environment.trim().toLowerCase(java.util.Locale.ROOT));
    }

    /**
     * The value {@code QB_SETUP} proposes for the parameter: the first launch's when {@code firstLaunch} and the row is
     * {@link Status#ACTIVE} with a value, else the declared one.
     */
    public static Object valueFor(QbParams.Param param, boolean firstLaunch) {
        if (!firstLaunch) {
            return param.value();
        }
        return row(param.key()).filter(row -> row.status() == Status.ACTIVE && row.value() != null)
            .map(Row::value).orElse(param.value());
    }

    public static Optional<Row> row(String key) {
        return ALL.stream().filter(row -> row.key().equals(key)).findFirst();
    }

    private static Row active(String key, String group, Object value, String why) {
        return new Row(key, group, Status.ACTIVE, value, null, why, null);
    }

    private static Row awaiting(Row row, String prerequisite) {
        return new Row(row.key(), row.group(), row.status(), row.value(), row.waitingFor(), row.why(), prerequisite);
    }

    private static Row keep(String key, String group) {
        return new Row(key, group, Status.ACTIVE, null, null, null, null);
    }

    private static Row waiting(String key, String group, Object intent, String feature) {
        return new Row(key, group, Status.WAITING, intent, feature, null, null);
    }

    private static Row manual(String key, String group) {
        return new Row(key, group, Status.MANUAL, null, null, null, null);
    }

    private FirstLaunchSwitches() {}
}
