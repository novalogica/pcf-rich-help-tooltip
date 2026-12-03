/**
 * How tall the help popover may be, worked out once when it opens.
 *
 * The popover lives inside the form's scroll container, so the room it really
 * has is the part of the page that is both on screen and inside every
 * scrolling ancestor. It takes the larger side, above or below the icon (Fluent
 * flips it there), and its content scrolls inside that height. Measured once,
 * so it never resizes while open.
 */

export interface Bounds {
    top: number;
    bottom: number;
}

export interface FitOptions {
    /** Space kept between the icon and the popover: offset + arrow + margin. */
    gap: number;
    /** Never taller than this, even with room to spare. */
    cap: number;
    /** Never shorter than this, or it becomes an unreadable strip. */
    min: number;
}

/** The larger of the space above and below the trigger, clamped to [min, cap]. */
export const fitHeight = (trigger: Bounds, visible: Bounds, options: FitOptions): number => {
    const below = visible.bottom - trigger.bottom - options.gap;
    const above = trigger.top - visible.top - options.gap;
    return Math.round(Math.min(options.cap, Math.max(options.min, below, above)));
};

/**
 * Real scroll containers only. A plain `overflow: hidden` wrapper is left out:
 * the popover is absolutely positioned, so a small non-positioned wrapper like
 * that does not clip it, and counting it would shrink the popover for nothing.
 */
const scrolls = (element: Element): boolean =>
    /(auto|scroll|overlay)/.test(getComputedStyle(element).overflowY);

/** The visible vertical band: the viewport, cut down by every scrolling ancestor. */
export const visibleBounds = (element: Element): Bounds => {
    const view = element.ownerDocument.defaultView;
    let top = 0;
    let bottom = view?.innerHeight ?? element.ownerDocument.documentElement.clientHeight;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (scrolls(parent)) {
            const rect = parent.getBoundingClientRect();
            top = Math.max(top, rect.top);
            bottom = Math.min(bottom, rect.bottom);
        }
    }
    return { top, bottom };
};
