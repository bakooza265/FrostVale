"use client";
import { useEffect, useState } from "react";

/** Only rendered on the pages the owner listed, and never for admins. Shows a message while an ad blocker hides a bait element. */
export function AdblockWall() {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const bait = document.createElement("div");
    bait.className = "adsbox ad-banner ad-placement adsbygoogle pub_300x250 text-ad textAd banner_ad";
    bait.setAttribute("aria-hidden", "true");
    bait.style.cssText = "position:absolute;left:-9999px;top:0;width:300px;height:250px;pointer-events:none;";
    bait.innerHTML = "&nbsp;";
    document.body.appendChild(bait);
    const check = () => {
      const cs = window.getComputedStyle(bait);
      setBlocked(!bait.isConnected || bait.offsetHeight === 0 || bait.offsetParent === null && cs.position !== "fixed" && cs.position !== "absolute" || cs.display === "none" || cs.visibility === "hidden");
    };
    const first = window.setTimeout(check, 400);
    const timer = window.setInterval(check, 2000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); bait.remove(); };
  }, []);
  if (!blocked) return null;
  return (
    <div role="alertdialog" aria-modal="true" aria-label="Ad blocker detected" style={{ position: "fixed", inset: 0, zIndex: 9998, display: "grid", placeItems: "center", background: "rgba(0,0,0,.86)", padding: "1.5rem" }}>
      <div className="card max-w-md space-y-3 text-center">
        <h2 className="text-lg font-bold">Please turn off your ad blocker</h2>
        <p className="text-sm text-zinc-400">This page is supported by ads. Turn your ad blocker off for this site and the page will unlock by itself in a moment.</p>
      </div>
    </div>
  );
}
