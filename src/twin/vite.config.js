import { defineConfig } from "vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { viteStaticCopy } from "vite-plugin-static-copy";

// Two pages: index.html (3D map) and ar.html (AR view).
// Relative base so the built twin works from /docs/twin on GitHub Pages.
export default defineConfig({
    base: "./",
    build: {
        target: "esnext",
        outDir: "../../docs/twin",
        emptyOutDir: true,
        rollupOptions: {
            input: {
                main: "index.html",
                ar: "ar.html"
            }
        }
    },

    plugins: [
        // The phone camera needs https, also on the local dev server
        basicSsl(),

        // Copy the 8th Wall runtime into the build (as in workshop 07).
        // stripBase: 4 removes node_modules/@8thwall/<package>/dist
        viteStaticCopy({
            targets: [
                {
                    src: "node_modules/@8thwall/engine-binary/dist",
                    dest: "external/xr",
                    rename: { stripBase: 4 }
                },
                {
                    src: "node_modules/@8thwall/xrextras/dist",
                    dest: "external/xrextras",
                    rename: { stripBase: 4 }
                }
            ]
        })
    ]
});
