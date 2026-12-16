import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";

import {
    toLocal,
    toLatLon,
    lonToTileX,
    latToTileY,
    tileXToLon,
    tileYToLat
} from "./geoManager.js";

// Standard OpenStreetMap tiles, under the OSM tile usage policy: light use, attribution shown on the page
const TILE_URL = "https://tile.openstreetmap.org";
// Texture width in pixels; the height follows the card's shape
const TEXTURE_WIDTH = 1024;
// Never ask for more tiles than this for one view
const MAX_TILES = 36;
// Pale wash over the map so the routes stay the strongest thing on the card
const WASH = "rgba(250, 244, 230, 0.45)";
// Card colour without the map (warm paper)
const PAPER = new Color3(0.98, 0.95, 0.88);

let scene = null;
let material = null;     // the card's material
let texture = null;
let on = true;
let view = null;         // {minX, maxZ, size, height}: the area on the card, in metres
let tiles = [];          // [{url, west, north, east, south}] for the current view
const images = new Map(); // url -> loaded Image, so a tile is fetched once

/**
 * Get ready to draw a street map on the AR card.
 * The map is drawn only for the area the card shows, at a zoom level that
 * keeps it sharp on a phone, instead of the whole-park map the twin uses
 * (which turned to blur when shrunk onto the ticket).
 *
 * @param {Scene} babylonScene
 * @param {StandardMaterial} cardMaterial Material of the card under the routes
 */
export function createARMap(babylonScene, cardMaterial) {
    scene = babylonScene;
    material = cardMaterial;
    on = new URLSearchParams(location.search).get("map") !== "0";
    applyMaterial();
}

/**
 * Turn the map on or off; off leaves the plain paper card.
 *
 * @param {boolean} show
 * @returns {boolean} Whether the map is now on
 */
export function setARMapOn(show) {
    on = show;
    applyMaterial();
    if (on) redraw();
    return on;
}

export function isARMapOn() {
    return on;
}

/**
 * Draw the map for the area on the card. Called by fitView() each time
 * the view changes.
 *
 * @param {{minX: number, maxX: number, minZ: number, maxZ: number}} shown Card edges in metres
 */
export function drawARMap(shown) {
    const size = shown.maxX - shown.minX;
    const height = shown.maxZ - shown.minZ;
    view = { minX: shown.minX, maxZ: shown.maxZ, size, height };

    const northWest = toLatLon(shown.minX, shown.maxZ);
    const southEast = toLatLon(shown.maxX, shown.minZ);

    // The most detailed zoom that stays within MAX_TILES
    let zoom = 18;
    let x0, x1, y0, y1;
    do {
        zoom--;
        x0 = lonToTileX(northWest.lon, zoom);
        x1 = lonToTileX(southEast.lon, zoom);
        y0 = latToTileY(northWest.lat, zoom);
        y1 = latToTileY(southEast.lat, zoom);
    } while ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_TILES && zoom > 13);

    tiles = [];
    for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
            const corner = toLocal(tileYToLat(y, zoom), tileXToLon(x, zoom));
            const opposite = toLocal(tileYToLat(y + 1, zoom), tileXToLon(x + 1, zoom));
            tiles.push({
                url: `${TILE_URL}/${zoom}/${x}/${y}.png`,
                west: corner.x,
                north: corner.z,
                east: opposite.x,
                south: opposite.z
            });
        }
    }

    if (on) redraw();
}

// Card shows the texture when the map is on, plain paper when off
function applyMaterial() {
    if (on) {
        texture ??= new DynamicTexture("ar-mapTexture", { width: TEXTURE_WIDTH, height: Math.round(TEXTURE_WIDTH * 4 / 3) }, scene, true);
        material.emissiveTexture = texture;
        material.emissiveColor = Color3.Black();
    } else {
        material.emissiveTexture = null;
        material.emissiveColor = PAPER;
    }
}

// Paint the paper, every tile loaded so far, then the wash
function redraw() {
    if (!texture || !view) return;

    const { width, height } = texture.getSize();
    const context = texture.getContext();
    // Metres to texture pixels: west on the left, north at the top
    const px = (x) => (x - view.minX) / view.size * width;
    const py = (z) => (view.maxZ - z) / view.height * height;

    context.fillStyle = "#faf3e1";
    context.fillRect(0, 0, width, height);

    tiles.forEach((tile) => {
        const image = images.get(tile.url);

        if (image) {
            const left = px(tile.west);
            const top = py(tile.north);
            // Half a pixel of overlap hides the seams between tiles
            context.drawImage(image, left, top, px(tile.east) - left + 0.5, py(tile.south) - top + 0.5);
            return;
        }

        if (images.has(tile.url)) return;   // already loading
        images.set(tile.url, null);

        const next = new Image();
        next.crossOrigin = "anonymous";
        next.onload = () => {
            images.set(tile.url, next);
            if (on) redraw();
        };
        next.onerror = () => {
            images.delete(tile.url);
            console.warn(`[Map] tile ${tile.url} did not load`);
        };
        next.src = tile.url;
    });

    context.fillStyle = WASH;
    context.fillRect(0, 0, width, height);
    texture.update();
}
