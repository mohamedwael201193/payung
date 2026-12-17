import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter-tight";
import "@fontsource-variable/inter";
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
