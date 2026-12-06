package com.jabiz.runtime.security;

import com.jabiz.runtime.PermissionDeniedException;
import com.jabiz.runtime.web.ReturnedEmail;

/**
 * An identity provider vouched for an address that belongs to an account already: no account is opened and nothing is
 * linked (decision D39 item 2); answered with 403 {@code OIDC_ACCOUNT_EXISTS}. The provider has just proven to the
 * caller's browser that the address is theirs, so telling them apart leaks nothing they did not know (as decision D36
 * implementation note 2 reasons for refusals after a right password). The problem answers the address too (decision
 * D86), so that the page offers to mail a sign-in link to it; the message never contains it.
 */
public class OidcAccountExistsException extends PermissionDeniedException implements ReturnedEmail {

    private final transient String email;

    public OidcAccountExistsException(String message, String email) {
        super("-", message);
        this.email = email;
    }

    @Override
    public String returnedEmail() {
        return email;
    }
}
