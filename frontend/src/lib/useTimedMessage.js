import { useCallback, useEffect, useRef, useState } from "react";

// Admin confirmation banners stay visible for 8 seconds, then fade out and clear.
export const ADMIN_MESSAGE_DURATION_MS = 8000;

/**
 * State helper for temporary success/info messages.
 * Returns [message, setMessage, messageKey]. The key changes for every new
 * message so repeating the same text still restarts the fade/timer.
 */
export function useTimedMessage(duration = ADMIN_MESSAGE_DURATION_MS) {
  const [state, setState] = useState({ text: "", id: 0 });
  const seq = useRef(0);

  useEffect(() => {
    if (!state.text) return undefined;
    const timer = setTimeout(() => {
      setState((current) => (current.id === state.id ? { text: "", id: 0 } : current));
    }, duration);
    return () => clearTimeout(timer);
  }, [state, duration]);

  const setMessage = useCallback((value) => {
    const text = value || "";
    if (!text) {
      setState({ text: "", id: 0 });
      return;
    }
    seq.current += 1;
    setState({ text, id: seq.current });
  }, []);

  return [state.text, setMessage, state.id];
}
