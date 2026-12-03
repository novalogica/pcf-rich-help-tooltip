import * as React from "react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

export interface ScrollAreaProps {
    /** Already sanitized markup for the scrolling content. */
    html: string;
}

interface Thumb {
    top: number;
    height: number;
}

const MIN_THUMB_HEIGHT = 24;

/**
 * A scroll container with its own thin scrollbar, because inside the form
 * Edge may ignore scrollbar styling or hide the bar. Drawn here, it sits under
 * the close button. Wheel, touch and keyboard scrolling stay native; the thumb
 * adds dragging.
 */
export const ScrollArea = ({ html }: ScrollAreaProps): React.ReactElement => {
    const contentRef = useRef<HTMLDivElement>(null);
    const trackRef = useRef<HTMLDivElement>(null);
    const [thumb, setThumb] = useState<Thumb | null>(null);
    const [dragging, setDragging] = useState(false);

    const update = useCallback(() => {
        const content = contentRef.current;
        const track = trackRef.current;
        if (!content || !track) {
            return;
        }
        const { scrollHeight, clientHeight, scrollTop } = content;
        const trackHeight = track.clientHeight;
        if (scrollHeight <= clientHeight + 1 || trackHeight <= 0) {
            setThumb(null);
            return;
        }
        const height = Math.max(MIN_THUMB_HEIGHT, (clientHeight / scrollHeight) * trackHeight);
        const top = (scrollTop / (scrollHeight - clientHeight)) * (trackHeight - height);
        // Same thumb, same object: React then skips the re-render, which matters
        // while the popover is still animating in.
        setThumb((prev) => (prev !== null && prev.top === top && prev.height === height ? prev : { top, height }));
    }, []);

    // Before paint, so the thumb is there in the first frame instead of
    // re-rendering the surface mid-animation.
    useLayoutEffect(() => {
        const content = contentRef.current;
        if (!content) {
            return undefined;
        }
        update();

        // Images load after the first render and change scrollHeight without
        // resizing the container, so they need their own trigger.
        content.addEventListener("load", update, true);
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
        observer?.observe(content);
        if (trackRef.current) {
            observer?.observe(trackRef.current);
        }
        return () => {
            content.removeEventListener("load", update, true);
            observer?.disconnect();
        };
    }, [update, html]);

    const onThumbPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
        const content = contentRef.current;
        const track = trackRef.current;
        if (!content || !track || !thumb) {
            return;
        }
        event.preventDefault();
        const target = event.currentTarget;
        target.setPointerCapture(event.pointerId);
        setDragging(true);

        const startY = event.clientY;
        const startScroll = content.scrollTop;
        const ratio = (content.scrollHeight - content.clientHeight) / (track.clientHeight - thumb.height);

        const onMove = (move: PointerEvent): void => {
            content.scrollTop = startScroll + (move.clientY - startY) * ratio;
        };
        const onUp = (): void => {
            setDragging(false);
            target.removeEventListener("pointermove", onMove);
            target.removeEventListener("pointerup", onUp);
            target.removeEventListener("pointercancel", onUp);
        };
        target.addEventListener("pointermove", onMove);
        target.addEventListener("pointerup", onUp);
        target.addEventListener("pointercancel", onUp);
    };

    return (
        <div className="rht-scroll">
            <div
                ref={contentRef}
                className="rht-content"
                onScroll={update}
                dangerouslySetInnerHTML={{ __html: html }}
            />
            <div ref={trackRef} className="rht-scrollbar" aria-hidden="true">
                {thumb !== null && (
                    <div
                        className={dragging ? "rht-scrollbar-thumb rht-scrollbar-thumb-active" : "rht-scrollbar-thumb"}
                        style={{ height: thumb.height, transform: `translateY(${thumb.top}px)` }}
                        onPointerDown={onThumbPointerDown}
                    />
                )}
            </div>
        </div>
    );
};
