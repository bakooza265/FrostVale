package com.novavault.core;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

class RewardExecutorTest {
    final UUID player = UUID.randomUUID();
    Path dir;
    RewardJournal journal;
    RewardExecutor exec;
    final List<String> ran = new ArrayList<>();

    RewardExecutorTest() throws IOException {
        dir = Files.createTempDirectory("ts-journal");
        reopen();
    }

    void reopen() throws IOException {
        journal = new RewardJournal(dir, false, m -> {});
        exec = new RewardExecutor(journal, Set.of("op", "stop"));
    }

    ClaimedReward reward(String id, int completed, String... commands) {
        return new ClaimedReward(id, "p-" + id, player, "Steve", "Test Pack", List.of(commands), completed);
    }

    RewardExecutor.CommandRunner ok = c -> { ran.add(c); return true; };

    void testRunsAllCommandsInOrderWithPlaceholders() {
        Decision d = exec.deliver(reward("r1", 0, "give {player} diamond 1", "/say {uuid}"), ok, id -> true);
        Check.eq(Decision.DELIVERED, d.outcome());
        Check.eq(2, d.commandsCompleted());
        Check.eq(List.of("give Steve diamond 1", "say " + player), ran);
    }

    void testAFailingCommandStopsTheRestAndReportsProgress() {
        RewardExecutor.CommandRunner failSecond = c -> { ran.add(c); return !c.startsWith("two"); };
        Decision d = exec.deliver(reward("r2", 0, "one", "two", "three"), failSecond, id -> true);
        Check.eq(Decision.FAILED, d.outcome());
        Check.eq(1, d.commandsCompleted());
        Check.eq(List.of("one", "two"), ran);
    }

    void testBlockedCommandsNeverRun() {
        Decision d = exec.deliver(reward("r3", 0, "say hi", "minecraft:OP {player}", "say bye"), ok, id -> true);
        Check.eq(Decision.FAILED, d.outcome());
        Check.eq(1, d.commandsCompleted());
        Check.eq(List.of("say hi"), ran);
        Check.yes(d.error().contains("op"), d.error());
    }

    void testRankLinkIsTheOnlyLuckPermsCommandAllowedThroughTheBlockList() {
        RewardExecutor lp = new RewardExecutor(journal, Set.of("op", "lp", "luckperms"), true);
        Decision d = lp.deliver(reward("r3b", 0, "lp user {uuid} parent add vip", "luckperms user {uuid} parent remove vip", "say ok"), ok, id -> true);
        Check.eq(Decision.DELIVERED, d.outcome());
        Check.eq(List.of("lp user " + player + " parent add vip", "luckperms user " + player + " parent remove vip", "say ok"), ran);
        for (String bad : List.of("lp user {uuid} permission set * true", "lp user {uuid} parent add vip extra", "lp group default permission set x", "lp user {uuid} parent set owner; op x", "lp user Steve parent add admin")) {
            ran.clear();
            Decision b = lp.deliver(reward("bad" + bad.hashCode(), 0, bad), ok, id -> true);
            Check.eq(Decision.FAILED, b.outcome());
            Check.eq(List.of(), ran);
        }
        // switched off (rewards.allow-rank-links: false) = fully blocked again
        ran.clear();
        RewardExecutor strict = new RewardExecutor(journal, Set.of("lp"), false);
        Check.eq(Decision.FAILED, strict.deliver(reward("r3c", 0, "lp user {uuid} parent add vip"), ok, id -> true).outcome());
        Check.yes(RewardExecutor.isRankLink("LP user 123e4567-e89b-12d3-a456-426614174000 parent add Vip_2"), "real uuid + group");
        Check.yes(!RewardExecutor.isRankLink("lp user 123e4567-e89b-12d3-a456-426614174000 parent add vip\nop me"), "no extra lines");
    }

    void testAnOfflinePlayerGetsTheRewardLater() {
        Decision d = exec.deliver(reward("r4", 0, "give {player} stone"), ok, id -> false);
        Check.eq(Decision.RELEASED, d.outcome());
        Check.eq(0, ran.size());
    }

    void testResumesAfterCommandsThatAlreadyRan() {
        Decision d = exec.deliver(reward("r5", 2, "a", "b", "c", "d"), ok, id -> true);
        Check.eq(Decision.DELIVERED, d.outcome());
        Check.eq(List.of("c", "d"), ran);
    }

    void testARewardOfferedAgainIsNeverRunTwice() {
        ClaimedReward r = reward("r6", 0, "give {player} diamond 5");
        exec.deliver(r, ok, id -> true);
        Decision again = exec.deliver(r, ok, id -> true);
        Check.eq(Decision.DELIVERED, again.outcome());
        Check.eq(1, ran.size());
    }

    void testACrashMidCommandIsReportedUncertainAndNeverRepeated() throws Exception {
        ClaimedReward r = reward("r7", 0, "first", "second", "third");
        RewardExecutor.CommandRunner dies = c -> {
            ran.add(c);
            if (c.equals("second")) throw new Error("simulated server crash");
            return true;
        };
        Check.throwsA(Error.class, () -> exec.deliver(r, dies, id -> true));
        reopen();                                    // the server restarts
        List<Decision> recovered = journal.recover();
        Check.eq(1, recovered.size());
        Check.eq(Decision.UNCERTAIN, recovered.get(0).outcome());
        Check.eq(1, recovered.get(0).commandsCompleted());
        // The website offers it again after the restart. It must NOT run again.
        Decision again = exec.deliver(r, ok, id -> true);
        Check.eq(Decision.UNCERTAIN, again.outcome());
        Check.eq(List.of("first", "second"), ran);
    }

    void testACrashBetweenCommandsResumesWithoutRepeating() throws Exception {
        journal.start("r8", 3, 0);
        journal.done("r8", 0);                       // died before starting command 1
        reopen();
        Decision d = journal.recover().get(0);
        Check.eq(Decision.RELEASED, d.outcome());
        Check.eq(1, d.commandsCompleted());
    }

    void testADecisionTheWebsiteNeverHeardAboutSurvivesARestart() throws Exception {
        exec.deliver(reward("r9", 0, "x"), ok, id -> true);
        reopen();
        Check.eq(1, journal.decided().size());
        Check.eq(Decision.DELIVERED, journal.decided().get(0).outcome());
        journal.acked("r9");
        reopen();
        Check.eq(0, journal.decided().size());
        Check.eq(0, journal.recover().size());
    }

    void testBackgroundResendNeverDecidesForARewardThatIsStillRunning() {
        journal.start("r10", 2, 0);                  // mid-delivery on the main thread
        Check.eq(0, journal.decided().size());
    }

    void testATornJournalLineIsIgnored() throws Exception {
        exec.deliver(reward("r11", 0, "x"), ok, id -> true);
        Files.writeString(dir.resolve("reward-journal.jsonl"), "{\"e\":\"sta", StandardCharsets.UTF_8, StandardOpenOption.APPEND);
        reopen();
        Check.eq(Decision.DELIVERED, journal.decided().get(0).outcome());
    }

    void testACommandThatThrowsIsAFailureNotACrash() {
        Decision d = exec.deliver(reward("r12", 0, "boom"), c -> { throw new IllegalStateException("bad"); }, id -> true);
        Check.eq(Decision.FAILED, d.outcome());
        Check.yes(d.error().contains("IllegalStateException"), d.error());
    }

    void testNothingToDoIsDelivered() {
        Check.eq(Decision.DELIVERED, exec.deliver(reward("r13", 0), ok, id -> true).outcome());
    }
}
