package com.jabiz.quizbuks.audience;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * What a publication's audience rules cost (Q47c, D-Q47c-2 / D-Q47c-3), pure Java: the price list that applies (the
 * sponsor's operator's; none: free, F-M5 — the requester removed headquarters' {@code direct} list and its fallback
 * on 2026-11-09), the days of the publication's run rounded up, and the fee
 * = max(least fee, Σ the daily prices of the charged criteria it uses × days). A criterion counts once however many
 * of its options are chosen; each of a Sponsor's custom items is a criterion of its own (Q119d §9: one line each),
 * managed and priced as the rule {@code custom}, the price list's daily price of one custom item. The regions are free;
 * a publication using no charged criterion pays nothing (not even the least fee).
 * The quote the wizard shows and the charge on submit (Q47c-2) both come from here.
 */
public final class AudienceBilling {

    private static final Duration DAY = Duration.ofDays(1);

    private AudienceBilling() {}

    /** A rule as managed (a kind without a record: open and charged for). */
    public record Rule(boolean enabled, boolean billable) {
        public static final Rule DEFAULT = new Rule(true, true);
    }

    /** An owner's price list: the least fee, and the daily price of each rule (a rule without one costs 0). */
    public record PriceList(String owner, BigDecimal minimumFee, Map<String, BigDecimal> dailyPrices) {
        public PriceList {
            dailyPrices = Map.copyOf(dailyPrices);
        }

        public BigDecimal priceOf(String ruleKey) {
            BigDecimal price = dailyPrices.get(ruleKey);
            return price == null ? BigDecimal.ZERO : price;
        }
    }

    /**
     * @param ruleKey      the rule the criterion is managed and priced as ({@link AudienceCriteria#ruleOf})
     * @param criterionKey a charged criterion the publication uses (a custom item's own key; the rule's for the others)
     * @param dailyPrice   the rule's daily price
     */
    public record Item(String ruleKey, String criterionKey, BigDecimal dailyPrice) {}

    /**
     * @param enabled   whether rules are charged for at all (`qb.audience.billing.enabled`)
     * @param owner     whose price list applies; null when none does (free)
     * @param days      the days of the run, rounded up, at least 1
     * @param items     the charged rules used, with their daily prices
     * @param subtotal  Σ daily prices × days
     * @param minimumFee the least fee of the list (0 without a list)
     * @param fee       what the publication pays: 0 when not enabled or no charged rule is used
     */
    public record Quote(boolean enabled, String owner, int days, List<Item> items, BigDecimal subtotal,
        BigDecimal minimumFee, BigDecimal fee) {
        public Quote {
            items = List.copyOf(items);
        }
    }

    /** The days a run from {@code start} to {@code end} is charged for: whole days rounded up, at least 1. */
    public static int days(Instant start, Instant end) {
        if (start == null || end == null || !end.isAfter(start)) {
            return 1;
        }
        long seconds = Duration.between(start, end).getSeconds();
        long days = (seconds + DAY.getSeconds() - 1) / DAY.getSeconds();
        return (int) Math.max(1, Math.min(days, Integer.MAX_VALUE));
    }

    /**
     * The price list a sponsor is priced by: their operator's (every sponsor has one, F-S1); an operator without a
     * list prices nothing (free). F-M5: headquarters' {@code direct} list and the fallback to it are gone (the
     * requester, 2026-11-09).
     */
    public static PriceList applicable(String operatorId, PriceList operatorList) {
        return operatorId == null ? null : operatorList;
    }

    /**
     * The quote of a publication using {@code usedKeys} (its criteria's keys, repeats allowed) from {@code start} to
     * {@code end}, under the managed {@code rules} by rule key (a rule without one: {@link Rule#DEFAULT}): one item per
     * criterion, priced by its rule.
     */
    public static Quote quote(boolean enabled, Collection<String> usedKeys, Map<String, Rule> rules, PriceList list,
        Instant start, Instant end) {
        int days = days(start, end);
        BigDecimal minimum = list == null ? BigDecimal.ZERO : list.minimumFee();
        Set<String> used = new LinkedHashSet<>(usedKeys);
        List<Item> items = new ArrayList<>();
        BigDecimal perDay = BigDecimal.ZERO;
        for (String key : used) {
            String ruleKey = AudienceCriteria.ruleOf(key);
            Rule rule = rules.getOrDefault(ruleKey, Rule.DEFAULT);
            if (!rule.billable()) {
                continue;
            }
            BigDecimal price = list == null ? BigDecimal.ZERO : list.priceOf(ruleKey);
            items.add(new Item(ruleKey, key, price));
            perDay = perDay.add(price);
        }
        BigDecimal subtotal = perDay.multiply(BigDecimal.valueOf(days));
        BigDecimal fee = !enabled || list == null || items.isEmpty() ? BigDecimal.ZERO : subtotal.max(minimum);
        return new Quote(enabled, list == null ? null : list.owner(), days, items, subtotal, minimum, fee);
    }

    /** The keys of a publication's criteria whose rule is closed (the save refuses them). */
    public static List<String> closed(Collection<String> usedKeys, Map<String, Rule> rules) {
        return new LinkedHashSet<>(usedKeys).stream()
            .filter(key -> !rules.getOrDefault(AudienceCriteria.ruleOf(key), Rule.DEFAULT).enabled()).toList();
    }
}
