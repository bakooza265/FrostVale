"use client";
import { useEffect } from "react";

/** Deterrent only (see services/anti-inspect.ts). Works in Chrome/Edge/Opera/Brave, Firefox and Safari. */
export function AntiInspect() {
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.tv) return;   // TV browsers have no developer tools, and their window sizes would trigger the blur
    const editable = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName));
    const onMenu = (e: MouseEvent) => { if (!editable(e.target)) e.preventDefault(); };
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      const devtools = e.key === "F12"
        || (ctrl && e.shiftKey && ["i", "j", "c", "k", "e", "m"].includes(k))   // Chrome/Edge/Firefox panels, responsive mode
        || (e.metaKey && e.altKey && ["i", "j", "c", "u"].includes(k))          // Safari/Chrome on a Mac
        || (ctrl && !e.shiftKey && ["u", "s"].includes(k) && !e.altKey);         // view source, save page
      if (devtools) { e.preventDefault(); e.stopPropagation(); }
    };
    const onDrag = (e: DragEvent) => { if (e.target instanceof HTMLImageElement) e.preventDefault(); };
    // Docked developer tools shrink the page area compared to the whole window.
    const check = () => {
      const open = window.outerWidth - window.innerWidth > 200 || window.outerHeight - window.innerHeight > 260;
      if (open) root.setAttribute("data-inspect", "1"); else root.removeAttribute("data-inspect");
    };
    document.addEventListener("contextmenu", onMenu);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("dragstart", onDrag);
    window.addEventListener("resize", check);
    const timer = window.setInterval(check, 1000);
    check();
    return () => {
      document.removeEventListener("contextmenu", onMenu);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("dragstart", onDrag);
      window.removeEventListener("resize", check);
      window.clearInterval(timer);
      root.removeAttribute("data-inspect");
    };
  }, []);
  return null;
}
