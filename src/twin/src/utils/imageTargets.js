// Copied unchanged from the CASA0019 module materials (UCL CASA), workshop 7 example code (src/utils/imageTargets.js).
export async function loadImageTargetsFromJson(url) {
    const response = await fetch(url, {
        cache: "no-store"
    });

    if (!response.ok) {
        throw new Error(
            `Failed to load image target JSON: ${url} (${response.status})`
        );
    }

    const rawData = await response.json();
    const targets = Array.isArray(rawData) ? rawData : [rawData];

    return targets.map(target => {
        const geometry =
            target.properties ??
            target.xrMetadata ??
            undefined;

        return {
            name: target.name,
            type: target.type ?? "PLANAR",
            imagePath: target.imagePath,
            metadata: target.metadata ?? {},
            properties: geometry,
            xrMetadata: geometry,
            resources: target.resources,
            created: target.created,
            updated: target.updated
        };
    });
}