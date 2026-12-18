import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "../Button";

/**
 * "Privacy choices" footer link and its one-switch panel (GOL-4080). The opt-out
 * model Josh approved on GOL-4074: no banner; a link in every footer opens this
 * panel; one switch, "Measurement and advertising cookies"; the choice is
 * remembered on this device.
 *
 * The panel owns only the stored choice. @grove/analytics reads the same
 * storage key and listens for the same event, so the design system never
 * imports the analytics layer (@grove/analytics consent.test.ts pins the two
 * strings). A browser sending Global Privacy Control or Do Not Track is already
 * opted out, so the switch shows "Off" and is locked, with the reason.
 *
 * A native <dialog> opened with showModal(): focus moves in, Escape closes, the
 * page behind is inert, and focus returns to the link on close.
 */
const STORAGE_KEY = "grove-privacy-choices";
const CHOICE_EVENT = "grove:privacy-choices";

export interface PrivacyChoicesProps {
  /** Where "Read the privacy notice" points. */
  privacyHref?: string;
  /** Link text in the footer. */
  label?: string;
  className?: string;
}

function readStored(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return false;
  }
}

function browserSignalOff(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl === true || nav.doNotTrack === "1";
}

export function PrivacyChoices({
  privacyHref = "/privacy",
  label = "Privacy choices",
  className = "",
}: PrivacyChoicesProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [on, setOn] = useState(true);
  const [locked, setLocked] = useState(false);
  const [saved, setSaved] = useState(false);
  const titleId = useId();
  const descId = useId();
  const hintId = useId();

  // Read device state only when opening: nothing runs on page load.
  const open = useCallback(() => {
    const signal = browserSignalOff();
    setLocked(signal);
    setOn(!signal && readStored());
    setSaved(false);
    dialogRef.current?.showModal();
  }, []);

  const toggle = useCallback(() => {
    if (locked) return;
    const next = !on;
    setOn(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
    } catch {
      // Storage blocked: the choice applies to this page only.
    }
    window.dispatchEvent(new CustomEvent(CHOICE_EVENT, { detail: { marketing: next } }));
    setSaved(true);
  }, [locked, on]);

  // Clicking the backdrop (the dialog element itself, outside the card) closes.
  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    const onClick = (e: MouseEvent) => {
      if (e.target === d) d.close();
    };
    d.addEventListener("click", onClick);
    return () => d.removeEventListener("click", onClick);
  }, []);

  const state = locked
    ? "Your browser is sending a Global Privacy Control or Do Not Track signal, so these stay off. You don't need to do anything."
    : on
      ? "You can turn this off at any time."
      : "Google and Meta tags won't load here.";
  const hint = saved ? `Saved on this device. ${state}` : state;

  return (
    <>
      <button
        type="button"
        className={`grove-privacy-choices__link ${className}`.trim()}
        onClick={open}
        aria-haspopup="dialog"
      >
        {label}
      </button>
      <dialog
        ref={dialogRef}
        className="grove-privacy-choices"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className="grove-privacy-choices__card">
          <h2 id={titleId} className="grove-privacy-choices__title">
            Privacy choices
          </h2>
          <p id={descId} className="grove-privacy-choices__desc">
            We use Google Analytics to see which pages and posts are useful. On some of our sites
            we also use the Meta Pixel to measure our ads. Both set cookies, and they only run for
            visitors in the United States.
          </p>

          <div className="grove-privacy-choices__row">
            <span className="grove-privacy-choices__label" id={`${hintId}-label`}>
              Measurement and advertising cookies
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-labelledby={`${hintId}-label`}
              aria-describedby={hintId}
              disabled={locked}
              onClick={toggle}
              className="grove-privacy-choices__switch"
              data-on={on ? "true" : "false"}
            >
              <span className="grove-privacy-choices__track" aria-hidden="true">
                <span className="grove-privacy-choices__thumb" />
              </span>
              <span className="grove-privacy-choices__state">{on ? "On" : "Off"}</span>
            </button>
          </div>
          {/* Polite live region: after a toggle, screen readers hear "Saved on
              this device." plus what the new state means. */}
          <p id={hintId} className="grove-privacy-choices__hint" aria-live="polite">
            {hint}
          </p>

          <div className="grove-privacy-choices__footer">
            <a href={privacyHref} className="grove-privacy-choices__notice">
              Read the privacy notice
            </a>
            <Button type="button" variant="primary" size="sm" onClick={() => dialogRef.current?.close()}>
              Done
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
