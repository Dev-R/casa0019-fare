// Adapted from the CASA0019 module materials (UCL CASA), workshop 7: Babylon.js image tracking with 8th Wall (src/utils/createScene.js).
import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import {
    Vector3,
    Quaternion,
    Matrix
} from "@babylonjs/core/Maths/math.vector";
import { Observable } from "@babylonjs/core/Misc/observable";

// 8th Wall expects these classes under the BABYLON namespace
window.BABYLON = {
    Engine,
    Scene,
    FreeCamera,
    Vector3,
    Quaternion,
    Observable,
    Matrix
};

/**
 * Create the Babylon.js engine, scene and a camera driven by 8th Wall.
 *
 * @param {Object} config
 * @param {HTMLCanvasElement} config.canvas
 * @param {Object[]} config.imageTargets Targets from imageTargets.js
 */
export async function createARScene({
    canvas,
    imageTargets
}) {
    // Render at the phone's real pixel density (capped at 2), or it looks blurry
    const engine = new Engine(canvas, true, {}, true);
    engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));
    const scene = new Scene(engine);
    const camera = new FreeCamera(
        "camera",
        new Vector3(0, 0, 0),
        scene
    );

    // Allow AR content to appear close to the camera
    camera.minZ = 0.01;

    // Configure the camera and image-target tracking
    const runConfig = {
        cameraConfig: XR8.XrConfig.camera().BACK, // Rear camera on a phone
        allowedDevices: XR8.XrConfig.device().ANY, // Also allow a laptop webcam for testing
        imageTargetData: imageTargets,
        scale: "absolute", // Positions and target sizes in metres
        verbose: true
    };

    // Connect the Babylon.js camera to 8th Wall
    const xrCameraBehaviour =
        XR8.Babylonjs.xrCameraBehavior(runConfig);

    camera.addBehavior(xrCameraBehaviour);

    engine.runRenderLoop(() => {
        scene.render();
    });

    const resize = () => engine.resize();

    window.addEventListener("resize", resize);

    return {
        engine,
        scene,
        camera,

        // Remove listeners and release Babylon.js resources
        dispose() {
            window.removeEventListener("resize", resize);
            scene.dispose();
            engine.dispose();
        }
    };
}
