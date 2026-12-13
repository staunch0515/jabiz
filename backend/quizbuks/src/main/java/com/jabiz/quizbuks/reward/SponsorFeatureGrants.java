package com.jabiz.quizbuks.reward;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.QueryEntities;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/**
 * What a Sponsor's operator opened for them (Q125): the one rule every process that offers a reward method or a
 * feature asks. An item is open when the Sponsor's row of it is {@link QbSponsorFeatures#GRANTED}; pending, rejected
 * or absent, it is not (default-deny). Read by the immutable user, outside every lock; an item opened or not meanwhile
 * is caught by the next action.
 */
public final class SponsorFeatureGrants {

    private SponsorFeatureGrants() {}

    /** The user's open items, one row each at most. */
    public static EntityQuery granted(Object userId) {
        List<Object> ids = new ArrayList<>();
        if (userId != null) {
            ids.add(String.valueOf(userId));
        }
        return EntityQuery.builder().where(new QueryPredicate.And(List.of(new QueryPredicate.In("userId", ids),
            new QueryPredicate.Eq("status", QbSponsorFeatures.GRANTED))))
            .limit(QbSponsorFeatures.FEATURES.size()).build();
    }

    /** Reads the caller's open items into {@code key}. */
    public static <I, O> void load(ProcessDefinitionBuilder<I, O, ProcessContext> pb, String key) {
        pb.step("Load what the operator opened", QueryEntities.<ProcessContext>of(QbSponsorFeatures.DEFAULT_DATASET,
            ctx -> granted(ctx.request().actorId()), key));
    }

    /** Whether {@code feature} is among the items read into {@code key} by {@link #load}. */
    public static boolean has(ProcessContext ctx, String key, String feature) {
        return features(rows(ctx, key)).contains(feature);
    }

    /** The open items among {@code rows}. */
    public static List<String> features(Collection<EntityInstance> rows) {
        return rows.stream().filter(row -> QbSponsorFeatures.GRANTED.equals(row.get("status")))
            .map(row -> (String) row.get("feature")).distinct().toList();
    }

    /** The cash limit the operator set when they opened cash; null when cash is not open or no limit was set. */
    public static BigDecimal cashLimit(Collection<EntityInstance> rows) {
        return rows.stream().filter(row -> QbSponsorFeatures.GRANTED.equals(row.get("status"))
                && com.jabiz.quizbuks.publishing.RewardMethod.SPONSOR_CASH.equals(row.get("feature")))
            .map(row -> (BigDecimal) row.get("cashLimit")).filter(limit -> limit != null && limit.signum() > 0)
            .findFirst().orElse(null);
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> rows(ProcessContext ctx, String key) {
        List<EntityInstance> found = ctx.contains(key) ? (List<EntityInstance>) ctx.get(key) : null;
        return found == null ? List.of() : found;
    }
}
