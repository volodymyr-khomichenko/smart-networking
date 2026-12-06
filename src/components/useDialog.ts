"use client";

import { useLayoutEffect, useRef } from "react";

export function useDialog() {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    (dialog.querySelector<HTMLElement>("[data-initial-focus]") ?? dialog).focus({ preventScroll: true });

    const viewport = window.visualViewport;
    const fitViewport = () => {
      if (!viewport || viewport.scale !== 1) return;
      dialog.style.setProperty("--viewport-top", `${viewport.offsetTop}px`);
      dialog.style.setProperty("--viewport-height", `${viewport.height}px`);
    };
    fitViewport();
    viewport?.addEventListener("resize", fitViewport);
    viewport?.addEventListener("scroll", fitViewport);

    const keepFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        "a[href], button, input, select, textarea, summary, [tabindex]"
      )).filter((element) => (
        element.tabIndex >= 0 &&
        !element.matches(":disabled") &&
        element.getClientRects().length > 0 &&
        (!element.closest("details:not([open])") || element.matches("summary"))
      ));
      const focused = document.activeElement;
      const edge = event.shiftKey ? focusable[0] : focusable.at(-1);
      if (!focusable.includes(focused as HTMLElement) || focused === edge) {
        event.preventDefault();
        (event.shiftKey ? focusable.at(-1) : focusable[0])?.focus();
      }
    };
    dialog.addEventListener("keydown", keepFocus);

    return () => {
      dialog.removeEventListener("keydown", keepFocus);
      viewport?.removeEventListener("resize", fitViewport);
      viewport?.removeEventListener("scroll", fitViewport);
      document.body.style.overflow = previousOverflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return ref;
}
