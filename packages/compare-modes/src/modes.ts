import type { CompareModeImplementation, Options, Slots, Version, Versions } from "./types.js";

const AB: Versions = { a: { name: "A" }, b: { name: "B" } };

// Each side headed by its version's dot and name.
export const SideBySide: CompareModeImplementation = {
  compose: (slots, _options, versions = AB) => {
    const restore = style(slots.a.parentElement!, { gridTemplateColumns: "1fr 1fr" });
    const labels = [heading(slots.a, versions.a), heading(slots.b, versions.b)];
    return () => {
      for (const label of labels) label.remove();
      restore();
    };
  },
};

export const Stacked: CompareModeImplementation = {
  compose: ({ a }) => style(a.parentElement!, { gridTemplateRows: "1fr 1fr" }),
};

/** How much of B shows over A: 0 is all A, 1 all B. */
type Mix = { mix: number };

// B lies over A and shows as the mix moves towards it. A stays the one that
// takes the pointer. One mix for the whole workspace. B's slot is
// see-through: a view over A paints its own background where it should hide
// A (all of it, to fade from one to the other), and may leave some of A
// showing, such as what A draws of both versions itself.
export const OnionSkin: CompareModeImplementation<Mix> = {
  options: { mix: 0.5 },
  scope: "workspace",
  compose(slots, options) {
    const restore = overlay(slots);
    const clear = style(slots.b, { background: "transparent" });
    const apply = ({ mix }: Mix) => (slots.b.style.opacity = String(mix));
    apply(options.current());
    const stop = options.subscribe(apply);
    return () => {
      stop();
      clear();
      restore();
    };
  },
  controls(element, options, versions = AB) {
    return slider(
      element,
      versions,
      options.current().mix,
      (mix) => options.set({ mix }),
      (set) => options.subscribe(({ mix }) => set(mix))
    );
  },
};

/** Where the divider is, across the width: A shows to its left. */
type At = { at: number };

export const Swipe: CompareModeImplementation<At> = {
  options: { at: 0.5 },
  compose(slots, options, versions = AB) {
    const host = slots.a.parentElement!;
    const restore = overlay(slots);
    const divider = document.createElement("div");
    divider.setAttribute("role", "slider");
    divider.setAttribute(
      "aria-label",
      `Swipe between ${versions.a.name} and ${versions.b.name}`
    );
    divider.setAttribute("aria-valuemin", "0");
    divider.setAttribute("aria-valuemax", "100");
    divider.tabIndex = 0;
    Object.assign(divider.style, {
      position: "absolute",
      insetBlock: "0",
      inlineSize: "16px",
      marginInlineStart: "-8px",
      cursor: "ew-resize",
      zIndex: "2",
      touchAction: "none",
      background:
        "linear-gradient(to right, transparent 7px, var(--projects-ink, currentColor) 7px, var(--projects-ink, currentColor) 9px, transparent 9px)",
    });
    host.append(divider);

    const apply = ({ at }: At) => {
      slots.b.style.clipPath = `inset(0 0 0 ${at * 100}%)`;
      divider.style.insetInlineStart = `${at * 100}%`;
      divider.setAttribute("aria-valuenow", String(Math.round(at * 100)));
    };
    apply(options.current());
    const stop = options.subscribe(apply);

    const moveTo = (x: number) => {
      const box = host.getBoundingClientRect();
      options.set({ at: clamp((x - box.left) / box.width) });
    };
    divider.addEventListener("pointerdown", (event) => {
      divider.setPointerCapture(event.pointerId);
      moveTo(event.clientX);
    });
    divider.addEventListener("pointermove", (event) => {
      if (divider.hasPointerCapture(event.pointerId)) moveTo(event.clientX);
    });
    divider.addEventListener("keydown", (event) => {
      const step = event.key === "ArrowLeft" ? -0.05 : event.key === "ArrowRight" ? 0.05 : 0;
      if (!step) return;
      event.preventDefault();
      options.set({ at: clamp(options.current().at + step) });
    });

    return () => {
      stop();
      divider.remove();
      restore();
    };
  },
};

// Drawn by the view: both versions in one, the other's changes marked in
// this one.
export const Combined: CompareModeImplementation = {};

// Sets styles, and puts back what was there.
function style(element: HTMLElement, styles: Partial<CSSStyleDeclaration>) {
  const before = Object.fromEntries(
    Object.keys(styles).map((key) => [key, element.style[key as never]])
  );
  Object.assign(element.style, styles);
  return () => Object.assign(element.style, before);
}

// Both views in the one cell, B on top, letting the pointer through to A.
function overlay({ a, b }: Slots) {
  const restore = [
    style(a, { gridArea: "1 / 1" }),
    style(b, { gridArea: "1 / 1", zIndex: "1", pointerEvents: "none" }),
  ];
  return () => {
    for (const undo of restore) undo();
    b.style.opacity = "";
    b.style.clipPath = "";
  };
}

// From A to B, each end named and marked in its colour.
function slider(
  element: HTMLElement,
  versions: Versions,
  value: number,
  set: (value: number) => void,
  follow: (update: (value: number) => void) => () => void
) {
  const wrapper = document.createElement("label");
  wrapper.className = "compare-modes__control";
  const input = Object.assign(document.createElement("input"), {
    type: "range",
    min: "0",
    max: "1",
    step: "0.01",
    value: String(value),
  });
  input.setAttribute("aria-label", `Mix from ${versions.a.name} to ${versions.b.name}`);
  input.addEventListener("input", () => set(input.valueAsNumber));
  const stop = follow((next) => (input.value = String(next)));
  wrapper.append(end(versions.a), input, end(versions.b));
  element.append(wrapper);
  return () => {
    stop();
    wrapper.remove();
  };
}

// Heads a slot with its version, above the view in it.
function heading(slot: HTMLElement, version: Version) {
  const label = document.createElement("div");
  label.className = "compare-modes__heading";
  Object.assign(label.style, {
    flex: "none",
    display: "flex",
    alignItems: "center",
    padding: "0.35rem 0.75rem",
    borderBottom: "1px solid var(--compare-edge, rgb(0 0 0 / 0.08))",
    color: "var(--compare-heading, inherit)",
    fontSize: "0.8rem",
    whiteSpace: "nowrap",
    overflow: "hidden",
  });
  label.append(end(version));
  slot.prepend(label);
  return label;
}

// A version's colour dot and name.
function end(version: Version) {
  const span = document.createElement("span");
  Object.assign(span.style, { display: "inline-flex", alignItems: "center", gap: "0.3em" });
  if (version.color) {
    const dot = document.createElement("span");
    dot.setAttribute("aria-hidden", "true");
    Object.assign(dot.style, {
      flex: "none",
      width: "7px",
      height: "7px",
      borderRadius: "50%",
      background: version.color,
    });
    span.append(dot);
  }
  span.append(version.name);
  return span;
}

function clamp(value: number) {
  return Math.min(1, Math.max(0, value));
}
