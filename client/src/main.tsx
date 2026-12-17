import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import App from "./App";
import { I18n } from "./lib/i18n";
import { DataProvider } from "./lib/data";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18n><DataProvider><App /></DataProvider></I18n>
  </StrictMode>,
);
