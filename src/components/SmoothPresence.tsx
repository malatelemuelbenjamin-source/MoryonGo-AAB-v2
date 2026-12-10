import React, { useEffect, useRef, useState } from "react";

export type PresencePhase = "enter" | "exit";

/**
 * Keeps a boolean-controlled overlay mounted briefly during its exit animation
 * so CSS exit transitions complete cleanly before DOM removal.
 */
export function useDelayedPresence(
  open: boolean,
  exitMs = 165
): { shouldRender: boolean; phase: PresencePhase } {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setMounted(false);
    }, exitMs);
    return () => window.clearTimeout(timer);
  }, [open, exitMs]);

  return {
    shouldRender: open || mounted,
    phase: open ? "enter" : "exit"
  };
}

export interface TransitionSlotState {
  currentKey: string | null;
  currentNode: React.ReactNode;
  exitingKey: string | null;
  exitingNode: React.ReactNode;
  exitingSeq: number;
}

/**
 * Tracks the active keyed view and preserves a snapshot of the departing view
 * for `exitMs` milliseconds so enter and exit transitions can play concurrently.
 */
export function useTransitionSlot(
  activeKey: string | null,
  activeNode: React.ReactNode,
  exitMs = 180
): TransitionSlotState {
  const prevRef = useRef<{ key: string | null; node: React.ReactNode }>({
    key: activeKey,
    node: activeNode
  });
  const seqRef = useRef(0);
  const [exiting, setExiting] = useState<{
    key: string;
    node: React.ReactNode;
    seq: number;
  } | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    if (prev.key !== activeKey) {
      if (prev.key && prev.node) {
        seqRef.current += 1;
        setExiting({ key: prev.key, node: prev.node, seq: seqRef.current });
      }
      prevRef.current = { key: activeKey, node: activeNode };
    } else {
      prevRef.current = { key: activeKey, node: activeNode };
    }
  }, [activeKey, activeNode]);

  useEffect(() => {
    if (!exiting) return;
    const timer = window.setTimeout(() => {
      setExiting((cur) => (cur && cur.seq === exiting.seq ? null : cur));
    }, exitMs);
    return () => window.clearTimeout(timer);
  }, [exiting, exitMs]);

  return {
    currentKey: activeKey,
    currentNode: activeNode,
    exitingKey: exiting ? exiting.key : null,
    exitingNode: exiting ? exiting.node : null,
    exitingSeq: exiting ? exiting.seq : 0
  };
}
