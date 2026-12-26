import { useEffect, useRef } from "react";

export interface GoogleUser {
  /** Google's signed proof of who this is; the server checks it. */
  credential: string;
  name: string;
  email: string;
}

interface GoogleId {
  initialize(o: { client_id: string; callback: (r: { credential: string }) => void }): void;
  renderButton(el: HTMLElement, o: Record<string, string>): void;
  prompt(): void;
  cancel(): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

/** Public, not a secret. Without it the form works as before, with no sign-in. */
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "";

let script: Promise<GoogleId> | undefined;
const loadGoogle = () =>
  (script ??= new Promise<GoogleId>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = "https://accounts.google.com/gsi/client";
    el.async = true;
    el.onload = () => (window.google ? resolve(window.google.accounts.id) : reject(new Error("blocked")));
    el.onerror = () => {
      script = undefined;
      reject(new Error("blocked"));
    };
    document.head.append(el);
  }));

function readUser(credential: string): GoogleUser {
  const part = credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(part), (c) => c.charCodeAt(0));
  const claims = JSON.parse(new TextDecoder().decode(bytes));
  return { credential, name: claims.name ?? "", email: claims.email ?? "" };
}

/** Google's own button, plus its pop-up offering the account signed in on this browser. */
export function GoogleSignIn({ onSignIn }: { onSignIn: (user: GoogleUser) => void }) {
  const slot = useRef<HTMLDivElement>(null);
  const done = useRef(onSignIn);
  done.current = onSignIn;

  useEffect(() => {
    let live = true;
    let id: GoogleId | undefined;
    loadGoogle().then(
      (google) => {
        if (!live || !slot.current) return;
        id = google;
        id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => done.current(readUser(r.credential)) });
        id.renderButton(slot.current, { size: "medium", text: "signin_with" });
        id.prompt();
      },
      () => {}, // blocked by the browser: other addresses still work
    );
    return () => {
      live = false;
      id?.cancel();
    };
  }, []);

  return <div ref={slot} className="min-h-8 [color-scheme:light]" />;
}
