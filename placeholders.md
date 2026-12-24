# NovaVault placeholders

Needs PlaceholderAPI. All of these work as `%novavault_...%` and also with the short names set in `config.yml` > `placeholders.aliases`
(default: `nv`, `ts`, `tokens`, `tokenstore`, `novav`). So `%nv_balance%`, `%ts_balance%`, `%tokens_balance%` etc. are all the same.

Values come from the plugin's memory, so they never slow the server down by calling the website.

## The player

| Placeholder | Gives |
|---|---|
| `%novavault_balance%` | Tokens, plain number (good for leaderboard plugins like AJLeaderboards) |
| `%novavault_tokens%` | Same as balance |
| `%novavault_tokens_top%` | Same as balance |
| `%novavault_balance_formatted%` | Tokens with commas, e.g. 1,234 |
| `%novavault_playtime%` | Total playtime, e.g. 12h 5m |
| `%novavault_rank%` | Highest rank, plain text |
| `%novavault_linked%` | `yes` / `no`: is this player linked to a website account (from the cache, safe for TAB) |
| `%novavault_linked_tag%` | Your `integrations.linked-tag` / `unlinked-tag` text from config.yml |
| `%novavault_rank_plain%` | Highest rank without colours (for TAB name tags) |
| `%novavault_rank_colored%` | Highest rank with its colours, gradient and animation |

Rank data refreshes when the player joins. A player the plugin does not know gives an empty text (not 0), so leaderboards don't record a fake zero.

## Top token holders

`%novavault_top_<place>[_<period>][_<field>]%`

- **place:** 1 to 25
- **period** (optional, default `alltime`): `minutely`, `hourly`, `daily`, `weekly`, `monthly`, `yearly`, `alltime`
- **field** (optional, default `name`): `name`, `balance` (or `value`), `skin` (skin texture, empty if unknown)

Examples: `%novavault_top_1_name%`, `%novavault_top_1_balance%`, `%nv_top_3_weekly%`, `%nv_top_3_weekly_balance%`, `%tokens_top_1_skin%`

Empty places show `placeholders.top-empty-name` (default `-`) and `placeholders.top-empty-balance` (default `0`).

## Events

`%novavault_event_<id>_<field>%` — `<id>` is the event's short name (lowercase letters, numbers, `_`, `-`).

| Field | Gives |
|---|---|
| `balance` (or `tokens`, `top`) | The player's own event tokens |
| `tokenname` | Name of the event's token |
| `name` | Event name |
| `active` | Whether the event is running |
| `timeleft` | Time left |
| `top_<n>_name` | Name of place n |
| `top_<n>_balance` (or `_value`) | Event tokens of place n |
