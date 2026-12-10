import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";

const TEXTURE_WIDTH = 640;
const TEXTURE_HEIGHT = 128;

// Labels are sized for this camera distance and scale with the zoom
const REFERENCE_RADIUS = 1300;

let labels = [];
let fixedScale = null;

/**
 * Give every label one fixed scale instead of scaling with the zoom.
 * Used by the AR view, where the camera is the phone and has no zoom.
 *
 * @param {number|null} scale null goes back to scaling with the zoom
 */
export function setLabelScale(scale) {
    fixedScale = scale;
}

/**
 * Create a text label that always faces the camera.
 *
 * @param {Scene} scene
 * @param {string} text
 * @param {number} size Height of the label in metres
 * @returns {Mesh}
 */
export function createLabel(scene, text, size = 30) {
    const plane = CreatePlane(
        "label",
        { width: size * 5, height: size },
        scene
    );

    plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
    plane.isPickable = false;

    const texture = new DynamicTexture(
        "labelTexture",
        { width: TEXTURE_WIDTH, height: TEXTURE_HEIGHT },
        scene,
        true
    );
    texture.hasAlpha = true;

    const material = new StandardMaterial("labelMaterial", scene);
    material.diffuseTexture = texture;
    material.emissiveColor = Color3.White();
    material.disableLighting = true;
    material.backFaceCulling = false;
    material.useAlphaFromDiffuseTexture = true;

    plane.material = material;
    plane.metadata = { texture };

    setLabelText(plane, text);

    // One observer for all labels: shrink them as the camera comes closer,
    // so they stay about the same size on screen
    if (labels.length === 0) {
        scene.onBeforeRenderObservable.add(() => {
            const radius = scene.activeCamera?.radius ?? REFERENCE_RADIUS;
            // Smaller on a phone, where the map is narrow and labels would cover the routes
            const phone = innerWidth <= 700 ? 0.6 : 1;
            const scale = fixedScale
                ?? Math.max(0.15, Math.min(radius / REFERENCE_RADIUS, 2.4)) * phone;

            labels.forEach((label) => label.scaling.setAll(scale));
        });
    }
    labels.push(plane);
    plane.onDisposeObservable.add(() => {
        labels = labels.filter((label) => label !== plane);
    });

    return plane;
}

/**
 * Change the text of a label made with createLabel().
 *
 * @param {Mesh} plane
 * @param {string} text
 * @param {string} [background] CSS colour of the rounded box
 */
export function setLabelText(plane, text, background = "rgba(31, 32, 35, 0.92)") {
    const texture = plane.metadata.texture;
    const context = texture.getContext();

    context.clearRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
    context.font = "bold 46px Arial";

    // Rounded box sized to the text
    const width = Math.min(620, context.measureText(text).width + 40);
    context.fillStyle = background;
    context.beginPath();
    context.roundRect((TEXTURE_WIDTH - width) / 2, 24, width, 80, 16);
    context.fill();

    context.fillStyle = "#ffffff";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, TEXTURE_WIDTH / 2, 66, 600);

    texture.update();
}
