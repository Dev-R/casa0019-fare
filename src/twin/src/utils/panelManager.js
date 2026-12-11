import { formatMetres } from "./geoManager.js";

/**
 * Looks after the HTML panel: venue buttons, the FAIR / FARE result,
 * the directions list and the status badges.
 * The 3D scene is handled by the other managers.
 */

const byId = (id) => document.getElementById(id);

/**
 * Create one button per venue.
 *
 * @param {Object} venues The "venues" part of routes.json
 * @param {Function} onChoose Called with the venue slug
 */
export function createVenueButtons(venues, onChoose) {
    const group = byId("venue-buttons");

    Object.entries(venues).forEach(([slug, venue]) => {
        const button = document.createElement("button");

        button.textContent = venue.name;
        button.dataset.slug = slug;
        button.className = "venue-button";
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", () => onChoose(slug));

        group.appendChild(button);
    });
}

/**
 * Show the overview: no venue chosen yet.
 */
export function showStart() {
    byId("result-section").hidden = true;
    byId("guide-section").hidden = true;

    document.querySelectorAll(".venue-button").forEach((button) => {
        button.setAttribute("aria-pressed", "false");
    });
}

/**
 * Show the result for a venue, in the same words as the machine.
 *
 * @param {Object} view
 * @param {string} view.slug
 * @param {number} view.footMetres Length of the shortest route
 * @param {number} view.stepMetres Length of the step-free route in use
 * @param {boolean} view.usesLift The usual step-free route needs the park lift
 * @param {boolean} view.liftOut The park lift is out (live, demo or What If)
 * @param {string} view.active "step" or "foot"
 */
export function showResult({ slug, footMetres, stepMetres, usesLift, liftOut, event = false, usualStepMetres = stepMetres, active }) {
    const gap = stepMetres - footMetres;
    const fare = gap > 0;

    byId("result-section").hidden = false;
    byId("guide-section").hidden = false;
    byId("route-buttons").hidden = false;
    markVenue(slug);

    byId("result-box").className = fare ? "fare" : "fair";
    byId("result-word").textContent = fare ? "FARE" : "FAIR";
    byId("result-gap").textContent = `+${gap} m`;

    let reason = fare
        ? "The step-free way is longer than the shortest walk."
        : "The step-free way is as short as the shortest walk.";

    if (event) {
        const extra = stepMetres - usualStepMetres;
        reason = "An event is on, so both routes go round the closure zone at the London Stadium. " +
            (extra > 0 ? `The step-free way is ${formatMetres(extra)} longer than usual.` : "The step-free way is no longer than usual.");
    } else if (usesLift && liftOut) {
        reason = "The park lift near the London Stadium is out, so the step-free way goes round it.";
    } else if (usesLift) {
        reason += " It depends on the park lift near the London Stadium.";
    }
    byId("result-reason").textContent = reason;

    byId("step-length").textContent = formatMetres(stepMetres);
    byId("foot-length").textContent = formatMetres(footMetres);
    byId("route-step").setAttribute("aria-pressed", String(active === "step"));
    byId("route-foot").setAttribute("aria-pressed", String(active === "foot"));

    // The What If switch only means something where the route uses the lift
    byId("what-if-row").hidden = !usesLift;
}

function markVenue(slug) {
    document.querySelectorAll(".venue-button").forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.slug === slug));
    });
}

/**
 * A venue inside the event closure zone: no route through it, say so instead.
 *
 * @param {string} slug
 * @param {string} name
 */
export function showInsideClosure(slug, name) {
    byId("result-section").hidden = false;
    byId("guide-section").hidden = true;
    byId("route-buttons").hidden = true;
    byId("what-if-row").hidden = true;
    markVenue(slug);
    byId("result-box").className = "fare";
    byId("result-word").textContent = "CLOSED";
    byId("result-gap").textContent = "";
    byId("result-reason").textContent = `${name} is inside the event closure zone today, so the twin shows no route. ` +
        "During the event it is open to ticket holders only: follow the stewards' signed step-free route from the station.";
}

/**
 * Fill the list of directions for a route.
 *
 * @param {Object} route A route from routes.json
 * @param {Function} onChoose Called with the index of the clicked direction
 */
export function showDirections(route, onChoose) {
    const list = byId("guide-list");

    list.replaceChildren();

    route.steps.forEach((step, index) => {
        const item = document.createElement("li");
        const button = document.createElement("button");

        button.textContent = step.m > 0
            ? `${step.text} (${formatMetres(step.m)})`
            : step.text;
        button.addEventListener("click", () => onChoose(index));

        item.appendChild(button);
        list.appendChild(item);
    });
}

/**
 * Show which direction the guide is on.
 *
 * @param {number} index
 * @param {Object} step
 * @param {Object} route
 */
export function showCurrentDirection(index, step, route) {
    byId("guide-step").textContent = step.m > 0
        ? `${step.text} Go ${formatMetres(step.m)}.`
        : step.text;

    // Metres still to walk from the start of this direction
    const left = route.steps
        .slice(index)
        .reduce((sum, each) => sum + each.m, 0);

    byId("guide-progress").textContent =
        `Step ${index + 1} of ${route.steps.length}, ${formatMetres(left)} to go`;

    byId("guide-back").disabled = index === 0;
    byId("guide-next").disabled = index === route.steps.length - 1;

    document.querySelectorAll("#guide-list li").forEach((item, i) => {
        if (i === index) {
            item.setAttribute("aria-current", "step");

            // Keep the current direction in view without moving the whole panel
            const list = item.parentElement;
            list.scrollTop = item.offsetTop - list.offsetTop - 44;
        } else {
            item.removeAttribute("aria-current");
        }
    });
}

/**
 * Set one of the badges in the top bar.
 *
 * @param {string} id "machine-status" or "data-status"
 * @param {string} text
 * @param {boolean} good true = teal, false = grey
 */
export function setBadge(id, text, good) {
    const badge = byId(id);

    badge.textContent = text;
    badge.className = good ? "badge badge-on" : "badge badge-off";
}

/**
 * A top-bar status pill (same style as the Live access pills): light, name and status.
 *
 * @param {string} id
 * @param {string} name
 * @param {string} text
 * @param {"green"|"red"|"grey"} light
 */
export function setPill(id, name, text, light) {
    const pill = byId(id);

    pill.className = "status-pill";
    pill.title = `${name}: ${text}`;
    pill.innerHTML = `<span class="lift-light lift-${light}" aria-hidden="true"></span><span class="pill-name"></span><span class="pill-text"></span>`;
    pill.querySelector(".pill-name").textContent = name;
    pill.querySelector(".pill-text").textContent = text;
}

/**
 * Set a line of plain text in the panel.
 */
export function setText(id, text) {
    byId(id).textContent = text;
}
