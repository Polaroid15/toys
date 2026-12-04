import { mount } from "svelte";
import "./app.css";
import App from "./App.svelte";
import { initTelegram } from "./lib/telegram.js";

initTelegram();

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register("/sw.js").catch(() => {
    /* SW не критичен для работы */
  });
}

const app = mount(App, { target: document.getElementById("app") as HTMLElement });

export default app;
