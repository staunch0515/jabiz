package com.jabiz.runtime.process.sponsor;

import com.jabiz.process.NoMetadata;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.QueryPredicate;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.security.Rbac;
import com.jabiz.runtime.security.SecurityEntities;
import com.jabiz.runtime.security.SecurityPermissions;
import com.jabiz.runtime.security.SignUpGuardStep;
import com.jabiz.security.LoginOutcome;
import com.jabiz.security.SignUpAttempt;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Taking the join a sign-in offered (decision D104; docs/design/10-security.md section 15.15): the user of a join
 * challenge gets the entry's registration roles they lack, after the applications' sign-up guards
 * ({@link SignUpAttempt.Path#SIGN_IN_JOIN}), in the same way as joining when signed in (only ordinary
 * {@code SecUserRole} rows, so protected roles still need approval, section 16), and the sign-in then completes as the
 * attempt that offered it: the role check with the new roles, the entry's checks, the second factor (an offer after a
 * second factor counts it as passed; a role of the entry that requires one the user has not set up asks for its
 * enrolment) and a login record. Like a sign-in, a refused attempt is not a failed process.
 */
public final class SponsorSignInJoinProcess {

    public static final String NAME = "SPONSOR_SIGN_IN_JOIN";

    public static final ProcessDefinition<SponsorSignInJoinInput, SponsorSignInJoinOutput, JoinContext> DEFINITION =
        ProcessDefinition.define(NAME, 1, SponsorSignInJoinInput.class, SponsorSignInJoinOutput.class,
            JoinContext.class, pb -> pb
                .description("Joins the entry a sign-in offered to join, then completes the sign-in.")
                .permissions(SecurityPermissions.SIGN_IN)
                .entryOnly()
                .contextFactory(JoinContext::new)
                .outputMapper(JoinContext::joinOutput)

                .step("Resolve the entry", SignInEntryStep.<JoinContext>spec())
                .step("Load the user", QueryEntities.<JoinContext>of(SecurityEntities.USER_DATASET,
                    ctx -> Rbac.all(new QueryPredicate.Eq("userId", UUID.fromString(ctx.userIdArgument())),
                        "userId"),
                    LoginContext.KEY_USERS))
                .step("Load the login records", QueryEntities.all(
                    QueryEntities.<JoinContext>query(SecurityEntities.LOGIN_RECORD_DATASET,
                        ctx -> Rbac.latestLoginRecordOf(ctx.userId()), LoginContext.KEY_LATEST_RECORD),
                    QueryEntities.<JoinContext>query(SecurityEntities.LOGIN_RECORD_DATASET,
                        ctx -> ctx.userId() == null
                            ? Rbac.all(new QueryPredicate.In("userId", List.of()), "attemptNo")
                            : Rbac.all(new QueryPredicate.And(List.of(new QueryPredicate.Eq("userId", ctx.userId()),
                                new QueryPredicate.Gte("attemptNo", ctx.offerAttemptNo()))), "attemptNo"),
                        JoinContext.KEY_OFFER_RECORDS)))
                .step("Check the offer", JoinCheckStep.class, NoMetadata.INSTANCE)

                .step("Load what the join needs", QueryEntities.all(
                    QueryEntities.<JoinContext>query(SecurityEntities.USER_ROLE_DATASET,
                        ctx -> Rbac.assignmentsOf(ctx.outcome() == LoginOutcome.SUCCESS ? ctx.userId() : null),
                        LoginContext.KEY_ASSIGNMENTS),
                    QueryEntities.<JoinContext>query(SecurityEntities.ROLE_DATASET,
                        ctx -> Rbac.all(new QueryPredicate.In("roleCode", ctx.outcome() == LoginOutcome.SUCCESS
                            && ctx.entry().selfRegistration() ? List.copyOf(ctx.entry().registrationRoles())
                            : List.of()), "roleCode"),
                        LoginContext.KEY_JOIN_ROLES)))
                // Asked again: the answer may have changed since the offer. A refusal is answered as at the offer.
                .step("Sign-up guards", SignUpGuardStep.spec(new SignUpGuardStep.Metadata<JoinContext>(
                    SignUpAttempt.Path.SIGN_IN_JOIN, ctx -> ctx.entry().name(), LoginContext::userId,
                    ctx -> ctx.user().map(user -> (String) user.get("email")).orElse(null), ctx -> true,
                    ctx -> ctx.outcome() == LoginOutcome.SUCCESS && !ctx.missingJoinRoles().isEmpty(),
                    (ctx, reason) -> ctx.refuseJoin())))
                .compute("Join", (metadata, ctx) -> {
                    if (ctx.outcome() != LoginOutcome.SUCCESS) {
                        return;
                    }
                    if (ctx.joinRefused()) {
                        ctx.setOutcome(LoginOutcome.NO_ROLE);
                        return;
                    }
                    EntityInstance user = ctx.user().orElseThrow();
                    List<EntityInstance> joined = ctx.missingJoinRoles();
                    for (EntityInstance role : joined) {
                        ctx.changes().insert(SecurityEntities.USER_ROLE, Map.of("userId", user.id(),
                            "roleId", role.id()));
                    }
                    ctx.setJoined(joined);
                })

                // The role check with the roles just given: they are written when the process commits, so they are
                // added to the roles read rather than read again.
                .step("Load the roles", QueryEntities.<JoinContext>of(SecurityEntities.ROLE_DATASET,
                    ctx -> Rbac.rolesOf(ctx.list(LoginContext.KEY_ASSIGNMENTS)), LoginContext.KEY_ROLES))
                .compute("Add the joined roles", (metadata, ctx) -> {
                    List<EntityInstance> roles = new java.util.ArrayList<>(ctx.list(LoginContext.KEY_ROLES));
                    roles.addAll(ctx.joined());
                    ctx.put(LoginContext.KEY_ROLES, List.copyOf(roles));
                })
                .step("Load the permissions", QueryEntities.<JoinContext>of(SecurityEntities.ROLE_PERMISSION_DATASET,
                    ctx -> Rbac.permissionsOf(ctx.acceptedRoles()), LoginContext.KEY_ROLE_PERMISSIONS))
                .compute("Role and access check", (metadata, ctx) -> {
                    if (ctx.outcome() != LoginOutcome.SUCCESS) {
                        return;
                    }
                    // As at a sign-in (SponsorSignInProcess.accessSteps); a joined role is not limited in time.
                    Rbac.Access access = Rbac.access(ctx.list(LoginContext.KEY_ASSIGNMENTS),
                        Rbac.withoutAdministration(ctx.acceptedRoles(), ctx.list(LoginContext.KEY_ROLE_PERMISSIONS),
                            ctx.entry()), ctx.list(LoginContext.KEY_ROLE_PERMISSIONS));
                    if (!ctx.joined().isEmpty()) {
                        access = new Rbac.Access(access.roles(), access.permissions(), access.mfaRequired(), null);
                    }
                    if (access.roles().isEmpty()) {
                        ctx.setOutcome(LoginOutcome.NO_ROLE);
                    } else {
                        ctx.setAccess(access);
                    }
                })
                .steps(SponsorSignInProcess::entrySteps)
                .steps(SponsorSignInProcess::secondFactorSteps)

                .step("Create the login record", JoinLoginRecordStep.class, NoMetadata.INSTANCE));

    private SponsorSignInJoinProcess() {}
}
