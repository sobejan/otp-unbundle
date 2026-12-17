import "./vendor-globals.js";
import "./core/encoding.js";
import "./core/accounts.js";
import "./core/output.js";
import "./core/scan.js";
import "virtual:md3-colors.css";
import "./theme/md3.css";
import "./styles.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
