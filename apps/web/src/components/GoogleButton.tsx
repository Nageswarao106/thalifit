"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(cfg: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string; context?: string }): void;
          renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
        };
      };
    };
  }
}

/** Google Identity Services button. Only rendered when the backend has a client ID configured. */
export function GoogleButton({ clientId, onCredential, text = "continue_with", locale }: { clientId: string; onCredential: (idToken: string) => void; text?: string; locale: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;

  useEffect(() => {
    const render = () => {
      if (!window.google || !ref.current) return;
      window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => cb.current(r.credential), ux_mode: "popup" });
      ref.current.innerHTML = "";
      window.google.accounts.id.renderButton(ref.current, { theme: "outline", size: "large", width: 320, text, shape: "pill", locale });
    };
    if (window.google) return render();
    const existing = document.querySelector<HTMLScriptElement>("script[data-gis]");
    const s = existing ?? Object.assign(document.createElement("script"), { src: "https://accounts.google.com/gsi/client", async: true, defer: true });
    s.dataset.gis = "1";
    s.addEventListener("load", render);
    if (!existing) document.head.appendChild(s);
    return () => s.removeEventListener("load", render);
  }, [clientId, text, locale]);

  return <div ref={ref} className="flex min-h-[44px] justify-center" />;
}
