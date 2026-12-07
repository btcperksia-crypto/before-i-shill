import { Buffer } from "buffer";
if (!window.Buffer) window.Buffer = Buffer;
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./styles.css";

createRoot(document.getElementById("root")).render(<App />);
