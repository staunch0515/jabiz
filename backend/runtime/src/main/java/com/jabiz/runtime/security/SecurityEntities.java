package com.jabiz.runtime.security;

import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.Rules;
import com.jabiz.entity.TemporalRole;
import com.jabiz.entity.Violation;
import com.jabiz.i18n.PlatformErrorCodes;
import com.jabiz.i18n.PlatformLanguages;
import com.jabiz.runtime.dictionary.LabelsKindSupport;
import com.jabiz.security.LoginOutcome;
import com.jabiz.security.MfaRequirement;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Users, roles, permissions, menus and login records as temporal platform entities, each with its default dataset
 * (docs/design/10-security.md section 3). Like every other entity they are read and changed through their datasets
 * and processes; the password hash is sensitive and only the password processes set it.
 */
@Configuration
public class SecurityEntities {

    public static final String USER = "SecUser";
    public static final String ROLE = "SecRole";
    public static final String ROLE_PERMISSION = "SecRolePermission";
    public static final String USER_ROLE = "SecUserRole";
    public static final String MENU = "SecMenu";
    public static final String LOGIN_RECORD = "SecLoginRecord";
    public static final String USER_MFA = "SecUserMfa";
    public static final String USER_IDENTITY = "SecUserIdentity";
    public static final String USER_MAIL_PREFERENCE = "SecUserMailPreference";

    public static final String USER_DATASET = "urn:jabiz:dataset:platform:SecUser";
    public static final String ROLE_DATASET = "urn:jabiz:dataset:platform:SecRole";
    public static final String ROLE_PERMISSION_DATASET = "urn:jabiz:dataset:platform:SecRolePermission";
    public static final String USER_ROLE_DATASET = "urn:jabiz:dataset:platform:SecUserRole";
    public static final String MENU_DATASET = "urn:jabiz:dataset:platform:SecMenu";
    public static final String LOGIN_RECORD_DATASET = "urn:jabiz:dataset:platform:SecLoginRecord";
    public static final String USER_MFA_DATASET = "urn:jabiz:dataset:platform:SecUserMfa";
    public static final String USER_IDENTITY_DATASET = "urn:jabiz:dataset:platform:SecUserIdentity";
    public static final String USER_MAIL_PREFERENCE_DATASET = "urn:jabiz:dataset:platform:SecUserMailPreference";

    /** How a login record's attempt proved the user (docs/design/10-security.md section 9). */
    public static final String FACTOR_PASSWORD = "PASSWORD";
    public static final String FACTOR_TOTP = "TOTP";
    public static final String FACTOR_RECOVERY_CODE = "RECOVERY_CODE";
    public static final String FACTOR_OIDC = "OIDC";
    /** A mailed one-time sign-in link (decision D54). */
    public static final String FACTOR_EMAIL_LINK = "EMAIL_LINK";
    /** A token another platform signed for the person (decision D59). */
    public static final String FACTOR_EXTERNAL_TOKEN = "EXTERNAL_TOKEN";
    /** A passkey (decision D71): two factors in one. */
    public static final String FACTOR_PASSKEY = "PASSKEY";

    public static final String LOGIN_OUTCOME_DICTIONARY = "urn:jabiz:dict:platform:login-outcome";

    public static final EntityDefinition SEC_USER = EntityDefinition.define(USER, eb -> {
        eb.physicalTable("sec_user_version");
        eb.primaryKey("userId");
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:platform:user"));
        eb.field("userName", f -> f.physicalColumn("user_name").immutable(true).required(true).asText(100));
        eb.field("displayName", f -> f.physicalColumn("display_name").asText(200));
        eb.field("tenantId", f -> f.physicalColumn("tenant_id").asText(100));
        eb.field("enabled", f -> f.physicalColumn("enabled").required(true).asBool());
        eb.field("passwordHash", f -> f.physicalColumn("password_hash").asText(100).sensitive());
        // Where notifications go (docs/design/18-numbering-approvals-tasks.md section 5.4); optional.
        eb.field("email", f -> f.physicalColumn("email").asText(320)
            .apply(Rules.pattern("INVALID_VALUE", "[^@ ]+@[^@ ]+[.][^@ ]+")));
        // The language of the user's mail (docs/design/18-numbering-approvals-tasks.md section 5.6); optional, one of
        // the platform's languages. Empty: the platform's default language.
        eb.field("locale", f -> f.physicalColumn("locale").asText(10)
            .apply(Rules.pattern("INVALID_VALUE", String.join("|", PlatformLanguages.CODES))));
        // The address a verification proved and when (docs/design/10-security.md section 15; decision D36): written by
        // the processes that prove the mail box only. The address is verified while it equals the current one
        // regardless of case, so changing the address ends its verification.
        eb.field("verifiedEmail", f -> f.physicalColumn("verified_email").asText(320).processOnly());
        // The address the user registered themselves with (section 15.7), written by self-registration only: while it
        // is still the current address and none was ever verified, the account counts as possibly pre-claimed.
        eb.field("registeredEmail", f -> f.physicalColumn("registered_email").asText(320).processOnly());
        eb.field("emailVerifiedAt", f -> f.physicalColumn("email_verified_at").asTemporal(TemporalRole.EVENT_TIME)
            .processOnly());
        // When the account was erased (docs/design/10-security.md section 17; decision D62): written by ACCOUNT_ERASE
        // only. An erased user is disabled for good; its name, addresses and password are gone.
        // When the user last set their password (docs/design/10-security.md section 15.21; decision D97): written with
        // every new password hash, cleared with it; the account page says it.
        eb.field("passwordChangedAt", f -> f.physicalColumn("password_changed_at").asTemporal(TemporalRole.EVENT_TIME)
            .processOnly());
        eb.field("erasedAt", f -> f.physicalColumn("erased_at").asTemporal(TemporalRole.EVENT_TIME).processOnly());
        eb.unique("uk_sec_user_name", "userName");
        // One user per address, regardless of case: the address may stand for the user name (decision D36 item 4).
        eb.uniqueIgnoreCase("uk_sec_user_email", "email");
        eb.temporal(t -> t.allowScheduled(false));
        eb.listView("default", lv -> lv
            .columns("userName", "displayName", "email", "locale", "tenantId", "enabled")
            .filters("userName", "displayName", "email", "tenantId", "enabled")
            .sorts("userName", "displayName", "email")
            .defaultSort("userName", true));
    });

    public static final EntityDefinition SEC_ROLE = EntityDefinition.define(ROLE, eb -> {
        eb.physicalTable("sec_role_version");
        eb.primaryKey("roleId");
        eb.field("roleId", f -> f.physicalColumn("role_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:platform:role"));
        eb.field("roleCode", f -> f.physicalColumn("role_code").immutable(true).required(true).asText(100));
        eb.field("labels", f -> f.physicalColumn("labels").required(true)
            .asCustom(LabelsKindSupport.KIND_ID, Map.of()));
        eb.field("enabled", f -> f.physicalColumn("enabled").required(true).asBool());
        // Holders must have passed a second factor in their session (docs/design/10-security.md section 9).
        eb.field("requireMfa", f -> f.physicalColumn("require_mfa").asBool());
        eb.unique("uk_sec_role_code", "roleCode");
        eb.temporal(t -> t.allowScheduled(true));
        eb.listView("default", lv -> lv
            .columns("roleCode", "labels", "enabled", "requireMfa")
            .filters("roleCode", "enabled", "requireMfa")
            .sorts("roleCode")
            .defaultSort("roleCode", true));
    });

    public static final EntityDefinition SEC_ROLE_PERMISSION = EntityDefinition.define(ROLE_PERMISSION, eb -> {
        eb.physicalTable("sec_role_permission_version");
        eb.primaryKey("rolePermissionId");
        eb.field("rolePermissionId", f -> f.physicalColumn("role_permission_id").immutable(true).required(true)
            .generated(true).asSemanticIdentity("urn:jabiz:entity:platform:role-permission"));
        eb.field("roleId", f -> f.physicalColumn("role_id").immutable(true).required(true).asReference(ROLE));
        eb.field("permission", f -> f.physicalColumn("permission").immutable(true).required(true).asText(200));
        eb.unique("uk_sec_role_permission", "roleId", "permission");
        eb.temporal(t -> t.allowScheduled(true));
        eb.listView("default", lv -> lv
            .columns("roleId", "permission")
            .filters("roleId", "permission")
            .sorts("permission")
            .defaultSort("permission", true));
    });

    public static final EntityDefinition SEC_USER_ROLE = EntityDefinition.define(USER_ROLE, eb -> {
        eb.physicalTable("sec_user_role_version");
        eb.primaryKey("userRoleId");
        eb.field("userRoleId", f -> f.physicalColumn("user_role_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:platform:user-role"));
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true).asReference(USER));
        eb.field("roleId", f -> f.physicalColumn("role_id").immutable(true).required(true).asReference(ROLE));
        // The assignment limited to the data of [dataFrom, dataTo); both empty: not limited in time
        // (docs/design/10-security.md section 13.2).
        eb.field("dataFrom", f -> f.physicalColumn("data_from").asTemporal(TemporalRole.EVENT_TIME));
        eb.field("dataTo", f -> f.physicalColumn("data_to").asTemporal(TemporalRole.EVENT_TIME));
        eb.check(PlatformErrorCodes.DATA_PERIOD_ORDER, (state, ctx) -> state.get("dataFrom") instanceof Instant from
            && state.get("dataTo") instanceof Instant to && !from.isBefore(to)
            ? List.of(new Violation("dataTo", PlatformErrorCodes.DATA_PERIOD_ORDER,
                "dataTo must be after dataFrom")) : List.of());
        eb.unique("uk_sec_user_role", "userId", "roleId");
        // An assignment can be scheduled: the role is in effect from its effective time on.
        eb.temporal(t -> t.allowScheduled(true));
        eb.listView("default", lv -> lv
            .columns("userId", "roleId", "dataFrom", "dataTo", "effectStartTime")
            .filters("userId", "roleId")
            .sorts("userId", "roleId", "effectStartTime")
            .defaultSort("effectStartTime", false));
    });

    public static final EntityDefinition SEC_MENU = EntityDefinition.define(MENU, eb -> {
        eb.physicalTable("sec_menu_version");
        eb.primaryKey("menuId");
        eb.field("menuId", f -> f.physicalColumn("menu_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:platform:menu"));
        eb.field("menuCode", f -> f.physicalColumn("menu_code").immutable(true).required(true).asText(100));
        eb.field("parentCode", f -> f.physicalColumn("parent_code").asText(100));
        eb.field("labels", f -> f.physicalColumn("labels").required(true)
            .asCustom(LabelsKindSupport.KIND_ID, Map.of()));
        eb.field("path", f -> f.physicalColumn("path").asText(500));
        eb.field("icon", f -> f.physicalColumn("icon").asText(100));
        eb.field("sortOrder", f -> f.physicalColumn("sort_order").required(true).asNumeric(9, 0));
        // Default deny: a menu entry is shown only to holders of its permission.
        eb.field("permission", f -> f.physicalColumn("permission").required(true).asText(200));
        eb.field("enabled", f -> f.physicalColumn("enabled").required(true).asBool());
        eb.unique("uk_sec_menu_code", "menuCode");
        eb.temporal(t -> t.allowScheduled(true));
        eb.listView("default", lv -> lv
            .columns("menuCode", "parentCode", "labels", "path", "sortOrder", "permission", "enabled")
            .filters("menuCode", "parentCode", "enabled")
            .sorts("sortOrder", "menuCode")
            .defaultSort("sortOrder", true));
    });

    public static final EntityDefinition SEC_LOGIN_RECORD = EntityDefinition.define(LOGIN_RECORD, eb -> {
        eb.physicalTable("sec_login_record_version");
        eb.primaryKey("loginRecordId");
        eb.field("loginRecordId", f -> f.physicalColumn("login_record_id").immutable(true).required(true)
            .generated(true).asSemanticIdentity("urn:jabiz:entity:platform:login-record"));
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true).asReference(USER));
        eb.field("userName", f -> f.physicalColumn("user_name").immutable(true).required(true).asText(100));
        eb.field("attemptNo", f -> f.physicalColumn("attempt_no").immutable(true).required(true).asNumeric(18, 0));
        eb.field("outcome", f -> f.physicalColumn("outcome").immutable(true).required(true)
            .asCode(LOGIN_OUTCOME_DICTIONARY, LoginOutcome.codes()));
        eb.field("failureCount", f -> f.physicalColumn("failure_count").immutable(true).required(true)
            .asNumeric(9, 0));
        eb.field("lockedUntil", f -> f.physicalColumn("locked_until").immutable(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("attemptTime", f -> f.physicalColumn("attempt_time").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("requestId", f -> f.physicalColumn("request_id").immutable(true).asText(64));
        // What the attempt was checked with, and the last TOTP step accepted so far (carried from record to record,
        // so that a code cannot be used twice).
        eb.field("factor", f -> f.physicalColumn("factor").immutable(true).asText(20));
        eb.field("mfaStep", f -> f.physicalColumn("mfa_step").immutable(true).asNumeric(18, 0));
        // Where the attempt came from (decision D36 item 7): the sign-in entry, the client's address (forwarded
        // headers count only from trusted proxies) and its user agent, cut to 256 characters.
        eb.field("entry", f -> f.physicalColumn("entry").immutable(true).asText(40));
        eb.field("clientIp", f -> f.physicalColumn("client_ip").immutable(true).asText(45));
        eb.field("userAgent", f -> f.physicalColumn("user_agent").immutable(true).asText(256));
        // Concurrent attempts cannot both build on the same latest record (decision D6 locks the pair).
        eb.unique("uk_sec_login_record_attempt", "userId", "attemptNo");
        eb.temporal(t -> t.allowScheduled(false));
        eb.listView("default", lv -> lv
            .columns("userName", "attemptNo", "outcome", "factor", "entry", "clientIp", "failureCount", "lockedUntil",
                "attemptTime")
            .filters("userId", "userName", "outcome", "entry", "attemptTime")
            .sorts("attemptTime", "attemptNo")
            .defaultSort("attemptTime", false));
    });

    /**
     * A user's second factor (docs/design/10-security.md section 9): the TOTP secret, encrypted, and the hashes of the
     * unused recovery codes. Written only by the enrolment and reset processes.
     */
    public static final EntityDefinition SEC_USER_MFA = EntityDefinition.define(USER_MFA, eb -> {
        eb.physicalTable("sec_user_mfa_version");
        eb.primaryKey("userMfaId");
        eb.field("userMfaId", f -> f.physicalColumn("user_mfa_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:platform:user-mfa"));
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true).asReference(USER));
        eb.field("secret", f -> f.physicalColumn("secret").required(true).asText(200).sensitive());
        eb.field("confirmed", f -> f.physicalColumn("confirmed").required(true).asBool().processOnly());
        eb.field("confirmedTime", f -> f.physicalColumn("confirmed_time").asTemporal(TemporalRole.EVENT_TIME)
            .processOnly());
        eb.field("confirmedStep", f -> f.physicalColumn("confirmed_step").asNumeric(18, 0).processOnly());
        eb.field("recoveryCodes", f -> f.physicalColumn("recovery_codes").asText(1000).sensitive());
        // Set by an approved re-enrolment of everyone (decision D78): the sign-in asks for a new second factor.
        eb.field("reenrollRequired", f -> f.physicalColumn("reenroll_required").required(true).asBool().processOnly());
        eb.unique("uk_sec_user_mfa_user", "userId");
        eb.temporal(t -> t.allowScheduled(false));
        eb.listView("default", lv -> lv
            .columns("userId", "confirmed", "confirmedTime")
            .filters("userId", "confirmed")
            .sorts("userId", "confirmedTime")
            .defaultSort("confirmedTime", false));
    });

    /**
     * The account of a user at an OpenID Connect provider (docs/design/10-security.md section 12): whom the provider's
     * subject signs in as. Linked by administrators, by the user themselves ({@code SEC_IDENTITY_LINK_SELF}) or when a
     * provider opens the account ({@code SPONSOR_OIDC_SIGN_UP}, decision D39); the address the provider gave is kept
     * for display only.
     */
    public static final EntityDefinition SEC_USER_IDENTITY = EntityDefinition.define(USER_IDENTITY, eb -> {
        eb.physicalTable("sec_user_identity_version");
        eb.primaryKey("userIdentityId");
        eb.field("userIdentityId", f -> f.physicalColumn("user_identity_id").immutable(true).required(true)
            .generated(true).asSemanticIdentity("urn:jabiz:entity:platform:user-identity"));
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true).asReference(USER));
        eb.field("provider", f -> f.physicalColumn("provider").immutable(true).required(true).asText(40));
        eb.field("subject", f -> f.physicalColumn("subject").immutable(true).required(true).asText(255));
        // What the provider said the account's address was when it was linked by a process: shown beside the
        // provider in the user's account settings, never used to sign in (phase 16f).
        eb.field("email", f -> f.physicalColumn("email").asText(320).processOnly());
        eb.unique("uk_sec_user_identity", "provider", "subject");
        eb.temporal(t -> t.allowScheduled(false));
        eb.listView("default", lv -> lv
            .columns("userId", "provider", "subject")
            .filters("userId", "provider", "subject")
            .sorts("provider", "subject")
            .defaultSort("provider", true));
    });

    /**
     * Whether a user receives the notifications of one mail template (docs/design/18-numbering-approvals-tasks.md
     * section 5.6; decision D35 item 5). No row: they do. Set by the user (account settings, the unsubscribe link)
     * through {@code SEC_MAIL_PREFERENCE_SET} only.
     */
    public static final EntityDefinition SEC_USER_MAIL_PREFERENCE = EntityDefinition.define(USER_MAIL_PREFERENCE,
        eb -> {
            eb.physicalTable("sec_user_mail_preference_version");
            eb.primaryKey("userMailPreferenceId");
            eb.field("userMailPreferenceId", f -> f.physicalColumn("user_mail_preference_id").immutable(true)
                .required(true).generated(true).asSemanticIdentity("urn:jabiz:entity:platform:user-mail-preference"));
            eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true).asReference(USER));
            eb.field("template", f -> f.physicalColumn("template").immutable(true).required(true).asText(100));
            eb.field("subscribed", f -> f.physicalColumn("subscribed").required(true).asBool());
            eb.unique("uk_sec_user_mail_preference", "userId", "template");
            eb.temporal(t -> t.allowScheduled(false));
            eb.listView("default", lv -> lv
                .columns("userId", "template", "subscribed")
                .filters("userId", "template", "subscribed")
                .sorts("template")
                .defaultSort("template", true));
        });

    /** Whether the user's current e-mail address is verified (decision D36 implementation note 4). */
    public static boolean emailVerified(com.jabiz.runtime.EntityInstance user) {
        return user != null && com.jabiz.security.EmailVerification.verified(user.get("email"),
            user.get("verifiedEmail"));
    }

    @Bean
    EntityDefinition secUserMailPreferenceEntity() {
        return SEC_USER_MAIL_PREFERENCE;
    }

    @Bean
    DatasetDefinition secUserMailPreferenceDataset(
        @Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return DatasetDefinition.define(USER_MAIL_PREFERENCE_DATASET, d -> d
            .targetEntityType(USER_MAIL_PREFERENCE)
            .asDefault()
            .permissions(SecurityPermissions.USER_READ, SecurityPermissions.USER_WRITE)
            .policy(p -> p.processOnlyWrites().maxQueryBatchSize(Rbac.MAX_ROWS))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    EntityDefinition secUserIdentityEntity() {
        return SEC_USER_IDENTITY;
    }

    @Bean
    DatasetDefinition secUserIdentityDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return dataset(USER_IDENTITY_DATASET, USER_IDENTITY, SecurityPermissions.USER_READ,
            SecurityPermissions.IDENTITY_WRITE, poolRef);
    }

    @Bean
    EntityDefinition secUserEntity() {
        return SEC_USER;
    }

    @Bean
    EntityDefinition secRoleEntity() {
        return SEC_ROLE;
    }

    @Bean
    EntityDefinition secRolePermissionEntity() {
        return SEC_ROLE_PERMISSION;
    }

    @Bean
    EntityDefinition secUserRoleEntity() {
        return SEC_USER_ROLE;
    }

    @Bean
    EntityDefinition secMenuEntity() {
        return SEC_MENU;
    }

    @Bean
    EntityDefinition secLoginRecordEntity() {
        return SEC_LOGIN_RECORD;
    }

    @Bean
    EntityDefinition secUserMfaEntity() {
        return SEC_USER_MFA;
    }

    @Bean
    DatasetDefinition secUserMfaDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return DatasetDefinition.define(USER_MFA_DATASET, d -> d
            .targetEntityType(USER_MFA)
            .asDefault()
            .permissions(SecurityPermissions.USER_READ, SecurityPermissions.USER_WRITE)
            .policy(p -> p.processOnlyWrites())
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    DatasetDefinition secUserDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return dataset(USER_DATASET, USER, SecurityPermissions.USER_READ, SecurityPermissions.USER_WRITE, poolRef);
    }

    @Bean
    DatasetDefinition secRoleDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return dataset(ROLE_DATASET, ROLE, SecurityPermissions.ROLE_READ, SecurityPermissions.ROLE_WRITE, poolRef);
    }

    @Bean
    DatasetDefinition secRolePermissionDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return dataset(ROLE_PERMISSION_DATASET, ROLE_PERMISSION, SecurityPermissions.ROLE_READ,
            SecurityPermissions.ROLE_WRITE, poolRef);
    }

    @Bean
    DatasetDefinition secUserRoleDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return dataset(USER_ROLE_DATASET, USER_ROLE, SecurityPermissions.USER_ROLE_READ,
            SecurityPermissions.USER_ROLE_WRITE, poolRef);
    }

    @Bean
    DatasetDefinition secMenuDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return dataset(MENU_DATASET, MENU, SecurityPermissions.MENU_READ, SecurityPermissions.MENU_WRITE, poolRef);
    }

    @Bean
    DatasetDefinition secLoginRecordDataset(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        return dataset(LOGIN_RECORD_DATASET, LOGIN_RECORD, SecurityPermissions.LOGIN_RECORD_READ,
            SecurityPermissions.LOGIN_RECORD_WRITE, poolRef);
    }

    private static DatasetDefinition dataset(String id, String entity, String read, String write, String poolRef) {
        return DatasetDefinition.define(id, d -> d
            .targetEntityType(entity)
            .asDefault()
            .permissions(read, write)
            // Access and menus are read whole (Rbac.MAX_ROWS), never a first page of them. Changing who may do what
            // is administration: it needs a recent second factor (docs/design/10-security.md section 10).
            .policy(p -> p.maxQueryBatchSize(Rbac.MAX_ROWS).writeRequiresMfa(MfaRequirement.ADMINISTRATION))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }
}
