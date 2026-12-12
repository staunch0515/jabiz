package com.jabiz.runtime.firstlaunch.accounts;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.assertj.core.api.Assertions.assertThat;

/** The setting decision D98 retired: noticed when an old deployment still sets it, and nothing else. */
class WaitingSettingsTest {

    @Test
    void theRetiredConfirmationOfAdministratorsIsNoticedOnlyWhenGivenAValue() {
        assertThat(WaitingSettings.retiredConfirmAdminsSet(new MockEnvironment())).isFalse();
        assertThat(WaitingSettings.retiredConfirmAdminsSet(new MockEnvironment()
            .withProperty(WaitingSettings.RETIRED_CONFIRM_ADMINS, " "))).isFalse();
        assertThat(WaitingSettings.retiredConfirmAdminsSet(new MockEnvironment()
            .withProperty(WaitingSettings.RETIRED_CONFIRM_ADMINS, "0123456789ab"))).isTrue();
    }

    @Test
    void theRetiredSettingStartsNothing() {
        MockEnvironment environment = new MockEnvironment()
            .withProperty(WaitingSettings.RETIRED_CONFIRM_ADMINS, "0123456789ab");
        WaitingSettings settings = new WaitingSettings(environment, null);
        settings.afterSingletonsInstantiated();
        assertThat(settings.config()).isEmpty();
    }
}
