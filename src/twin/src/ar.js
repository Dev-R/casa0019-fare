// Adapted from the CASA0019 module materials (UCL CASA), workshop 7: Babylon.js image tracking with 8th Wall (src/index.js).
import "./ar.css";

import { loadImageTargetsFromJson } from "./utils/imageTargets.js";
import { createImageTargetPipeline } from "./utils/arPipeline.js";

// Main entry point for the AR view
async function startApplication() {
    try {
        // Load the image-target definitions from the public folder
        const imageTargets =
            await loadImageTargetsFromJson(
                `${import.meta.env.BASE_URL}targets/image-targets.json`
            );

        // Paths in the JSON are relative to public/; add the base URL so they
        // also resolve when the twin is served from /twin/ on GitHub Pages
        imageTargets.forEach((target) => {
            target.imagePath = `${import.meta.env.BASE_URL}${target.imagePath}`;
        });

        // Show the target as a thumbnail, so the visitor knows what to look for
        document.getElementById("target-preview").src = imageTargets[0].imagePath;

        // Configure image tracking before starting the camera pipeline
        XR8.XrController.configure({
            imageTargetData: imageTargets,
            disableWorldTracking: true // Only images are tracked. Also needed on a laptop
        });

        XR8.addCameraPipelineModules([
            XR8.XrController.pipelineModule(), // Image-target tracking events
            XRExtras.AlmostThere.pipelineModule(), // Browser compatibility instructions
            XRExtras.FullWindowCanvas.pipelineModule(), // Camera canvas fitted to the window
            XRExtras.Loading.pipelineModule(), // Loading screen
            XRExtras.RuntimeError.pipelineModule(), // Error message if it cannot start

            // The Babylon.js scene and the target behaviour
            createImageTargetPipeline({
                imageTargets
            })
        ]);

        // Start the 8th Wall camera pipeline
        XR8.run({
            canvas: document.getElementById("renderCanvas"),
            allowedDevices: XR8.XrConfig.device().ANY
        });
    } catch (error) {
        console.error(
            "[AR] failed to start:",
            error
        );

        XRExtras?.RuntimeError
            ?.showRuntimeError?.();
    }
}

// Start immediately if XR8 is ready
// Otherwise, wait for the 8th Wall library to finish loading
if (window.XR8) {
    startApplication();
} else {
    window.addEventListener(
        "xrloaded",
        startApplication,
        { once: true }
    );
}
