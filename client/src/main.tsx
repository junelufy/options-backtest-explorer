import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

document.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); }, { capture: true });
document.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); }, { capture: true });

createRoot(document.getElementById("root")!).render(<App />);
