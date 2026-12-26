import { useEffect, useRef, useState } from "react";
import { useTheme } from "../theme";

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
  const look = useTheme().def.googleButton;
  const slot = useRef<HTMLDivElement>(null);
  const [google, setGoogle] = useState<GoogleId>();
  const done = useRef(onSignIn);
  done.current = onSignIn;

  useEffect(() => {
    let live = true;
    let id: GoogleId | undefined;
    loadGoogle().then(
      (loaded) => {
        if (!live) return;
        id = loaded;
        id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => done.current(readUser(r.credential)) });
        id.prompt();
        setGoogle(id);
      },
      () => {}, // blocked by the browser: other addresses still work
    );
    return () => {
      live = false;
      id?.cancel();
    };
  }, []);

  // Google draws the button in its own frame: only its presets reach inside, .t-google styles around it
  useEffect(() => {
    if (!google || !slot.current) return;
    slot.current.replaceChildren();
    google.renderButton(slot.current, { ...look, size: "large", text: "signin_with" });
  }, [google, look]);

  return (
    <div className="min-h-12">
      <div ref={slot} className={google ? "t-google" : undefined} />
    </div>
  );
}
