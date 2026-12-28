"use client";
import { useEffect, useState } from "react";

/** Small round button that appears after scrolling down and takes you back to the top. */
export function BackToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 600);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return <button type="button" aria-label="Back to top" title="Back to top" className={`to-top${show ? " show" : ""}`} tabIndex={show ? 0 : -1} onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>↑</button>;
}
