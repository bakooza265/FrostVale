package com.novavault.extras;

import com.novavault.core.ApiClient;
import com.novavault.core.ApiException;
import com.novavault.core.Extras;
import com.novavault.core.Json;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.regex.Pattern;

/** /daily and /tokens pay. The website decides everything (amounts, streaks, limits); this only asks and shows the answer. */
public final class ExtrasImpl implements Extras {
    private static final Pattern NAME = Pattern.compile("^[A-Za-z0-9_]{3,16}$");

    private static String hms(long seconds) { long h = seconds / 3600, m = (seconds % 3600) / 60; return h > 0 ? h + "h " + m + "m" : Math.max(1, m) + "m"; }

    private static String fail(Env env, Throwable err) {
        ApiException e = ApiClient.unwrap(err);
        if (e.status() == 0 || e.status() >= 500) return env.message("api-down", "&cThe token service is not reachable right now. Please try again in a moment.", Map.of());
        return env.message("error", "&c{message}", Map.of("message", String.valueOf(e.getMessage())));
    }

    @Override public void daily(Env env, UUID player, Consumer<String> reply) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mcUuid", player.toString());
        env.api().post("daily", body).whenComplete((d, err) -> {
            if (err != null) { reply.accept(fail(env, err)); return; }
            boolean claimed = Json.bool(d, "claimed", false);
            Map<String, String> v = Map.of("reward", String.valueOf(Json.num(d, "reward", 0)), "streak", String.valueOf(Json.num(d, "streak", 1)),
                    "balance", String.valueOf(Json.num(d, "balance", 0)), "time", hms(Json.num(d, "nextInSeconds", 0)));
            reply.accept(claimed
                    ? env.message("daily-claimed", "&aDaily reward: +&e{reward} &atoken(s)! Streak: &e{streak} &aday(s). Balance: &e{balance}", v)
                    : env.message("daily-again", "&7You already claimed today. Come back in &f{time}&7 (streak: {streak}).", v));
        });
    }

    @Override public void pay(Env env, UUID player, String[] args, Consumer<String> reply) {
        long amount = -1;
        if (args.length == 2 && NAME.matcher(args[0]).matches() && args[1].matches("^[0-9]{1,10}$")) amount = Long.parseLong(args[1]);
        if (amount < 1 || amount > 1_000_000_000L) { reply.accept(env.message("pay-usage", "&cUsage: /tokens pay <player> <amount>", Map.of())); return; }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("fromUuid", player.toString());
        body.put("toUsername", args[0]);
        body.put("amount", amount);
        body.put("idempotencyKey", "pay-" + UUID.randomUUID());
        env.api().post("pay", body).whenComplete((d, err) -> {
            if (err != null) { reply.accept(fail(env, err)); return; }
            Map<String, String> v = Map.of("player", Json.str(d, "toName", args[0]), "sent", String.valueOf(Json.num(d, "sent", 0)), "received", String.valueOf(Json.num(d, "received", 0)),
                    "fee", String.valueOf(Json.num(d, "fee", 0)), "balance", String.valueOf(Json.num(d, "balance", 0)));
            reply.accept(env.message("pay-done", "&aYou paid &f{player} &e{sent}&a token(s) (they got &e{received}&a). Balance: &e{balance}", v));
        });
    }
}
