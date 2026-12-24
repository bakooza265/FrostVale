package com.novavault.plugin;

import com.novavault.core.MenuAnimation;
import net.kyori.adventure.text.Component;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.entity.Player;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.InventoryHolder;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.scheduler.BukkitTask;

import java.util.ArrayList;
import java.util.List;
import java.util.function.IntConsumer;

/**
 * EXPERIMENTAL animated menus (off unless experimental.animated-menus.enabled is true).
 * Opens a window with a reveal effect, then keeps recolouring its decoration panes. Only glass panes are ever recoloured,
 * and only while the player still has THIS window open; it stops by itself when the window closes, is replaced, or the player leaves.
 * While the reveal runs, clicks are ignored (see {@link Run#revealing()}), so nothing hidden can be clicked.
 */
final class MenuAnimator {
    private final NovaVaultPlugin plugin;

    MenuAnimator(NovaVaultPlugin plugin) { this.plugin = plugin; }

    /** A running animation of one window. */
    static final class Run {
        private volatile boolean revealing;
        private volatile boolean stopped;
        private BukkitTask task;
        boolean revealing() { return revealing; }
        void stop() { stopped = true; if (task != null) task.cancel(); }
    }

    /**
     * Opens {@code inv} for the player with the animation. {@code reveal} false = the window shows at once and only the idle animation runs.
     * {@code perFrame} (may be null) is called on every idle frame, for example to pulse the balance item.
     * The inventory must already hold its final content; the holder identifies the window.
     */
    Run open(Player p, Inventory inv, InventoryHolder holder, MenuAnimation a, boolean reveal, IntConsumer perFrame) {
        Run run = new Run();
        ItemStack[] full = inv.getContents().clone();
        List<List<Integer>> steps = reveal ? MenuAnimation.revealSteps(inv.getSize(), a.openEffect) : List.of();
        boolean hide = reveal && !"none".equals(a.openEffect);
        List<Integer> decor = new ArrayList<>();
        for (int i = 0; i < full.length; i++) if (isPane(full[i])) decor.add(i);
        if (hide) {
            for (int i = 0; i < full.length; i++) inv.setItem(i, pane(a.paneAt(0, i)));
            run.revealing = true;
        }
        p.openInventory(inv);
        if (!hide) {
            if (a.ticking()) startIdle(p, inv, holder, a, decor, perFrame, run);
            return run;
        }
        final int[] step = {0};
        run.task = Bukkit.getScheduler().runTaskTimer(plugin, () -> {
            if (run.stopped) return;
            if (!p.isOnline() || p.getOpenInventory().getTopInventory().getHolder() != holder) { run.stop(); return; }
            if (step[0] < steps.size()) {
                for (int s : steps.get(step[0])) if (s < full.length) inv.setItem(s, full[s]);
                step[0]++;
            }
            if (step[0] >= steps.size()) {
                for (int i = 0; i < full.length; i++) inv.setItem(i, full[i]);   // make sure everything is final
                run.revealing = false;
                run.task.cancel();
                if (a.ticking()) startIdle(p, inv, holder, a, decor, perFrame, run);
                else run.stopped = true;
            }
        }, 1L, a.openStepTicks);
        return run;
    }

    private void startIdle(Player p, Inventory inv, InventoryHolder holder, MenuAnimation a, List<Integer> decor, IntConsumer perFrame, Run run) {
        final int[] state = {0, 0};
        final long[] ticksRun = {0};
        run.task = Bukkit.getScheduler().runTaskTimer(plugin, () -> {
            if (run.stopped) return;
            if (!p.isOnline() || p.getOpenInventory().getTopInventory().getHolder() != holder) { run.stop(); return; }
            idleFrame(inv, a, decor, perFrame, state, ticksRun, run);
        }, a.idleTicks, a.idleTicks);
    }

    private void idleFrame(Inventory inv, MenuAnimation a, List<Integer> decor, IntConsumer perFrame, int[] state, long[] ticksRun, Run run) {
        ticksRun[0] += a.idleTicks;
        if (a.maxTicks() > 0 && ticksRun[0] > a.maxTicks()) { run.stop(); return; }
        int frame = ++state[1];
        if (a.idleActive()) {
            for (int slot : decor) {
                ItemStack cur = inv.getItem(slot);
                if (cur != null && !isPane(cur)) continue;   // never touch a real item
                inv.setItem(slot, pane(a.paneAt(frame, slot)));
            }
        }
        if (perFrame != null) perFrame.accept(frame);
    }

    static boolean isPane(ItemStack it) { return it != null && it.getType().name().endsWith("GLASS_PANE"); }

    static ItemStack pane(String material) {
        Material m = Material.matchMaterial(material);
        if (m == null || !m.name().endsWith("GLASS_PANE")) m = Material.GRAY_STAINED_GLASS_PANE;
        ItemStack it = new ItemStack(m);
        ItemMeta meta = it.getItemMeta();
        meta.displayName(Component.text(" "));
        it.setItemMeta(meta);
        return it;
    }
}
