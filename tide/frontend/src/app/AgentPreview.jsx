import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import "./styles.css";

if (import.meta.env.DEV)
  createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <MemoryRouter initialEntries={["/assistant"]}>
        <App taskPreview />
      </MemoryRouter>
    </React.StrictMode>,
  );
