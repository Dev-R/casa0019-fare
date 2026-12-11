// Information pop-ups on the map: hover (or tap, on a phone) the event closure area, the buggy
// sign or a Blue Badge sign to read who is affected, how Park Mobility works, or that car park's
// details. Each pop-up names its sources. A mesh opts in with metadata.info:
// "event", "buggy" or "bay" (with metadata.id = the car park id, e.g. "BB-06").
// Facts: public/data/parkinfo.json (from src/routing/data/park.geojson) plus the texts below, written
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

const SIMULATED = "Live status here comes from the project's park simulator: the park publishes no live feed for it.";

function stationsHtml() {
    return `<h3>Station lifts</h3>
        <p>Lift status for the five stations around the park: Stratford, Stratford DLR, Stratford International, Pudding Mill Lane and Hackney Wick. Only these count towards the top-bar badge.</p>
        <p>The project's lift bridge reads it from TfL and passes it on every 2 minutes from a laptop, or every 2 hours online. Older than 3 hours shows as no recent report.</p>
        <p class="info-source">Source: Transport for London open data (lift disruptions).</p>`;
}

function parkLiftsHtml() {
    return `<h3>Park lifts</h3>
        <p>The seven public lifts on the park's bridges and paths, such as the Bridge 4 lift by the London Stadium. The step-free routes depend on some of them.</p>
        <p>${SIMULATED}</p>
        <p class="info-source">Sources: Queen Elizabeth Olympic Park website and AccessAble (which lifts, and where; some positions approximate); OpenStreetMap. ${CHECKED}</p>`;
}

function parkingHtml() {
    const n = Object.keys(facts?.bays ?? {}).length || 8;
    return `<h3>Blue Badge parking</h3>
        <p>${n} car parks with Blue Badge bays. On event days some close or cannot be reached by car; the multi-storey car park in the north of the park stays open. Hover or tap a blue sign on the map for that car park's bays and rules.</p>
        <p>Free spaces: ${SIMULATED.toLowerCase()}</p>
        <p class="info-source">Sources: Queen Elizabeth Olympic Park getting-here page and event travel notice; AccessAble. ${CHECKED}</p>`;
}

const BY_KEY = { event: eventHtml, events: eventHtml, buggy: buggyHtml, stations: stationsHtml, parklifts: parkLiftsHtml, parking: parkingHtml };

/**
 * Open the pop-up for a "?" button, next to it; it stays until the next click elsewhere.
 *
 * @param {string} key events, buggy, stations, parklifts or parking
 * @param {HTMLElement} anchor The button
 */
export function showInfo(key, anchor) {
    if (!box) return;
    const r = anchor.getBoundingClientRect();
    show(BY_KEY[key]?.() ?? "", { clientX: r.right, clientY: r.top });
    pinned = true;
}

/** A small round "?" button that opens the pop-up for key. */
export function infoButton(key, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "info-btn";
    button.textContent = "?";
    button.setAttribute("aria-label", `About ${label}`);
    button.addEventListener("click", (event) => {
        event.preventDefault();      // inside a <summary>: do not fold the section
        event.stopPropagation();
        showInfo(key, button);
    });
    return button;
}

function htmlFor(meta) {
    if (meta.info === "event") return eventHtml();
    if (meta.info === "buggy") return buggyHtml() + `<p class="info-source">${SIMULATED}</p>`;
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
    // Phone button, bottom right: opens the two call links
    const call = document.getElementById("call-button"), menu = document.getElementById("call-menu");
    call?.addEventListener("click", () => {
        menu.hidden = !menu.hidden;
        call.setAttribute("aria-expanded", String(!menu.hidden));
    });
    document.addEventListener("click", (event) => {
        if (menu && !menu.hidden && !event.target.closest("#call-box")) {
            menu.hidden = true;
            call.setAttribute("aria-expanded", "false");
        }
    });

    // A click anywhere else closes a pinned pop-up
    document.addEventListener("click", (event) => {
        if (!box.hidden && !box.contains(event.target) && !event.target.closest(".info-btn")) hide();
    });
    document.querySelectorAll("[data-info]").forEach((el) => el.replaceWith(infoButton(el.dataset.info, el.dataset.label ?? el.dataset.info)));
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
