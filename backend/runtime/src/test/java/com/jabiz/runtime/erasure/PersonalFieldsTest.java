package com.jabiz.runtime.erasure;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.MaskStyle;
import com.jabiz.query.custom.AdvancedQueryDefinition;
import com.jabiz.query.custom.PersonalColumns;
import com.jabiz.query.custom.ProjectedField;
import com.jabiz.entity.SemanticKind;
import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.entity.EntityDefinitionRegistry;
import com.jabiz.runtime.query.SqlTemplateRegistry;
import com.jabiz.runtime.security.SecurityEntities;
import com.jabiz.security.erasure.ErasedEntity;
import com.jabiz.security.erasure.PersonalDataEraser;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** {@link PersonalFields} and {@link PersonalColumnChecks}: values clients show and never keep (decision D85). */
class PersonalFieldsTest {

    static final EntityDefinition MEMBER = EntityDefinition.define("Member", eb -> {
        eb.physicalTable("member");
        eb.primaryKey("memberId");
        eb.field("memberId", f -> f.physicalColumn("member_id").immutable(true).required(true).generated(true)
            .asText(36));
        eb.field("userId", f -> f.physicalColumn("user_id").asText(36));
        eb.field("nickname", f -> f.physicalColumn("nickname").asText(50));
        eb.field("taxNumber", f -> f.physicalColumn("tax_number").asText(20).masked("member.tax", MaskStyle.TAX_ID));
        eb.field("apiToken", f -> f.physicalColumn("api_token").asText(64).sensitive());
        eb.field("level", f -> f.physicalColumn("level").asText(10));
    });

    private final EntityDefinitionRegistry entities = mock(EntityDefinitionRegistry.class);
    private final PersonalFields personal;

    PersonalFieldsTest() {
        when(entities.find("Member")).thenReturn(Optional.of(MEMBER));
        when(entities.find(SecurityEntities.USER)).thenReturn(Optional.empty());
        StaticListableBeanFactory beans = new StaticListableBeanFactory();
        beans.addBean("members", (PersonalDataEraser) () -> List.of(ErasedEntity.keep("Member", "userId",
            "nickname")));
        personal = new PersonalFields(entities, new PersonalDataErasers(beans.getBeanProvider(
            PersonalDataEraser.class)));
    }

    @Test
    void declaredSensitiveAndMaskedFieldsArePersonal() {
        assertThat(personal.personal("Member", "nickname")).isTrue();
        assertThat(personal.personal("Member", "taxNumber")).isTrue();
        assertThat(personal.personal("Member", "apiToken")).isTrue();
        assertThat(personal.personal("Member", "level")).isFalse();
        // The user's id stays when the account is erased (decision D62 item 4).
        assertThat(personal.personal("Member", "userId")).isFalse();
        assertThat(personal.personal(SecurityEntities.USER, "email")).isTrue();
        assertThat(personal.personal("Nowhere", "email")).isFalse();
        assertThat(personal.declared("Member")).containsExactly("nickname");
    }

    @Test
    void columnsAreDeclaredOrComeFromAPersonalField() {
        AdvancedQueryDefinition query = query(new PersonalColumns(List.of("Label")));
        assertThat(query.resultFields()).extracting(column -> personal.personal(query, column))
            .containsExactly(true, true, false, false, false);
        assertThat(personal.personal(query)).isTrue();
        AdvancedQueryDefinition plain = query(null);
        assertThat(plain.resultFields()).extracting(column -> personal.personal(plain, column))
            .containsExactly(true, false, false, false, false);
    }

    @Test
    void theChecksReportAWrongNoneAndAColumnNamedLikeAPersonalField() {
        SqlTemplateRegistry templates = mock(SqlTemplateRegistry.class);
        when(templates.all()).thenReturn(List.of(query(PersonalColumns.NONE)));
        assertThat(new PersonalColumnChecks(templates, personal).check())
            .extracting(CheckProblem::severity, CheckProblem::message)
            .containsExactly(
                org.assertj.core.groups.Tuple.tuple(CheckProblem.Severity.ERROR, "says personal: none, but column name"
                    + " comes from Member.nickname, whose values clients may not keep (decision D85): list it under"
                    + " personal"),
                org.assertj.core.groups.Tuple.tuple(CheckProblem.Severity.WARNING, "column NickName has the name of"
                    + " a personal field of Member but is not personal: take it from Member.nickname or list it"
                    + " under personal (decision D85)"),
                org.assertj.core.groups.Tuple.tuple(CheckProblem.Severity.WARNING, "column taxnumber has the name of"
                    + " a personal field of Member but is not personal: take it from Member.taxNumber or list it"
                    + " under personal (decision D85)"));
    }

    private static AdvancedQueryDefinition query(PersonalColumns declared) {
        return AdvancedQueryDefinition.define("members", qb -> qb
            .fromEntities("Member")
            .sqlTemplate("SELECT 1")
            .returns(ProjectedField.from("name", new SemanticKind.Text(50, false), "Member", "nickname"))
            .returns("label", new SemanticKind.Text(50, false))
            .returns("NickName", new SemanticKind.Text(50, false))
            .returns("taxnumber", new SemanticKind.Text(20, false))
            .returns(ProjectedField.from("level", new SemanticKind.Text(10, false), "Member", "level"))
            .personal(declared));
    }
}
