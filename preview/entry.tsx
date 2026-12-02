// Standalone single-file build (no server). scripts/build-preview.mjs inlines every image in
// public/sprites as globalThis.__BAKERY_SPRITES, so new sprites never need to be listed here.
import { createRoot } from "react-dom/client";
import BakeryApp from "@/components/BakeryApp";
import "@fontsource/zen-maru-gothic/latin-500.css";
import "@fontsource/zen-maru-gothic/latin-700.css";
import "@fontsource/mochiy-pop-one/latin-400.css";
import "@/app/globals.css";

createRoot(document.getElementById("root")!).render(<BakeryApp />);