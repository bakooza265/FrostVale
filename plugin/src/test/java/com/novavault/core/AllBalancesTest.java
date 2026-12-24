package com.novavault.core;

import java.util.UUID;

class AllBalancesTest {
    private static final String A = "11111111-1111-1111-1111-111111111111", B = "22222222-2222-2222-2222-222222222222", C = "33333333-3333-3333-3333-333333333333";

    void testOfflinePlayersGetTheirNumbers() {
        AllBalances all = new AllBalances();
        all.load(Json.parseObject("{\"rows\":[{\"u\":\"" + A + "\",\"b\":42,\"e\":{\"Halloween\":7}},{\"u\":\"" + B + "\",\"b\":0,\"e\":{}},{\"u\":\"bad\",\"b\":5},{\"b\":1}]}"));
        Check.eq(2, all.size());
        Check.eq(42L, all.tokens(UUID.fromString(A)));
        Check.eq(0L, all.tokens(UUID.fromString(B)));
        Check.yes(all.tokens(UUID.fromString(C)) == null, "unknown player has no value");
        Check.eq(7L, all.event(UUID.fromString(A), "halloween"));
        Check.eq(0L, all.event(UUID.fromString(B), "halloween"));
        Check.yes(all.event(UUID.fromString(C), "halloween") == null, "unknown player has no event value");
    }

    void testAFailedOrEmptyLoadKeepsNothingBroken() {
        AllBalances all = new AllBalances();
        Check.yes(all.tokens(UUID.fromString(A)) == null, "empty at start");
        all.load(Json.parseObject("{}"));
        Check.eq(0, all.size());
    }
}
