package com.novavault.plugin;

import com.novavault.core.ApiClient;
import com.novavault.core.ApiException;
import com.novavault.core.Json;
import com.novavault.core.SyncService;
import net.kyori.adventure.text.Component;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.persistence.PersistentDataType;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Time-limited events: /redeem, /tokens events, the admin commands (/tokens admin event ...) and the paper voucher item
 * (right-click to redeem). The website decides everything (codes, dates, balances); this class only asks.
 */
final class EventCommands implements CommandExecutor, Listener {
    private static final Pattern CODE = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9_-]{2,39}$");
    private final NovaVaultPlugin plugin;
    private final SyncService sync;
    private final Messages msg;
    private final Celebration celebration;
    private final NamespacedKey voucherKey;
    private final Set<UUID> redeeming = ConcurrentHashMap.newKeySet();

    EventCommands(NovaVaultPlugin plugin, SyncService sync, Messages msg, Celebration celebration) {
        this.plugin = plugin; this.sync = sync; this.msg = msg; this.celebration = celebration;
        this.voucherKey = new NamespacedKey(plugin, "voucher");
    }

    // ------------------------------------------------------------------ /redeem <code>
    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof Player p)) { sender.sendMessage(msg.get("players-only")); return true; }
        if (!plugin.has(p, "redeem")) { sender.sendMessage(msg.get("no-permission")); return true; }
        if (args.length != 1 || !CODE.matcher(args[0]).matches()) { sender.sendMessage(msg.get("redeem-usage")); return true; }
        redeem(p, args[0], null);
        return true;
    }

    /** Asks the website to turn the code into event tokens. If it came from a paper item, one item is used up on success. */
    private void redeem(Player p, String code, ItemStack fromItem) {
        if (!redeeming.add(p.getUniqueId())) return;   // one at a time per player
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", p.getUniqueId().toString());
        body.put("code", code.toUpperCase(Locale.ROOT));
        sync.api().post("redeem", body).whenComplete((d, err) -> plugin.sync(() -> {
            redeeming.remove(p.getUniqueId());
            if (err != null) {
                ApiException e = ApiClient.unwrap(err);
                p.sendMessage(msg.get(e.status() == 0 || e.status() >= 500 ? "api-down" : "error", Map.of("message", e.getMessage())));
                return;
            }
            if (fromItem != null && fromItem.getAmount() > 0) fromItem.setAmount(fromItem.getAmount() - 1);
            boolean mainCurrency = Json.str(d, "eventName", "").isEmpty();
            p.sendMessage(msg.get(mainCurrency ? "redeemed-main" : "redeemed", Map.of("tokens", String.valueOf(Json.num(d, "tokens", 0)), "token-name", Json.str(d, "tokenName", "event tokens"),
                    "balance", String.valueOf(Json.num(d, "balance", 0)), "event", Json.str(d, "eventName", "event"))));
            celebration.fire(p, "firework-on-redeem");
            plugin.refreshEventNumbers();
        }));
    }

    // ------------------------------------------------------------------ /tokens events
    void list(CommandSender sender) {
        if (!(sender instanceof Player p)) { sender.sendMessage(msg.get("players-only")); return; }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", p.getUniqueId().toString());
        sync.api().post("events", body).whenComplete((d, err) -> plugin.sync(() -> {
            if (err != null) { sender.sendMessage(msg.get("api-down")); return; }
            List<Map<String, Object>> events = Json.objects(d, "events");
            if (events.isEmpty()) { sender.sendMessage(msg.get("events-none")); return; }
            sender.sendMessage(msg.get("events-header"));
            for (Map<String, Object> e : events) {
                sender.sendMessage(msg.line("events-line", Map.of("name", Json.str(e, "name", "?"), "token-name", Json.str(e, "tokenName", "tokens"),
                        "balance", String.valueOf(Json.num(e, "balance", 0)),
                        "status", Json.bool(e, "active", false) ? "live until " + Json.str(e, "endsAt", "?").replace("T", " ").replaceAll(":\\d\\d\\.\\d+Z$", " UTC") : "starts " + Json.str(e, "startsAt", "?").substring(0, Math.min(10, Json.str(e, "startsAt", "?").length())))));
            }
        }));
    }

    // ------------------------------------------------------------------ the paper voucher item
    private ItemStack voucherItem(String code, String eventSlug, long tokens) {
        ItemStack it = new ItemStack(Material.PAPER);
        ItemMeta meta = it.getItemMeta();
        String nice = eventSlug.isEmpty() ? "Event" : Character.toUpperCase(eventSlug.charAt(0)) + eventSlug.substring(1);
        meta.displayName(Messages.rich("&6&l" + Messages.escape(nice) + " Voucher"));
        meta.lore(List.of(Messages.rich("&7Worth &e" + tokens + " &7event token(s)"), Messages.rich("&eRight-click to redeem")));
        meta.getPersistentDataContainer().set(voucherKey, PersistentDataType.STRING, code);
        it.setItemMeta(meta);
        return it;
    }

    @EventHandler
    public void use(PlayerInteractEvent e) {
        if (e.getHand() != EquipmentSlot.HAND || !e.getAction().isRightClick()) return;
        ItemStack it = e.getItem();
        if (it == null || it.getType() != Material.PAPER || !it.hasItemMeta()) return;
        String code = it.getItemMeta().getPersistentDataContainer().get(voucherKey, PersistentDataType.STRING);
        if (code == null || !CODE.matcher(code).matches()) return;
        e.setCancelled(true);
        Player p = e.getPlayer();
        if (!plugin.has(p, "redeem")) { p.sendMessage(msg.get("no-permission")); return; }
        redeem(p, code, it);
    }

    // ------------------------------------------------------------------ /tokens admin event ...
    private void call(CommandSender sender, Map<String, Object> body, java.util.function.Consumer<Map<String, Object>> ok) {
        body.put("actorName", sender.getName());
        sync.api().post("event", body).whenComplete((d, err) -> plugin.sync(() -> {
            if (err != null) {
                ApiException e = ApiClient.unwrap(err);
                sender.sendMessage(msg.get(e.status() == 0 || e.status() >= 500 ? "api-down" : "error", Map.of("message", e.getMessage())));
                return;
            }
            ok.accept(d);
        }));
    }

    private void say(CommandSender s, String text) { s.sendMessage(msg.get("rank-done", Map.of("text", text))); }

    /** args: [0]=admin [1]=event [2]=action ... */
    void admin(CommandSender sender, String[] args) {
        if (!plugin.has(sender, "admin-event")) { sender.sendMessage(msg.get("no-permission")); return; }
        String act = args.length < 3 ? "" : args[2].toLowerCase(Locale.ROOT);
        Map<String, Object> b = new LinkedHashMap<>();
        switch (act) {
            case "list" -> {
                b.put("action", "list");
                call(sender, b, d -> {
                    List<Map<String, Object>> evs = Json.objects(d, "events");
                    if (evs.isEmpty()) { say(sender, "No events yet. Create one: /tokens admin event create halloween 2026-10-25 2026-11-02 Pumpkin Tokens"); return; }
                    for (Map<String, Object> e : evs) say(sender, Json.str(e, "slug", "?") + " [" + Json.str(e, "status", "?") + "] " + Json.str(e, "tokenName", "") + ", "
                            + Json.str(e, "startsAt", "?") + " to " + Json.str(e, "endsAt", "?") + ", " + Json.num(e, "products", 0) + " item(s), " + Json.num(e, "vouchersLeft", 0) + " voucher(s) left");
                });
            }
            case "create" -> {
                // create <id> <start> <end> [token name...]   dates like 2026-10-25 (UTC); the end date lasts the whole day
                if (args.length < 5) { sender.sendMessage(msg.get("admin-usage")); return; }
                b.put("action", "create"); b.put("slug", args[3]); b.put("startsAt", args[4]);
                b.put("endsAt", args.length > 5 ? args[5] : "");
                if (args.length > 6) b.put("tokenName", String.join(" ", Arrays.copyOfRange(args, 6, args.length)));
                b.put("name", Character.toUpperCase(args[3].charAt(0)) + args[3].substring(1));
                call(sender, b, d -> say(sender, "Event '" + Json.str(d, "slug", args[3]) + "' created: " + Json.str(d, "startsAt", "?") + " to " + Json.str(d, "endsAt", "?")
                        + ". Its tokens are called '" + Json.str(d, "tokenName", "?") + "'. Make shop items belong to it (Admin > Shop > Event id) and hand out vouchers: /tokens admin event voucher " + args[3] + " 10 5"));
            }
            case "enable", "disable", "delete" -> {
                if (args.length != 4) { sender.sendMessage(msg.get("admin-usage")); return; }
                b.put("action", act); b.put("slug", args[3]);
                call(sender, b, d -> say(sender, "Event '" + args[3] + "': " + act + " done."));
            }
            case "voucher" -> {
                // voucher <id> <count> <tokens each>
                int count, tokens;
                try { count = Integer.parseInt(args[4]); tokens = Integer.parseInt(args[5]); } catch (RuntimeException e) { sender.sendMessage(msg.get("admin-usage")); return; }
                if (args.length != 6) { sender.sendMessage(msg.get("admin-usage")); return; }
                b.put("action", "voucher"); b.put("slug", args[3]); b.put("count", count); b.put("tokens", tokens);
                call(sender, b, d -> {
                    List<String> codes = Json.strings(d, "codes");
                    for (String c : codes) plugin.getLogger().info("Voucher (" + args[3] + ", " + tokens + " token(s)): " + c);
                    say(sender, "Made " + codes.size() + " code(s) worth " + tokens + " each. They are also in the console log and on the website (Admin > Events).");
                    for (String c : codes.subList(0, Math.min(10, codes.size()))) say(sender, c);
                    if (codes.size() > 10) say(sender, "... and " + (codes.size() - 10) + " more.");
                });
            }
            case "give" -> {
                // give <id> <player> <amount>
                int amount;
                try { amount = Integer.parseInt(args[5]); } catch (RuntimeException e) { sender.sendMessage(msg.get("admin-usage")); return; }
                b.put("action", "give"); b.put("slug", args[3]); b.put("username", args[4]); b.put("amount", amount);
                call(sender, b, d -> say(sender, Json.str(d, "username", args[4]) + " now has " + Json.num(d, "balance", 0) + " " + Json.str(d, "tokenName", "event tokens") + "."));
            }
            case "item" -> {
                // item <id> <player> [tokens]  : makes one voucher and puts it in the player's inventory as a paper item
                if (args.length < 5 || args.length > 6) { sender.sendMessage(msg.get("admin-usage")); return; }
                Player target = Bukkit.getPlayerExact(args[4]);
                if (target == null) { sender.sendMessage(msg.get("error", Map.of("message", "That player is not online"))); return; }
                int tokens;
                try { tokens = args.length == 6 ? Integer.parseInt(args[5]) : 1; } catch (NumberFormatException e) { sender.sendMessage(msg.get("admin-usage")); return; }
                final int worth = tokens;
                b.put("action", "voucher"); b.put("slug", args[3]); b.put("count", 1); b.put("tokens", worth);
                call(sender, b, d -> {
                    List<String> codes = Json.strings(d, "codes");
                    if (codes.isEmpty() || !target.isOnline()) { say(sender, "Made the code, but the player went offline: " + String.join(", ", codes)); return; }
                    var left = target.getInventory().addItem(voucherItem(codes.get(0), args[3], worth));
                    if (!left.isEmpty()) target.getWorld().dropItem(target.getLocation(), voucherItem(codes.get(0), args[3], worth));
                    say(sender, "Gave " + target.getName() + " a " + args[3] + " voucher worth " + worth + " (code " + codes.get(0) + ").");
                });
            }
            default -> sender.sendMessage(msg.get("admin-usage"));
        }
    }

    List<String> complete(String[] args) {
        List<String> out = new ArrayList<>();
        if (args.length == 3) out.addAll(List.of("create", "list", "enable", "disable", "delete", "voucher", "give", "item"));
        else if (args.length == 5 && (args[2].equalsIgnoreCase("give") || args[2].equalsIgnoreCase("item"))) for (Player p : Bukkit.getOnlinePlayers()) out.add(p.getName());
        return out;
    }
}
