package com.novavault.plugin;

import com.novavault.core.ApiClient;
import com.novavault.core.ApiException;
import com.novavault.core.Json;
import com.novavault.core.PlayerInfo;
import com.novavault.core.ShopPaging;
import com.novavault.core.SyncService;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.TextDecoration;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryDragEvent;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.InventoryHolder;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.jetbrains.annotations.NotNull;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The in-game shop. The GUI only DISPLAYS what the website sends and asks the website to buy by product id.
 * Prices and commands are never decided here: the website reads the price from its own database.
 */
final class ShopGui implements Listener {
    private static final long CATALOG_TTL_MS = 30_000;

    private enum View { CATEGORIES, PRODUCTS, CONFIRM }

    private final NovaVaultPlugin plugin;
    private final SyncService sync;
    private final Messages msg;
    private volatile List<Map<String, Object>> catalog = List.of();
    private volatile long catalogAt = 0;

    ShopGui(NovaVaultPlugin plugin, SyncService sync, Messages msg) { this.plugin = plugin; this.sync = sync; this.msg = msg; }

    /** One per open window; it carries the state of that window, including the purchase idempotency key. */
    private final class Holder implements InventoryHolder {
        View view = View.CATEGORIES;
        Map<String, Object> category;
        Map<String, Object> product;
        int page;   // which page of categories or products this window shows (0 = first)
        String idempotencyKey;   // fixed when the confirm screen opens: a double click or retry can never buy twice
        boolean busy;
        MenuAnimator.Run anim;   // set only when animated menus (experimental) are on
        Inventory inv;
        @Override public @NotNull Inventory getInventory() { return inv; }
    }

    void open(Player p) {
        long now = System.currentTimeMillis();
        if (now - catalogAt < CATALOG_TTL_MS && !catalog.isEmpty()) { showCategories(p, new Holder(), true); return; }
        sync.api().post("shop", new LinkedHashMap<>()).whenComplete((d, err) -> plugin.sync(() -> {
            if (err != null) {
                ApiException e = ApiClient.unwrap(err);
                if (!catalog.isEmpty()) { showCategories(p, new Holder(), true); return; }   // stale list beats nothing; the site still validates
                p.sendMessage(msg.get(e.status() == 0 || e.status() >= 500 ? "api-down" : "error", Map.of("message", e.getMessage())));
                return;
            }
            catalog = Json.objects(d, "categories");
            catalogAt = System.currentTimeMillis();
            String closed = Json.str(d, "closed", "");
            if (!closed.isEmpty()) { catalogAt = 0; p.sendMessage(msg.get("shop-closed", Map.of("closed", closed, "message", Messages.plain(closed)))); return; }
            if (catalog.isEmpty()) { p.sendMessage(msg.get("shop-empty")); return; }
            showCategories(p, new Holder(), true);
        }));
    }

    // ------------------------------------------------------------------ screens
    /** The player's token balance as last seen from the website (null = unknown or not linked). Display only. */
    private Long balanceOf(Player p) {
        PlayerInfo info = sync.cache().get(p.getUniqueId());
        return info == null || !info.linked() ? null : info.balance();
    }

    private ItemStack filler() { return item("GRAY_STAINED_GLASS_PANE", "&r", List.of()); }

    private ItemStack balanceItem(Player p) { return balanceItem(p, "GOLD_INGOT"); }

    private ItemStack balanceItem(Player p, String material) {
        Long b = balanceOf(p);
        return item(material, b == null ? "&6Your tokens" : "&6Your tokens: &e" + b,
                b == null ? List.of("&7Link your account on the website", "&7to see your balance here.") : List.of("&7Prices are checked by the website."));
    }

    /** Bottom row of a 54-slot window: previous page, (back), balance, next page. */
    private void bottomRow(Inventory inv, Player p, Holder h, int total, boolean withBack) {
        for (int i = 45; i < 54; i++) inv.setItem(i, filler());
        int pages = ShopPaging.pageCount(total);
        if (h.page > 0) inv.setItem(45, item("ARROW", "&7Previous page", List.of("&8Page " + h.page + " of " + pages)));
        if (withBack) inv.setItem(47, item("BARRIER", "&7Back", List.of()));
        inv.setItem(49, balanceItem(p));
        if (h.page < pages - 1) inv.setItem(53, item("ARROW", "&7Next page", List.of("&8Page " + (h.page + 2) + " of " + pages)));
    }

    private void showCategories(Player p, Holder h, boolean reveal) {
        h.view = View.CATEGORIES;
        h.page = ShopPaging.clamp(h.page, catalog.size());
        h.inv = Bukkit.createInventory(h, 54, Messages.rich(msg.raw("shop-title", Map.of())));
        List<Map<String, Object>> shown = ShopPaging.slice(catalog, h.page);
        for (int i = 0; i < shown.size(); i++) {
            Map<String, Object> c = shown.get(i);
            List<String> lore = new ArrayList<>();
            String desc = Json.str(c, "description", "");
            if (!desc.isEmpty()) lore.add("&7" + desc);
            lore.add("&8" + Json.objects(c, "products").size() + " item(s)");
            h.inv.setItem(i, item(Json.str(c, "iconMaterial", "CHEST"), "&e" + Json.str(c, "name", "?"), lore));
        }
        bottomRow(h.inv, p, h, catalog.size(), false);
        openWindow(p, h, reveal);
    }

    private void showProducts(Player p, Holder h, Map<String, Object> category, boolean reveal) {
        h.view = View.PRODUCTS;
        h.category = category;
        List<Map<String, Object>> products = Json.objects(category, "products");
        h.page = ShopPaging.clamp(h.page, products.size());
        h.inv = Bukkit.createInventory(h, 54, Messages.rich("&8" + Json.str(category, "name", "Shop")));
        Long balance = balanceOf(p);
        List<Map<String, Object>> shown = ShopPaging.slice(products, h.page);
        for (int i = 0; i < shown.size(); i++) {
            Map<String, Object> pr = shown.get(i);
            List<String> lore = new ArrayList<>();
            String desc = Json.str(pr, "description", "");
            if (!desc.isEmpty()) lore.add("&7" + desc);
            lore.addAll(Json.strings(pr, "lore"));
            lore.add("");
            long price = Json.num(pr, "price", 0);
            String currency = Json.str(pr, "currency", "tokens");
            lore.add("&6Price: &e" + price + " " + currency);
            Object stock = pr.get("stockRemaining");
            if (stock instanceof Number n) lore.add("&7Left in stock: &f" + n.longValue());
            lore.add(ShopPaging.unaffordable(balance, price, "tokens".equals(currency)) ? "&cNot enough tokens yet" : "&aClick to buy");
            h.inv.setItem(i, item(Json.str(pr, "iconMaterial", "PAPER"), "&f" + Json.str(pr, "name", "?"), lore));
        }
        bottomRow(h.inv, p, h, products.size(), true);
        openWindow(p, h, reveal);
    }

    /** Opens the window. With experimental animated menus on, it reveals and recolours its decoration; otherwise it just opens (the normal path). */
    private void openWindow(Player p, Holder h, boolean reveal) {
        com.novavault.core.MenuAnimation a = plugin.menuAnimation();
        if (!a.enabled || !a.shop) { p.openInventory(h.inv); return; }
        try {
            h.anim = plugin.animator().open(p, h.inv, h, a, reveal, frame -> {
                if (a.balancePulse && h.inv.getItem(49) != null) h.inv.setItem(49, balanceItem(p, a.balanceMaterial(frame)));
            });
        } catch (RuntimeException e) {   // an animation problem must never stop the shop from opening
            plugin.getLogger().warning("Animated menu failed, showing the normal menu: " + e);
            if (!p.getOpenInventory().getTopInventory().equals(h.inv)) p.openInventory(h.inv);
        }
    }

    private void showConfirm(Player p, Holder h, Map<String, Object> product) {
        h.view = View.CONFIRM;
        h.product = product;
        h.idempotencyKey = "game-" + UUID.randomUUID();
        h.busy = false;
        h.inv = Bukkit.createInventory(h, 27, Messages.rich("&8Confirm purchase"));
        h.inv.setItem(11, item("LIME_WOOL", "&aConfirm", List.of("&7Spend &e" + Json.num(product, "price", 0) + " " + Json.str(product, "currency", "tokens"))));
        h.inv.setItem(13, item(Json.str(product, "iconMaterial", "PAPER"), "&f" + Json.str(product, "name", "?"),
                List.of("&7" + Json.str(product, "description", ""), "", "&6Price: &e" + Json.num(product, "price", 0) + " " + Json.str(product, "currency", "tokens"))));
        h.inv.setItem(15, item("RED_WOOL", "&cCancel", List.of()));
        p.openInventory(h.inv);
    }

    private void buy(Player p, Holder h) {
        if (h.busy) return;
        h.busy = true;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", p.getUniqueId().toString());
        body.put("productId", Json.str(h.product, "id", ""));
        body.put("idempotencyKey", h.idempotencyKey);
        String productName = Json.str(h.product, "name", "?");
        sync.api().post("purchase", body).whenComplete((d, err) -> plugin.sync(() -> {
            if (err != null) {
                ApiException e = ApiClient.unwrap(err);
                p.closeInventory();
                if ("ACCOUNT_NOT_LINKED".equals(e.code())) p.sendMessage(msg.get("shop-need-link", Map.of("site", plugin.siteUrl())));
                else if (e.status() == 0 || e.status() >= 500) p.sendMessage(msg.get("api-down"));
                else p.sendMessage(msg.get("error", Map.of("message", e.getMessage())));
                return;
            }
            long balance = Json.num(d, "balance", 0);
            sync.cache().setBalance(p.getUniqueId(), balance, System.currentTimeMillis());
            catalogAt = 0;   // stock changed
            p.closeInventory();
            if (Json.bool(d, "replayed", false)) { p.sendMessage(msg.get("shop-repeat")); return; }
            long eventBalance = Json.num(d, "eventBalance", -1);
            if (eventBalance >= 0) {   // paid with event tokens
                plugin.refreshEventNumbers();
                p.sendMessage(msg.get("shop-bought-event", Map.of("product", productName, "price", String.valueOf(Json.num(d, "price", 0)),
                        "currency", Json.str(d, "currency", "event tokens"), "balance", String.valueOf(eventBalance))));
            } else {
                p.sendMessage(msg.get("shop-bought", Map.of("product", productName,
                        "price", String.valueOf(Json.num(d, "price", 0)), "balance", String.valueOf(balance))));
            }
        }));
    }

    // ------------------------------------------------------------------ events
    @EventHandler
    public void onClick(InventoryClickEvent e) {
        if (!(e.getInventory().getHolder() instanceof Holder h)) return;
        e.setCancelled(true);   // nothing can ever be taken out of, or put into, the shop window
        if (!(e.getWhoClicked() instanceof Player p)) return;
        if (e.getClickedInventory() == null || e.getClickedInventory() != e.getView().getTopInventory()) return;
        if (h.anim != null && h.anim.revealing()) return;   // the window is still appearing: nothing can be clicked yet
        int slot = e.getSlot();
        switch (h.view) {
            case CATEGORIES -> {
                Holder n = new Holder();
                if (slot == 45 && h.page > 0) { n.page = h.page - 1; showCategories(p, n, false); }
                else if (slot == 53 && h.page < ShopPaging.pageCount(catalog.size()) - 1) { n.page = h.page + 1; showCategories(p, n, false); }
                else {
                    int i = ShopPaging.indexOf(slot, h.page, catalog.size());
                    if (i >= 0) showProducts(p, n, catalog.get(i), true);
                }
            }
            case PRODUCTS -> {
                List<Map<String, Object>> products = Json.objects(h.category, "products");
                Holder n = new Holder();
                n.category = h.category;
                if (slot == 47) showCategories(p, new Holder(), true);
                else if (slot == 45 && h.page > 0) { n.page = h.page - 1; showProducts(p, n, h.category, false); }
                else if (slot == 53 && h.page < ShopPaging.pageCount(products.size()) - 1) { n.page = h.page + 1; showProducts(p, n, h.category, false); }
                else {
                    int i = ShopPaging.indexOf(slot, h.page, products.size());
                    if (i >= 0) showConfirm(p, n, products.get(i));
                }
            }
            case CONFIRM -> {
                if (slot == 11) buy(p, h);
                else if (slot == 15) { if (!h.busy) p.closeInventory(); }
            }
        }
    }

    @EventHandler
    public void onDrag(InventoryDragEvent e) {
        if (e.getInventory().getHolder() instanceof Holder) e.setCancelled(true);
    }

    // ------------------------------------------------------------------ helpers
    private static ItemStack item(String material, String name, List<String> lore) {
        Material m = Material.matchMaterial(material);
        if (m == null || m.isAir() || !m.isItem()) m = Material.PAPER;
        ItemStack it = new ItemStack(m);
        ItemMeta meta = it.getItemMeta();
        meta.displayName(Messages.rich(name).decoration(TextDecoration.ITALIC, false));
        List<Component> l = new ArrayList<>();
        for (String s : lore) l.add(Messages.rich(s).decoration(TextDecoration.ITALIC, false));
        meta.lore(l);
        it.setItemMeta(meta);
        return it;
    }
}
