import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// The old Replit server is gone, so /api/ai/* has nothing to talk to.
// Until the Providers phase (own API keys) is built, answer with a clear message
// instead of a confusing network error.
const nativeFetch = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
  if (/\/api\/ai\//.test(url)) {
    return Promise.resolve(
      new Response("AI abhi connected nahi hai. Settings > Providers (API key) agle phase mein aayega.", {
        status: 503,
      }),
    );
  }
  return nativeFetch(input, init);
};

createRoot(document.getElementById("root")!).render(<App />);
