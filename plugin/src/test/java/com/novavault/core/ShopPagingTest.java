package com.novavault.core;

import java.util.ArrayList;
import java.util.List;

class ShopPagingTest {
    void testPagesAndSlots() {
        Check.eq(1, ShopPaging.pageCount(0));
        Check.eq(1, ShopPaging.pageCount(45));
        Check.eq(2, ShopPaging.pageCount(46));
        List<Integer> all = new ArrayList<>();
        for (int i = 0; i < 100; i++) all.add(i);
        Check.eq(45, ShopPaging.slice(all, 0).size());
        Check.eq(10, ShopPaging.slice(all, 2).size());
        Check.eq(90, ShopPaging.slice(all, 2).get(0));
        Check.eq(90, ShopPaging.slice(all, 99).get(0));     // too-high page is pulled back to the last one
        Check.eq(0, ShopPaging.slice(all, -3).get(0));
        Check.eq(46, ShopPaging.indexOf(1, 1, 100));
        Check.eq(-1, ShopPaging.indexOf(10, 2, 100));       // page 3 only has 10 items: slot 10 is empty
        Check.eq(-1, ShopPaging.indexOf(45, 0, 100));       // bottom row is buttons, never items
        Check.eq(-1, ShopPaging.indexOf(0, 0, 0));
        Check.eq(0, ShopPaging.slice(List.of(), 0).size());
    }

    void testAffordCheck() {
        Check.yes(ShopPaging.unaffordable(5L, 6, true), "too expensive");
        Check.yes(!ShopPaging.unaffordable(6L, 6, true), "exactly enough");
        Check.yes(!ShopPaging.unaffordable(null, 6, true), "unknown balance is never blamed");
        Check.yes(!ShopPaging.unaffordable(0L, 6, false), "event tokens are checked by the website");
    }
}
