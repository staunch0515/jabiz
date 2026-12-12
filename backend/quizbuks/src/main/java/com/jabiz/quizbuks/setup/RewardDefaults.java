package com.jabiz.quizbuks.setup;

import java.util.Arrays;
import java.util.List;
import java.util.Set;

/**
 * The reward methods every Sponsor has at the first launch ({@value QbParams#REWARD_DEFAULT_METHODS}): a digital prize
 * and an offline redemption (the requester, 2026-12-13, audit A-03), the two that move no money. Pure data, read by
 * {@link FirstLaunchSwitches} and {@link FirstLaunchParams}.
 */
public final class RewardDefaults {

    /** The methods a first launch may give every Sponsor: those that move no money. */
    public static final Set<String> MONEYLESS = Set.of("DIGITAL_PRIZE", "OFFLINE_REDEEM");

    /** The first launch's value. */
    public static final String AT_LAUNCH = "DIGITAL_PRIZE,OFFLINE_REDEEM";

    /** Whether a first launch may give every Sponsor these methods (comma-separated; blank: none). */
    public static boolean allowedAtLaunch(String value) {
        if (value == null || value.isBlank()) {
            return true;
        }
        List<String> methods = Arrays.stream(value.split(",")).map(String::strip).toList();
        return methods.stream().allMatch(MONEYLESS::contains) && methods.stream().distinct().count() == methods.size();
    }

    private RewardDefaults() {}
}
