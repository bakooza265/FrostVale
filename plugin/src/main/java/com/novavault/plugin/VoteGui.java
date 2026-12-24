package com.novavault.plugin;

import com.novavault.core.Json;
import net.kyori.adventure.text.event.ClickEvent;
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
import java.util.List;
import java.util.Map;

/** /votegui: one item per vote site. Clicking one closes the window and prints a clickable link in chat. */
final class VoteGui implements Listener {
    private final NovaVaultPlugin plugin;
    private final Messages msg;

    VoteGui(NovaVaultPlugin plugin, Messages msg) { this.plugin = plugin; this.msg = msg; }

    private static final class Holder implements InventoryHolder {
        final List<String> urls = new ArrayList<>();
        final List<String> names = new ArrayList<>();
        Inventory inv;
        MenuAnimator.Run anim;
        @Override public @NotNull Inventory getInventory() { return inv; }
    }

    void open(Player p, Map<String, Object> info) {
        Holder h = new Holder();
        for (Map<String, Object> s : Json.objects(info, "sites")) {
            String url = Json.str(s, "url", "");
            if (!url.startsWith("https://") || h.urls.size() >= 45) continue;
            h.urls.add(url);
            h.names.add(Json.str(s, "serviceName", "?"));
        }
        com.novavault.core.MenuAnimation a = plugin.menuAnimation();
        boolean animated = a.enabled && a.vote;
        int rows = Math.max(1, Math.min(5, (h.urls.size() + 8) / 9));
        if (animated) rows++;   // one extra row at the bottom that carries the decoration
        h.inv = Bukkit.createInventory(h, rows * 9, Messages.rich(msg.raw("vote-gui-title", Map.of())));
        long tokens = Json.num(info, "tokens", 0), hours = Json.num(info, "cooldownHours", 24);
        for (int i = 0; i < h.urls.size(); i++) {
            ItemStack it = new ItemStack(Material.PAPER);
            ItemMeta meta = it.getItemMeta();
            meta.displayName(Messages.rich("&e" + Messages.escape(h.names.get(i))));
            meta.lore(List.of(
                    Messages.rich("&7Click to get the link"),
                    Messages.rich("&7Reward: &6" + tokens + " token(s) &7every &f" + hours + "h")));
            it.setItemMeta(meta);
            h.inv.setItem(i, it);
        }
        if (!animated) { p.openInventory(h.inv); return; }
        for (int i = (rows - 1) * 9; i < rows * 9; i++) h.inv.setItem(i, MenuAnimator.pane(com.novavault.core.MenuAnimation.basePane()));
        try {
            h.anim = plugin.animator().open(p, h.inv, h, a, true, null);
        } catch (RuntimeException e) {   // never stop /votegui from opening
            plugin.getLogger().warning("Animated menu failed, showing the normal menu: " + e);
            if (!p.getOpenInventory().getTopInventory().equals(h.inv)) p.openInventory(h.inv);
        }
    }

    @EventHandler
    public void onClick(InventoryClickEvent e) {
        if (!(e.getInventory().getHolder() instanceof Holder h)) return;
        e.setCancelled(true);
        if (!(e.getWhoClicked() instanceof Player p)) return;
        if (e.getClickedInventory() == null || e.getClickedInventory() != e.getView().getTopInventory()) return;
        if (h.anim != null && h.anim.revealing()) return;   // still appearing
        int slot = e.getSlot();
        if (slot < 0 || slot >= h.urls.size()) return;
        p.closeInventory();
        p.sendMessage(msg.line("vote-link", Map.of("site", h.names.get(slot))).clickEvent(ClickEvent.openUrl(h.urls.get(slot))));
    }

    @EventHandler
    public void onDrag(InventoryDragEvent e) {
        if (e.getInventory().getHolder() instanceof Holder) e.setCancelled(true);
    }
}
