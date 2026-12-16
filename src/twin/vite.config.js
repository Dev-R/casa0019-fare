import { defineConfig } from "vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { viteStaticCopy } from "vite-plugin-static-copy";
import { qrcode } from "vite-plugin-qrcode";

// Two pages: index.html (3D map) and ar.html (AR view).
// Relative base so the built twin works from /docs/twin on GitHub Pages.
export default defineConfig({
    base: "./",

    // Lets a Cloudflare quick tunnel (cloudflared tunnel --url ...) serve the
    // dev server with a trusted https address, so a phone opens it without a
    // certificate warning
    server: {
        allowedHosts: [".trycloudflare.com"]
    },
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

        // With --host, print a QR code of the network address to open the dev
        // server on a phone
        qrcode(),

        // Copy the 8th Wall runtime into the build, so ar.html can load it from
        // ./external/ (setup from the CASA0019 workshop 7 example, UCL CASA).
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
