package com.jabiz.runtime.web;

import com.jabiz.security.UserAgentLabels;
import org.springframework.http.HttpHeaders;
import org.springframework.http.server.reactive.ServerHttpRequest;
import reactor.util.context.Context;
import reactor.util.context.ContextView;

import java.util.function.Function;

/**
 * The browser and operating system of the HTTP request a process runs for (decision D87), as the coarse codes of
 * {@link UserAgentLabels}, handed to its steps in the Reactor context as {@code ClientAddressContext} hands the
 * address (D74): the process API and the email-link request put it there, and {@code SendMail} records it with a mail
 * that carries a sign-in link. Never the {@code User-Agent} itself, and never in the process's input, its records or
 * observation tags. Processes run by events, jobs or app proxies have none.
 */
public final class ClientAgentContext {

    private static final Object KEY = ClientAgentContext.class;

    private ClientAgentContext() {}

    /** Puts the labels of the request's {@code User-Agent} into the context (nothing without a request). */
    public static Function<Context, Context> of(ServerHttpRequest request) {
        if (request == null) {
            return context -> context;
        }
        UserAgentLabels.Labels labels = UserAgentLabels.of(request.getHeaders().getFirst(HttpHeaders.USER_AGENT));
        return context -> context.put(KEY, labels);
    }

    /** The labels in {@code view}, or null when the process does not run for a request. */
    public static UserAgentLabels.Labels of(ContextView view) {
        return view.getOrDefault(KEY, null);
    }
}
