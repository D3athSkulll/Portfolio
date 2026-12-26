/** Dismiss the pre-React boot loader defined in index.html. */
export function dismissBoot() {
  const el = document.getElementById("boot");
  if (!el || el.classList.contains("boot--done")) return;
  // the app may be up before its stylesheet; keep it covered until then
  const css = document.getElementById("app-css") as HTMLLinkElement | null;
  if (css && !css.sheet) {
    css.addEventListener("load", () => setTimeout(dismissBoot), { once: true });
    css.addEventListener("error", () => setTimeout(dismissBoot), { once: true });
    return;
  }
  el.classList.add("boot--done");
  setTimeout(() => el.remove(), 400);
}
