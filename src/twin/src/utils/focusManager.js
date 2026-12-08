import { Animation } from "@babylonjs/core/Animations/animation";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import "@babylonjs/core/Animations/animatable";

/**
 * Smoothly move the camera to look at a point on the map.
 * The target and zoom level are animated together to avoid sudden jumps
 * Adapted from the focusManager in the CASA0019 module materials (UCL CASA),
 * which focuses on a mesh; this one focuses on a point.
 *
 * @param {Scene} scene
 * @param {{x: number, z: number}} point Scene position to look at
 * @param {number} [radius] Camera distance in metres; keeps the current one if omitted
 */
export function focusPoint(scene, point, radius) {
    const camera = scene.activeCamera;

    if (!camera) return;

    const target = new Vector3(point.x, 0, point.z);
    let distance = radius ?? camera.radius;

    // On a phone held upright the panel covers the lower half of the map:
    // stand further back and aim nearer the camera, so the point sits in the upper half
    const engine = scene.getEngine();

    if (engine.getRenderHeight() > engine.getRenderWidth()) {
        distance *= 1.8;
        target.x += Math.cos(camera.alpha) * distance * 0.25;
        target.z += Math.sin(camera.alpha) * distance * 0.25;
    }

    Animation.CreateAndStartAnimation(
        "targetAnim",
        camera,
        "target",
        60,
        40,
        camera.target.clone(),
        target,
        Animation.ANIMATIONLOOPMODE_CONSTANT
    );

    Animation.CreateAndStartAnimation(
        "radiusAnim",
        camera,
        "radius",
        60,
        40,
        camera.radius,
        distance,
        Animation.ANIMATIONLOOPMODE_CONSTANT
    );
}

/**
 * Frame two points so both are in view, for example the machine and a venue.
 */
export function focusBetween(scene, a, b) {
    const middle = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const span = Math.hypot(a.x - b.x, a.z - b.z);

    focusPoint(scene, middle, Math.max(span * 1.6, 500));
}
