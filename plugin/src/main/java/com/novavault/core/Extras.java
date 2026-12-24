package com.novavault.core;

import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * The optional extras (daily reward and paying players). This interface is always part of the plugin; the code behind it lives in
 * the package com.novavault.extras, which the "lite" build leaves out. {@link ExtrasLoader#load()} returns null in that case, and
 * every caller treats null as "this build does not have extras".
 */
public interface Extras {
    /** What the extras need from the platform they run on. */
    interface Env {
        ApiClient api();
        /** Message text: the server's own wording (messages.&lt;key&gt; in config.yml) or the given fallback, with {placeholders} filled in. */
        String message(String key, String fallback, Map<String, String> vars);
    }

    /** Claims today's reward. {@code reply} gets one chat line (with & colour codes), from any thread. */
    void daily(Env env, UUID player, Consumer<String> reply);

    /** /tokens pay &lt;player&gt; &lt;amount&gt; (args are what came after "pay"). */
    void pay(Env env, UUID player, String[] args, Consumer<String> reply);
}
