import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-arabic";
import "./styles.css";
import { getCurrentWindow } from "@tauri-apps/api/window";
import App from "./App";
import { Widget } from "./Widget";

const isWidget = getCurrentWindow().label === "widget";
document.documentElement.classList.toggle("widget", isWidget);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isWidget ? <Widget /> : <App />}
  </StrictMode>,
);
