plugins {
    `java-library`
    `java-test-fixtures`
}

// jabiz-runtime: the thin reactive layer (storage, transactions, process execution, web).
base {
    archivesName.set("jabiz-runtime")
}

dependencies {
    api(project(":core"))
    api("org.springframework.boot:spring-boot-starter-webflux")
    api("org.springframework.boot:spring-boot-starter-data-r2dbc")
    // Business modules annotate process inputs with Bean Validation constraints (docs/design/06-process.md section 8).
    api("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    // Notifications of tasks by e-mail (docs/design/18-numbering-approvals-tasks.md section 5.4); off by default.
    implementation("org.springframework.boot:spring-boot-starter-mail")
    // Telling a refused recipient (5xx to RCPT TO) from other failures (decision D87); already its SMTP provider.
    implementation("org.eclipse.angus:angus-mail")
    // Authentication (docs/design/10-security.md): Spring Security for WebFlux, JWT access tokens, BCrypt.
    api("org.springframework.boot:spring-boot-starter-security")
    implementation("com.nimbusds:nimbus-jose-jwt:10.10")
    // Passkeys (docs/design/10-security.md section 15.16; decision D71): WebAuthn responses checked, nothing stored.
    implementation("com.webauthn4j:webauthn4j-core:0.32.0.RELEASE")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    // Scheduled jobs (docs/design/11-ledger-events-jobs.md section 4): one instance per run, locked through R2DBC.
    // JobRunner takes a LockProvider, so the core API is part of runtime's.
    api("net.javacrumbs.shedlock:shedlock-core:7.10.1")
    implementation("net.javacrumbs.shedlock:shedlock-provider-r2dbc:7.10.1")
    implementation("io.micrometer:context-propagation")
    // Observability (docs/design/13-observability-ops.md): Micrometer observations of requests, R2DBC statements and
    // the platform's own units of work, exported as OTLP metrics, traces and logs when an endpoint is configured.
    implementation("org.springframework.boot:spring-boot-starter-opentelemetry")
    implementation("io.r2dbc:r2dbc-proxy")
    implementation("io.opentelemetry.instrumentation:opentelemetry-logback-appender-1.0:2.21.0-alpha")
    // OpenAPI description of the web API; the frontend generates its types from it (docs/design/12-frontend.md).
    // 3.0.1 is the release built against Spring Boot 4.0.1. No UI: the document is served at /api/meta/openapi.
    implementation("org.springdoc:springdoc-openapi-starter-webflux-api:3.0.1")
    // SQL template headers: YAML, validated against a JSON Schema (docs/design/05-sql-template.md section 2).
    implementation("tools.jackson.dataformat:jackson-dataformat-yaml")
    implementation("com.networknt:json-schema-validator:3.0.0")
    // Report exports (docs/design/19-reports.md section 4): XLSX with numeric cells, PDF laid out by the platform.
    implementation("org.dhatim:fastexcel:0.20.2")
    implementation("org.apache.pdfbox:pdfbox:3.0.5")
    runtimeOnly("org.flywaydb:flyway-database-postgresql")
    // JDBC: Flyway, and the precompile check of SQL templates (reads server error positions).
    implementation("org.postgresql:postgresql")
    implementation("org.postgresql:r2dbc-postgresql")
    constraints {
        // Both drivers still ask for SCRAM 3.2 (GHSA-p9jg-fcr6-3mhf: silent downgrade from channel binding on servers with
        // Ed25519 certificates, fixed in 3.3). Drop when the Spring Boot BOM's drivers ask for 3.3 or later.
        api("com.ongres.scram:scram-client:3.4")
        api("com.ongres.scram:scram-common:3.4")
    }

    // Shared by the integration tests of runtime and app (docs/design/07-quality.md section 7).
    testFixturesApi("org.springframework.boot:spring-boot-starter-test")
    testFixturesApi("org.springframework.boot:spring-boot-starter-webflux-test")
    testFixturesApi("org.springframework.boot:spring-boot-starter-data-r2dbc-test")
    testFixturesApi("io.projectreactor:reactor-test")
    testFixturesApi("org.testcontainers:testcontainers-postgresql")
    testFixturesApi("org.testcontainers:testcontainers-junit-jupiter")
    testFixturesApi("org.postgresql:postgresql")
    // SealedColumnsHistory runs the migrations version by version (decision D58).
    testFixturesImplementation("org.flywaydb:flyway-core")
    testFixturesRuntimeOnly("org.flywaydb:flyway-database-postgresql")
    // Signs the ID tokens of the test identity provider (TestOidcProvider).
    testFixturesApi("com.nimbusds:nimbus-jose-jwt:10.10")
    // On the test classpath, blockhound-junit-platform installs BlockHound before any test runs.
    testFixturesApi("io.projectreactor.tools:blockhound:1.0.17.RELEASE")
    testFixturesRuntimeOnly("io.projectreactor.tools:blockhound-junit-platform:1.0.17.RELEASE")
    testFixturesRuntimeOnly("org.postgresql:r2dbc-postgresql")
    // Report export tests read the files back.
    testFixturesApi("org.dhatim:fastexcel-reader:0.20.2")
    testFixturesApi("org.apache.pdfbox:pdfbox:3.0.5")
    // Architecture rules shared with the applications' ArchitectureTest (PlatformArchRules, decision D38).
    testFixturesApi("com.tngtech.archunit:archunit:1.5.0")
    // Scenario replay (docs/design/07-quality.md section 3): scenario files are YAML.
    testFixturesImplementation("tools.jackson.dataformat:jackson-dataformat-yaml")
    // Tests of what the platform's observations are tagged with (TestObservationRegistry).
    testImplementation("io.micrometer:micrometer-observation-test")
    // TracingUnderBlockHoundTest drives the span exporter directly (version from the Spring Boot BOM).
    testImplementation("io.opentelemetry:opentelemetry-sdk-trace")
    // Property tests of the admission gates (decision D45).
    testImplementation("net.jqwik:jqwik:1.9.3")
}
