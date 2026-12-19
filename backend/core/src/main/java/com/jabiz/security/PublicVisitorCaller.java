package com.jabiz.security;

import com.jabiz.context.RequestContext;

import java.util.Objects;
import java.util.Optional;

/**
 * Who runs a process through {@code POST /api/public/processes/<process>} (decision D100;
 * docs/design/15-public-access.md section 11): an anonymous visitor of the application's own pages. Nobody signed in,
 * and nobody vouches for the visitor (unlike an app proxy's, decision D60): every visitor is the one actor
 * {@value #ACTOR}, holding only the permission of the process it runs. A process declared {@code publicVisitor()}
 * tells its runs apart with what its input carries (a random key the page made), never with the actor.
 *
 * @param process the process the request runs
 */
public record PublicVisitorCaller(String process) {

    /** The actor every visitor's operation is recorded under. */
    public static final String ACTOR = "public-visitor";
    /** What a visitor process's permission starts with; the rest is the process's name. */
    public static final String PERMISSION_PREFIX = "public-process.";

    public PublicVisitorCaller {
        Objects.requireNonNull(process, "process must not be null");
    }

    /** The permission only the visitors running {@code process} hold: the one a {@code publicVisitor()} process has. */
    public static String permission(String process) {
        if (process == null || process.isBlank()) {
            throw new IllegalArgumentException("A process name is required");
        }
        return PERMISSION_PREFIX + process;
    }

    /** The actor id the operation is recorded under. */
    public String actorId() {
        return ACTOR;
    }

    /** The visitor's permission: its process's alone. */
    public String permission() {
        return permission(process);
    }

    /** The caller of a request run for an anonymous visitor; empty for any other request. */
    public static Optional<PublicVisitorCaller> of(RequestContext request) {
        if (request == null || !ACTOR.equals(request.actorId()) || request.permissions().size() != 1) {
            return Optional.empty();
        }
        String permission = request.permissions().iterator().next();
        return permission.startsWith(PERMISSION_PREFIX) && permission.length() > PERMISSION_PREFIX.length()
            ? Optional.of(new PublicVisitorCaller(permission.substring(PERMISSION_PREFIX.length())))
            : Optional.empty();
    }
}
