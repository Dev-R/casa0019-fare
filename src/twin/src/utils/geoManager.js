/**
 * Geography helpers for the twin.
 *
 * The scene is flat and measured in metres:
 * x = east, z = north, y = up, 1 unit = 1 metre.
 * Over the 2 km of the park a flat projection is accurate to under a metre.
 */

// Centre of the scene, roughly the middle of the park
export const ORIGIN = { lat: 51.5410, lon: -0.0140 };

const METRES_PER_DEGREE = 111_320;
const COS_LAT = Math.cos(ORIGIN.lat * Math.PI / 180);

/**
 * Convert latitude and longitude to scene metres.
 *
 * @param {number} lat
 * @param {number} lon
 * @returns {{x: number, z: number}}
 */
export function toLocal(lat, lon) {
    return {
        x: (lon - ORIGIN.lon) * METRES_PER_DEGREE * COS_LAT,
        z: (lat - ORIGIN.lat) * METRES_PER_DEGREE
    };
}

/**
 * Convert scene metres back to latitude and longitude (inverse of toLocal).
 *
 * @param {number} x Metres east of ORIGIN
 * @param {number} z Metres north of ORIGIN
 * @returns {{lat: number, lon: number}}
 */
export function toLatLon(x, z) {
    return {
        lat: ORIGIN.lat + z / METRES_PER_DEGREE,
        lon: ORIGIN.lon + x / (METRES_PER_DEGREE * COS_LAT)
    };
}

/**
 * Decode a Valhalla route shape (encoded polyline, 6 decimal places)
 * into [lat, lon] pairs.
 *
 * @param {string} text
 * @returns {number[][]}
 */
export function decodePolyline(text) {
    const factor = 1e6;
    const points = [];
    let index = 0;
    let lat = 0;
    let lon = 0;

    while (index < text.length) {
        // Each point is two numbers: the change in lat, then in lon
        for (const axis of ["lat", "lon"]) {
            let shift = 0;
            let result = 0;
            let byte;

            do {
                byte = text.charCodeAt(index++) - 63;
                result |= (byte & 0x1f) << shift;
                shift += 5;
            } while (byte >= 0x20);

            const delta = (result & 1) ? ~(result >> 1) : (result >> 1);

            if (axis === "lat") {
                lat += delta;
            } else {
                lon += delta;
            }
        }
        points.push([lat / factor, lon / factor]);
    }
    return points;
}

/**
 * Straight-line distance in metres between two scene points.
 */
export function distanceBetween(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z);
}

/**
 * Format metres for people: 43 m, 1.3 km.
 */
export function formatMetres(metres) {
    return metres >= 1000
        ? `${(metres / 1000).toFixed(1)} km`
        : `${Math.round(metres)} m`;
}

// Web map tiles (Web Mercator): tile numbers at a zoom level, and back to degrees

export function lonToTileX(lon, zoom) {
    return Math.floor((lon + 180) / 360 * 2 ** zoom);
}

export function latToTileY(lat, zoom) {
    const radians = lat * Math.PI / 180;
    return Math.floor(
        (1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2 * 2 ** zoom
    );
}

export function tileXToLon(x, zoom) {
    return x / 2 ** zoom * 360 - 180;
}

export function tileYToLat(y, zoom) {
    const n = Math.PI - 2 * Math.PI * y / 2 ** zoom;
    return 180 / Math.PI * Math.atan(Math.sinh(n));
}
