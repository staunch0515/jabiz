package com.jabiz.quizbuks.region;

import com.jabiz.context.ClientCountry;
import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.country.QbCountries;
import com.jabiz.quizbuks.country.Regions;
import com.jabiz.quizbuks.publishing.Audience;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.LoadClientCountry;
import com.jabiz.runtime.process.steps.QueryEntities;

import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * IP-REGION (docs/quizbuks/plans/impl/IP-REGION.md): a publication that looks at the address ({@code
 * regionsByAddress}) is started, and its digital prize opened the first time, only by a request whose address is in a
 * country of the publication's regions. In addition to the profile's country, which the taker writes themselves. An
 * address the database does not know is refused ({@code qb.region.unknown-ip-country} is the other rule's). A VPN is not
 * recognised: its address counts as where it comes out. {@code qb.app.publication} writes the same condition.
 */
public final class AddressRegions {

    static final String ADDRESS = "region.address";
    static final String ADDRESS_COUNTRY = "region.addressCountry";

    private AddressRegions() {
    }

    /** Whether the setting means anything: a public publication whose regions are not everyone's. */
    public static boolean applies(Boolean wanted, String audience, String regions) {
        List<String> aimed = Regions.parse(regions);
        return Boolean.TRUE.equals(wanted) && !Audience.invited(audience) && !aimed.isEmpty()
            && !aimed.contains(Regions.GLOBAL);
    }

    /** Whether the card looks at the address; false without a card. */
    public static boolean enforced(EntityInstance card) {
        return card != null && Boolean.TRUE.equals(card.get("regionsByAddress"));
    }

    /**
     * Reads the address's country and, only for a card that looks at it, the country's regions (one statement).
     *
     * @param card the card asked about; null when nothing is asked
     */
    public static <I, O> void load(ProcessDefinitionBuilder<I, O, ProcessContext> pb,
        Function<ProcessContext, EntityInstance> card) {
        pb.step("Read the address's country", LoadClientCountry.<ProcessContext>into(ADDRESS))
            .step("Load the address's regions", QueryEntities.<ProcessContext>of(QbCountries.DATASET, ctx -> {
                ClientCountry country = country(ctx);
                return EntityQuery.builder().where(new QueryPredicate.In("code",
                    enforced(card.apply(ctx)) && country.known() ? List.of(country.code()) : List.of())).limit(1)
                    .build();
            }, ADDRESS_COUNTRY));
    }

    /** Refuses (422 {@code code}) when the card looks at the address and it is not in the card's regions. */
    public static void refuse(ProcessContext ctx, EntityInstance card, String field, String code) {
        if (enforced(card) && !inside(ctx, card)) {
            ctx.reject(new Violation(field, code, "The request's address is not in the publication's regions, or "
                + "its country is unknown", Map.of()));
        }
    }

    @SuppressWarnings("unchecked")
    private static boolean inside(ProcessContext ctx, EntityInstance card) {
        List<EntityInstance> rows = (List<EntityInstance>) ctx.get(ADDRESS_COUNTRY);
        return rows != null && !rows.isEmpty()
            && Regions.overlaps(rows.getFirst().get("regions"), card.get("regions"));
    }

    private static ClientCountry country(ProcessContext ctx) {
        ClientCountry country = ctx.contains(ADDRESS) ? ctx.get(ADDRESS, ClientCountry.class) : null;
        return country == null ? ClientCountry.UNKNOWN : country;
    }
}
