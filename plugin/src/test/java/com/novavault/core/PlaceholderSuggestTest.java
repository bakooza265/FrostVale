package com.novavault.core;

import java.util.List;

class PlaceholderSuggestTest {
    static final List<String> IDS = List.of("novavault", "tokens");

    void testCompletesAfterPapiParse() {
        List<String> r = PlaceholderSuggest.suggest("/papi parse me %novavault_ba", IDS, 3);
        Check.eq(List.of("%novavault_balance%", "%novavault_balance_formatted%"), r);
        Check.yes(PlaceholderSuggest.suggest("/papi parse me %tokens_top_2_n", IDS, 3).equals(List.of("%tokens_top_2_name%")), "short name + top place");
    }

    void testBothNamesAreOfferedForAShortStart() {
        List<String> r = PlaceholderSuggest.suggest("/papi parse me %novavault", IDS, 1);
        Check.yes(r.isEmpty(), "nothing until the name and _ are typed: " + r);
        Check.yes(r.size() <= PlaceholderSuggest.MAX, "capped");
    }

    void testEventPlaceholdersAreOffered() {
        List<String> r = PlaceholderSuggest.suggest("/papi parse me %novavault_event_hal", IDS, 3, List.of("halloween", "xmas"));
        Check.yes(r.contains("%novavault_event_halloween_balance%") && r.contains("%novavault_event_halloween_timeleft%") && r.contains("%novavault_event_halloween_top_1_name%"), "events: " + r);
        Check.yes(r.stream().noneMatch((x) -> x.contains("xmas")), "only the matching event");
    }

    void testIgnoresEverythingElse() {
        Check.yes(PlaceholderSuggest.suggest("/papi parse me ba", IDS, 3).isEmpty(), "no % typed");
        Check.yes(PlaceholderSuggest.suggest("/papi list %novavault_", IDS, 3).isEmpty(), "other subcommand");
        Check.yes(PlaceholderSuggest.suggest("/tokens admin %novavault_", IDS, 3).isEmpty(), "other command");
        Check.yes(PlaceholderSuggest.suggest("/papi parse %novavault_", IDS, 3).isEmpty(), "still typing the player name");
        Check.yes(PlaceholderSuggest.suggest("/papi parse me %other_", IDS, 3).isEmpty(), "other plugin's placeholders");
        Check.yes(PlaceholderSuggest.suggest(null, IDS, 3).isEmpty(), "null");
        Check.yes(PlaceholderSuggest.suggest("/papi parse me %novavault_", List.of(), 3).isEmpty(), "no identifiers");
    }

    void testUppercaseAndPrefixedCommandWork() {
        Check.yes(!PlaceholderSuggest.suggest("/PAPI PARSE me %NOVAVAULT_RANK", IDS, 3).isEmpty(), "case-insensitive");
        Check.yes(!PlaceholderSuggest.suggest("/placeholderapi:papi bcparse me %novavault_top_1_", IDS, 3).isEmpty(), "namespaced");
    }
}
