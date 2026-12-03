import * as React from "react";
import { useEffect, useRef, useState } from "react";
import {
    Button,
    Link,
    Popover,
    PopoverSurface,
    PopoverTrigger,
    Text,
    useId,
} from "@fluentui/react-components";
import { HelpConfig } from "../lib/config";
import { DismissIcon, HelpIcon, OpenExternalIcon } from "./icons";
import { ScrollArea } from "./scroll-area";
import { fitHeight, visibleBounds } from "../lib/space";

/** Offset + arrow + a little margin from the edge of the visible area. */
const POPOVER_GAP = 24;
const POPOVER_MIN_HEIGHT = 160;
const popoverCap = (): number => (window.innerWidth <= 480 ? 360 : 420);

/** Kept, so the browser keeps each image ready for when the popover shows it. */
const preloaded = new Map<string, HTMLImageElement>();

/**
 * Loads the help's images with the form. An image that only arrives after the
 * popover opened makes it grow and, when it opened above the icon, jump up.
 */
const preload = (sources: string[]): void => {
    if (typeof Image === "undefined") {
        return;
    }
    for (const src of sources) {
        if (!preloaded.has(src)) {
            const image = new Image();
            image.src = src;
            preloaded.set(src, image);
        }
    }
};

export interface RichHelpTooltipProps {
    config: HelpConfig;
    /** Resource lookup, so every visible string stays localizable. */
    getString: (key: string, fallback: string) => string;
    /** Uses the platform navigation API rather than touching window. */
    openUrl: (url: string) => void;
}

export const RichHelpTooltip = ({
    config,
    getString,
    openUrl,
}: RichHelpTooltipProps): React.ReactElement | null => {
    const [open, setOpen] = useState(false);
    const [maxHeight, setMaxHeight] = useState<number | null>(null);
    const rootRef = useRef<HTMLSpanElement>(null);

    // Size to the room there is right now, once, as it opens (see lib/space).
    const changeOpen = (next: boolean): void => {
        if (next && rootRef.current) {
            const rect = rootRef.current.getBoundingClientRect();
            setMaxHeight(fitHeight(rect, visibleBounds(rootRef.current), {
                gap: POPOVER_GAP,
                cap: popoverCap(),
                min: POPOVER_MIN_HEIGHT,
            }));
        }
        setOpen(next);
    };
    const titleId = useId("rht-title-");

    useEffect(() => {
        preload(config.images);
    }, [config.images]);

    const hasTitle = config.title !== null;
    const hasContent = config.hasContent;
    const learnMoreUrl = config.learnMoreUrl;
    // Straight to the link when that is the configured action, or when the link
    // is all there is: a popover holding nothing but a link is a wasted click.
    const opensUrlDirectly = learnMoreUrl !== null && (config.clickAction === "url" || !hasContent);
    const openOnHover = config.openOn === "hover";
    const closeRef = useRef<HTMLButtonElement>(null);

    // Fluent's own autofocus runs before the surface is positioned, while it
    // still sits at the top of the form, and the browser scrolls the form up to
    // show it. So it is off, and focus moves here instead: a frame later, once
    // placed, without scrolling. Hover never moves focus at all: the user only
    // pointed at the icon.
    useEffect(() => {
        if (!open || openOnHover) {
            return undefined;
        }
        const frame = requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }));
        return () => cancelAnimationFrame(frame);
    }, [open, openOnHover]);

    // The icon opens the link, and the help is still readable: hovering shows
    // the popover, and so does reaching the icon with the keyboard (Tab), then
    // Enter opens the link. With a click to open instead, there is no way to
    // show the help without leaving, so it is not shown.
    const previewsHelp = opensUrlDirectly && openOnHover && hasContent;

    // A plain button rather than Fluent's, so it sits beside the editor without
    // making the row taller: Fluent's Button has a 24px minimum height and its
    // own padding. The focus ring is styled in styles.css.
    const iconButton = (
        <button
            type="button"
            className="rht-trigger"
            aria-label={config.accessibleLabel}
            // Only a click opens a dialog: on hover the popover is a preview
            // that does not take focus.
            aria-haspopup={opensUrlDirectly || openOnHover ? undefined : "dialog"}
            onClick={opensUrlDirectly ? () => openUrl(learnMoreUrl) : undefined}
            onFocus={previewsHelp
                ? (event) => {
                    // Keyboard focus only: a mouse click is on its way to the link.
                    if (event.currentTarget.matches(":focus-visible")) {
                        changeOpen(true);
                    }
                }
                : undefined}
        >
            <HelpIcon name={config.icon} />
        </button>
    );

    const surface = (
        <PopoverSurface
            className={hasTitle ? "rht-surface" : "rht-surface rht-surface-untitled"}
            aria-labelledby={hasTitle ? titleId : undefined}
            aria-label={hasTitle ? undefined : config.accessibleLabel}
            style={{
                maxWidth: `min(${config.maxWidth}px, calc(100vw - 32px))`,
                maxHeight: maxHeight ?? undefined,
            }}
        >
            {/* Without a title the header collapses to just the close button,
                in the right gutter, so the content starts at the top. */}
            <div className="rht-header">
                {hasTitle && (
                    <Text id={titleId} weight="semibold" className="rht-title">
                        {config.title}
                    </Text>
                )}
                <Button
                    ref={closeRef}
                    appearance="subtle"
                    size="small"
                    className="rht-close"
                    icon={<DismissIcon />}
                    aria-label={getString("close-label", "Close")}
                    onClick={() => setOpen(false)}
                />
            </div>

            {/* Only ever opened with content: otherwise the icon goes to the link or is hidden. */}
            <ScrollArea html={config.html} />

            {learnMoreUrl !== null && (
                <div className="rht-footer">
                    <Link
                        href={learnMoreUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rht-learn-more"
                    >
                        {config.learnMoreLabel}
                        <span className="rht-learn-more-icon"><OpenExternalIcon /></span>
                    </Link>
                </div>
            )}
        </PopoverSurface>
    );

    // Escape, click-outside, focus return and flipping come from Fluent.
    // Inline rather than in a portal: a portaled surface is repositioned on
    // every scroll and visibly lags behind the field; inline, it scrolls with
    // the form. The height is capped and only the content scrolls.
    const popover = (trigger: React.ReactElement) => (
        <Popover
            open={open}
            onOpenChange={(event, data) => {
                // When the icon is a link, a click navigates (see onClick)
                // rather than toggling the popover.
                if (previewsHelp && event.type === "click") {
                    changeOpen(false);
                    return;
                }
                changeOpen(data.open);
            }}
            withArrow
            // Hover opens it without the user asking for focus to move, so
            // trapping focus there would pull it away from the form.
            trapFocus={!openOnHover}
            unstable_disableAutoFocus
            openOnHover={openOnHover}
            // Long enough to cross the gap between the icon and the surface.
            mouseLeaveDelay={openOnHover ? 300 : undefined}
            inline
            positioning={{
                position: "below",
                align: "start",
                strategy: "absolute",
                // A little air between the icon and the arrow; Fluent adds
                // the arrow's own height on top of this.
                offset: 4,
            }}
        >
            <PopoverTrigger disableButtonEnhancement>{trigger}</PopoverTrigger>
            {surface}
        </Popover>
    );

    // Nothing to show: no help text (e.g. bound to a column that is empty on
    // this record) and no Learn more link, so no icon at all.
    if (!opensUrlDirectly && !hasContent) {
        return null;
    }

    // Hover mode does not trap focus, so the keyboard can leave the popover
    // (Tab past Close or a link). When focus leaves the icon and the popover
    // both, it closes. Not while the pointer is over them: a click on the help
    // text hands focus to the form around it, and leaving with the pointer
    // closes it anyway (Fluent's hover).
    const closeWhenFocusLeaves = openOnHover
        ? (event: React.FocusEvent) => {
            const root = rootRef.current;
            const next = event.relatedTarget as Node | null;
            if (!root || root.matches(":hover") || (next !== null && root.contains(next))) {
                return;
            }
            changeOpen(false);
        }
        : undefined;

    return (
        <span ref={rootRef} className="rht-root" onBlur={closeWhenFocusLeaves}>
            {opensUrlDirectly && !previewsHelp ? iconButton : popover(iconButton)}
        </span>
    );
};
