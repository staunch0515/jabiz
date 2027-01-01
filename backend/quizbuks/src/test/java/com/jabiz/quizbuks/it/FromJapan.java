package com.jabiz.quizbuks.it;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.web.server.WebFilter;

import java.net.InetSocketAddress;

/**
 * IP-REGION: the tests' requests, which have no connection and so no address, come from this machine, which the tests'
 * address database ({@code geoip/this-machine.csv}) puts in Japan: publications limited to Japan can be started.
 */
@TestConfiguration
class FromJapan {

    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE + 1)
    WebFilter itFromJapan() {
        return (exchange, chain) -> chain.filter(exchange.getRequest().getRemoteAddress() != null ? exchange
            : exchange.mutate().request(request -> request
                .remoteAddress(new InetSocketAddress("127.0.0.1", 40000))).build());
    }
}
