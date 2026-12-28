/**
 * TV mode (Amazon Fire TV / Fire Stick and other TV browsers). The page gets bigger text, big buttons and a very clear
 * focus frame so it can be used with a remote (arrow keys + OK), and the heavy animations are switched off because
 * a Fire Stick is slow. Automatic for Fire TV; a cookie ts_tv = on / off overrides it (Settings page).
 */
export type TvPref = "auto" | "on" | "off";
export const isTvUserAgent = (ua: string): boolean =>
  /\bAFT[A-Z0-9]{1,6}\b/.test(ua)                      // Amazon Fire TV / Fire Stick model names (AFTMM, AFTT, AFTSS, ...)
  || /\b(SMART-TV|SmartTV|Tizen|Web0S|WebOS|HbbTV|CrKey|BRAVIA|GoogleTV|Android TV)\b/i.test(ua);
export const tvPref = (cookie: string | undefined): TvPref => (cookie === "on" || cookie === "off" ? cookie : "auto");
export const tvOn = (pref: TvPref, ua: string): boolean => (pref === "on" ? true : pref === "off" ? false : isTvUserAgent(ua));
