package com.jabiz.runtime.web;

/**
 * A refusal that tells the caller an address they hold already (decision D86): a link's page, or the page an identity
 * provider sent them back to. The problem answers it as {@code email}; the exception's message never contains it, so
 * neither logs nor records do.
 */
public interface ReturnedEmail {

    /** The address, or null when there is none to tell. */
    String returnedEmail();
}
