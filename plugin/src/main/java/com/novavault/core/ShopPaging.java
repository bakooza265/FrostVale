package com.novavault.core;

import java.util.List;

/** Page maths for the in-game shop windows (45 items per page, the bottom row holds the buttons). Pure logic, so it is tested. */
public final class ShopPaging {
    private ShopPaging() { }

    public static final int PER_PAGE = 45;

    public static int pageCount(int total) { return Math.max(1, (total + PER_PAGE - 1) / PER_PAGE); }

    /** A page number that always exists, even if the list shrank while the window was open. */
    public static int clamp(int page, int total) { return Math.max(0, Math.min(page, pageCount(total) - 1)); }

    public static <T> List<T> slice(List<T> all, int page) {
        int p = clamp(page, all.size());
        int from = Math.min(all.size(), p * PER_PAGE);
        return all.subList(from, Math.min(all.size(), from + PER_PAGE));
    }

    /** Index in the full list for a clicked slot (0-44) on a page, or -1 if that slot is empty. */
    public static int indexOf(int slot, int page, int total) {
        if (slot < 0 || slot >= PER_PAGE) return -1;
        int i = clamp(page, total) * PER_PAGE + slot;
        return i < total ? i : -1;
    }

    /** Only the main token can be checked here; event tokens are checked by the website when buying. */
    public static boolean unaffordable(Long balance, long price, boolean mainCurrency) {
        return mainCurrency && balance != null && price > balance;
    }
}
