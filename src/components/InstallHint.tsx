"use client";

import { useEffect, useState } from "react";

// Minimal shape of the beforeinstallprompt event (not in TS DOM lib)
interface BIPEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "smart-networking-install-dismissed";

/**
 * A quiet, dismissible banner suggesting the visitor install the app.
 * - Android/Chrome: uses the real beforeinstallprompt event → one-tap install.
 * - iOS Safari: shows a short "Share → Add to Home Screen" hint.
 * Never shows if already installed, or once dismissed.
 */
export default function InstallHint({ visible }: { visible: boolean }) {
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [iosSafari, setIosSafari] = useState(false);
  const [iosHintReady, setIosHintReady] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      /* Dismissal still works in memory. */
    }
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BIPEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    const { userAgent, platform, maxTouchPoints } = navigator;
    const isIOS = /iphone|ipad|ipod/i.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
    const isSafari = /safari/i.test(userAgent) && !/chrome|android|crios|fxios|edgios/i.test(userAgent);
    setIosSafari(isIOS && isSafari);

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!visible || !iosSafari || dismissed || installed || iosHintReady) return;
    const timer = window.setTimeout(() => setIosHintReady(true), 2500);
    return () => window.clearTimeout(timer);
  }, [visible, iosSafari, dismissed, installed, iosHintReady]);

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
  };

  const install = async () => {
    if (!deferred || installing) return;
    setInstalling(true);
    try {
      await deferred.prompt();
      await deferred.userChoice;
      dismiss();
    } catch {
      /* The browser may already have consumed the prompt. */
    } finally {
      setDeferred(null);
      setInstalling(false);
    }
  };

  if (!visible || dismissed || installed || (!iosHintReady && !deferred)) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-4">
      <div className="mx-auto flex w-full max-w-md items-center gap-3 rounded-xl border border-line bg-card px-4 py-3 shadow-[0_8px_24px_rgba(20,22,26,0.12)]">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-lanyard text-white">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5">
            <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
          </svg>
        </span>
        <p className="min-w-0 flex-1 text-sm leading-snug text-ink">
          {iosHintReady ? (
            <>
              In Safari, tap <span className="font-semibold">Share</span>, then{" "}
              <span className="font-semibold">Add to Home Screen</span>.
            </>
          ) : (
            <>Add Smart Networking to your home screen — works offline.</>
          )}
        </p>
        {!iosHintReady && deferred && (
          <button
            type="button"
            onClick={install}
            disabled={installing}
            className="shrink-0 rounded-lg bg-lanyard px-3 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            Install
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss installation hint"
          className="shrink-0 rounded-lg p-2 text-ink-soft hover:bg-paper"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>
    </div>
  );
}
