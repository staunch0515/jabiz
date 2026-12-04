package com.jabiz.runtime.security;

import com.jabiz.entity.Violation;
import com.jabiz.runtime.BusinessRuleViolationException;
import com.jabiz.runtime.web.ReturnedEmail;

import java.util.List;

/**
 * A mailed sign-in link the platform knows but that cannot be used (expired, used, superseded): 422
 * {@code TOKEN_INVALID} as for any link that is no good, with the address it was mailed to (decision D86), so that its
 * page asks for a new one at once. Why it cannot be used is not told.
 */
public class LinkInvalidException extends BusinessRuleViolationException implements ReturnedEmail {

    private final transient String email;

    public LinkInvalidException(List<Violation> violations, String email) {
        super(violations);
        this.email = email;
    }

    @Override
    public String returnedEmail() {
        return email;
    }
}
