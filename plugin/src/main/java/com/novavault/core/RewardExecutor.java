package com.novavault.core;

import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;

/**
 * Runs a reward's commands, with the journal guaranteeing nothing runs twice. Must be called
 * on the server's main thread (commands touch the game); everything else stays off it.
 */
public final class RewardExecutor {
    /** Runs one console command; false means it failed. */
    public interface CommandRunner {
        boolean run(String command);
    }

    private final RewardJournal journal;
    private final Set<String> blocked;
    private final boolean allowRankLinks;

    public RewardExecutor(RewardJournal journal, Set<String> blockedCommands) { this(journal, blockedCommands, false); }

    public RewardExecutor(RewardJournal journal, Set<String> blockedCommands, boolean allowRankLinks) {
        this.journal = journal;
        this.blocked = blockedCommands;
        this.allowRankLinks = allowRankLinks;
    }

    public Decision deliver(ClaimedReward r, CommandRunner runner, Predicate<UUID> isOnline) {
        // Seen before (the website offered it again after a lost response): never re-run.
        RewardJournal.State existing = journal.state(r.rewardId());
        if (existing != null) return journal.derive(existing);

        int total = r.commands().size();
        int from = Math.max(0, Math.min(r.commandsCompleted(), total));

        if (from < total && !isOnline.test(r.mcUuid())) {
            return journal.decide(r.rewardId(), total, Decision.RELEASED, from, null); // back to the queue
        }
        for (int i = from; i < total; i++) {
            String raw = r.commands().get(i);
            String command = prepare(raw, r);
            String name = firstWord(command);
            if (blocked.contains(name) && !(allowRankLinks && isRankLink(command))) {
                return journal.decide(r.rewardId(), total, Decision.FAILED, i,
                        "Blocked by rewards.blocked-commands: " + name);
            }
            journal.start(r.rewardId(), total, i);
            boolean ok;
            String error = null;
            try {
                ok = runner.run(command);
            } catch (RuntimeException e) {
                ok = false;
                error = "Command threw " + e.getClass().getSimpleName() + ": " + e.getMessage();
            }
            if (!ok) {
                return journal.decide(r.rewardId(), total, Decision.FAILED, i,
                        error != null ? error : "Command failed or is unknown: " + name);
            }
            journal.done(r.rewardId(), i);
        }
        return journal.decide(r.rewardId(), total, Decision.DELIVERED, total, null);
    }

    static String prepare(String command, ClaimedReward r) {
        String c = command.strip();
        if (c.startsWith("/")) c = c.substring(1);
        return c.replace("{player}", r.username()).replace("{uuid}", r.mcUuid().toString());
    }

    public static boolean isBlockedCommand(Set<String> blocked, String command) {
        return blocked.contains(firstWord(command));
    }

    private static final java.util.regex.Pattern RANK_LINK = java.util.regex.Pattern.compile(
            "(?i)(?:lp|luckperms) user (?:\\{uuid\\}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}) parent (?:add|remove) [A-Za-z0-9_.-]{1,64}");

    /** Exactly the LuckPerms command a rank link runs: "lp user <uuid> parent add|remove <group>". Nothing else (no permissions, no other parents syntax, no extra words). */
    public static boolean isRankLink(String command) {
        return RANK_LINK.matcher(command.strip()).matches();
    }

    /** Blocked for a rank/admin command run, taking the rank-link exception into account. */
    public static boolean isBlockedCommand(Set<String> blocked, boolean allowRankLinks, String command) {
        return isBlockedCommand(blocked, command) && !(allowRankLinks && isRankLink(command));
    }

    static String firstWord(String command) {
        String w = command.strip().split("\\s+", 2)[0].toLowerCase(Locale.ROOT);
        int colon = w.indexOf(':');
        return colon >= 0 ? w.substring(colon + 1) : w; // minecraft:op -> op
    }
}
