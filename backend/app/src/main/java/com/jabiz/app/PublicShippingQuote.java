package com.jabiz.app;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;

/**
 * Sample of a process anonymous visitors run (decision D100; docs/design/15-public-access.md section 11): a shipping
 * quote for the public pages, at {@code POST /api/public/processes/DEMO_PUBLIC_SHIPPING_QUOTE}. It reads and writes
 * nothing: a visitor process is limited per address and per instance ({@code jabiz.process.rate-limits} in
 * application.yml, required) and sees nothing a visitor should not.
 */
public final class PublicShippingQuote {

    public static final String NAME = "DEMO_PUBLIC_SHIPPING_QUOTE";

    /** Base price of a parcel per zone, in yen; then {@link #PER_KG} for each started kilogram above the first. */
    static final Map<String, BigDecimal> BASE = Map.of("domestic", new BigDecimal("800"),
        "asia", new BigDecimal("2000"), "world", new BigDecimal("3500"));
    static final BigDecimal PER_KG = new BigDecimal("300");

    public record Input(@NotNull @DecimalMin(value = "0", inclusive = false) @DecimalMax("30") BigDecimal weightKg,
        @NotNull @Pattern(regexp = "domestic|asia|world") String zone) {}

    /** @param price the quote, in yen */
    public record Output(String zone, BigDecimal weightKg, BigDecimal price) {}

    public static final ProcessDefinition<Input, Output, ProcessContext> DEFINITION =
        ProcessDefinition.define(NAME, 1, Input.class, Output.class, ProcessContext.class, pb -> pb
            .description("Quotes the shipping of a parcel for a visitor of the public pages.")
            .publicVisitor()
            .contextFactory((start, input) -> {
                ProcessContext ctx = new ProcessContext(start);
                ctx.put("input", input);
                return ctx;
            })
            .outputMapper(ctx -> ctx.get("output", Output.class))
            .compute("Quote the parcel", (metadata, ctx) -> ctx.put("output", quote(ctx.get("input", Input.class)))));

    static Output quote(Input input) {
        BigDecimal extraKg = input.weightKg().subtract(BigDecimal.ONE).max(BigDecimal.ZERO)
            .setScale(0, RoundingMode.CEILING);
        return new Output(input.zone(), input.weightKg(), BASE.get(input.zone()).add(PER_KG.multiply(extraKg)));
    }

    private PublicShippingQuote() {}
}
