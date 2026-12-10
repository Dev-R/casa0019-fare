// Information pop-ups on the map: hover (or tap, on a phone) the event closure area, the buggy
// sign or a Blue Badge sign to read who is affected, how Park Mobility works, or that car park's
// details. Each pop-up names its sources. A mesh opts in with metadata.info:
// "event", "buggy" or "bay" (with metadata.id = the car park id, e.g. "BB-06").
// Facts: public/data/parkinfo.json (from routing/data/park.geojson) plus the texts below, written
// from the park's own pages; checked December 2026.
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";

const CHECKED = "Checked December 2026. Check on site before relying on it.";
const PARK_MOBILITY_BOOKING = "0800 0722 110";

let facts = null;
let box = null;
let pinned = false;   // opened by a tap: stays until the next tap

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function eventHtml() {
    const z = facts?.zone ?? {}, r = facts?.roads ?? {};
    return `<h3>Event days: who is affected</h3>
        <p><strong>Everyone, disabled or not:</strong> the stadium island and its towpaths are closed to anyone without a ticket. ${esc(z.when)}</p>
        <p><strong>Anyone coming by car or taxi:</strong> the dashed roads close to vehicles. West Ham home games: ${esc(r.westHam?.toLowerCase())}. Concerts: ${esc(r.concerts?.toLowerCase())}. Walking and wheeling along them are not restricted.</p>
        <p><strong>Disabled visitors most of all:</strong> the road closures block door-to-door drop-off and the drive to some Blue Badge car parks, and Park Mobility may not run on major event days.</p>
        <p class="info-source">Sources: Queen Elizabeth Olympic Park visitor information; ${esc(z.source)}. ${CHECKED}</p>`;
}

function buggyHtml() {
    const b = facts?.buggy ?? {};
    const times = b.times?.length ? b.times.join(", ") : "11:00, 12:00, 14:00, 15:00";
    return `<h3>Park Mobility</h3>
        <p>Daily 11am to 4pm. May not run in extreme winter weather or during major events.</p>
        <p><strong>Buggy:</strong> 6 seats, free. Leaves the ${esc(b.from ?? "Information Point")} at ${esc(times)} on non-event days.</p>
        <p><strong>Hire:</strong> mobility scooter £5 a day, manual wheelchair £3 a day (7 of each). Cashless; photo ID needed.</p>
        <p><strong>Book:</strong> <a href="tel:${PARK_MOBILITY_BOOKING.replace(/ /g, "")}">${PARK_MOBILITY_BOOKING}</a> (Park Customer Services).</p>
        <p class="info-source">Sources: Queen Elizabeth Olympic Park, Park Mobility page and park map; AccessAble access guide. ${CHECKED}</p>`;
}

function bayHtml(id) {
    const b = facts?.bays?.[id];
    if (!b) return "";
    return `<h3>Blue Badge parking: ${esc(b.name)}</h3>
        <p><strong>Bays:</strong> ${esc(b.bays)}</p>
        <p>${esc(b.conditions)}.</p>
        <p><strong>Event days:</strong> ${esc(b.eventDay)}.</p>
        <p class="info-source">Sources: ${esc(b.source)}. ${CHECKED}</p>`;
}

function htmlFor(meta) {
    if (meta.info === "event") return eventHtml();
    if (meta.info === "buggy") return buggyHtml();
    if (meta.info === "bay") return bayHtml(meta.id);
    return "";
}

function show(html, event) {
    if (!html) return hide();
    box.innerHTML = html;
    box.hidden = false;
    // Next to the pointer, kept on screen
    const pad = 14, w = box.offsetWidth, h = box.offsetHeight;
    const x = Math.min(event.clientX + pad, innerWidth - w - 8);
    const y = Math.min(event.clientY + pad, innerHeight - h - 8);
    box.style.left = `${Math.max(8, x)}px`;
    box.style.top = `${Math.max(8, y)}px`;
}

function hide() {
    if (box) box.hidden = true;
    pinned = false;
}

/**
 * Start the pop-ups for a scene.
 *
 * @param {Scene} scene
 */
export function initInfo(scene) {
    box = document.getElementById("map-info");
    if (!box) return;
    fetch(`${import.meta.env.BASE_URL}data/parkinfo.json`)
        .then((r) => r.json()).then((d) => { facts = d; })
        .catch((err) => console.warn("[info] could not load park info:", err));

    const infoAt = (x, y) => {
        const pick = scene.pick(x, y, (m) => m.isEnabled() && m.metadata?.info);
        return pick?.hit ? pick.pickedMesh.metadata : null;
    };

    scene.onPointerObservable.add((p) => {
        const e = p.event;
        if (p.type === PointerEventTypes.POINTERMOVE && !pinned && e.pointerType === "mouse") {
            const meta = infoAt(scene.pointerX, scene.pointerY);
            document.getElementById("renderCanvas").style.cursor = meta ? "help" : "";
            if (meta) show(htmlFor(meta), e); else hide();
        } else if (p.type === PointerEventTypes.POINTERTAP) {
            const meta = infoAt(scene.pointerX, scene.pointerY);
            if (meta) { show(htmlFor(meta), e); pinned = true; } else hide();
        }
    });
}
