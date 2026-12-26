import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "./theme";
import App from "./App";
import { dismissBoot } from "./boot";
import "./index.css";

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // weak connections drop requests, so try again; a missing page (4xx) stays missing
      retry: (failed, error) => failed < 3 && !/→ 4\d\d$/.test(error.message),
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);

// Layout dismisses the boot loader as soon as the page frame is up; this is the
// safety fallback in case that never happens.
setTimeout(dismissBoot, 6000);
