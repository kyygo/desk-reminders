import React from "react";
import ReactDOM from "react-dom/client";
import { QuickAddOverlay } from "./components/QuickAddOverlay";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <QuickAddOverlay />
  </React.StrictMode>
);
