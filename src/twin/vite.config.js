import { defineConfig } from "vite";

// Relative base so the built twin works from /docs/twin on GitHub Pages
export default defineConfig({
    base: "./",
    build: {
        target: "esnext",
        outDir: "../../docs/twin",
        emptyOutDir: true
    }
});
