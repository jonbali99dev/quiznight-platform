"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Coffee, X } from "lucide-react";
export function Brand({
  linked = true,
  creator = false,
}: {
  linked?: boolean;
  creator?: boolean;
}) {
  const content = (
    <>
      <img
        className="brand-sydney"
        src="/brand/slurpsup-sydney.svg"
        alt="SlurpsUp Sydney"
      />
      {creator && <small>CREATOR</small>}
    </>
  );
  return linked ? (
    <a href="/" className="brand">
      {content}
    </a>
  ) : (
    <div className="brand">{content}</div>
  );
}
export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="notice" role="status">
      {children}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  focusInput = true,
  scrollPosition,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  focusInput?: boolean;
  scrollPosition?: { current: number };
}) {
  const root = useRef<HTMLElement>(null),
    close = useRef(onClose);
  const handleClose = () => {
    if (root.current && scrollPosition)
      scrollPosition.current = root.current.scrollTop;
    onClose();
  };
  close.current = handleClose;
  useEffect(() => {
    const dialog = root.current;
    const owner = dialog?.ownerDocument || document;
    const previous = owner.activeElement as HTMLElement | null;
    const focusable = () =>
      Array.from(
        root.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],iframe",
        ) ?? [],
      );
    const listener = (e: KeyboardEvent) => {
      const dialogs = owner.querySelectorAll(
        '[role="dialog"][aria-modal="true"]',
      );
      if (dialogs[dialogs.length - 1] !== root.current) return;
      if (e.key === "Escape") close.current();
      if (e.key === "Tab") {
        const items = focusable(),
          first = items[0],
          last = items.at(-1);
        if (e.shiftKey && owner.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && owner.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    owner.addEventListener("keydown", listener);
    const old = owner.body.style.overflow;
    owner.body.style.overflow = "hidden";
    (
      (focusInput ? root.current?.querySelector<HTMLElement>("input") : null) ??
      focusable()[0]
    )?.focus();
    if (dialog && scrollPosition) dialog.scrollTop = scrollPosition.current;
    return () => {
      owner.removeEventListener("keydown", listener);
      owner.body.style.overflow = old;
      previous?.focus();
    };
  }, []);
  return (
    <div className="modal-backdrop" onClick={handleClose}>
      <section
        ref={root}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="section-heading">
          <h2>{title}</h2>
          <button
            className="icon-button"
            onClick={handleClose}
            aria-label="Close"
          >
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export function Countdown({
  deadline,
  serverTime,
  onExpire,
}: {
  deadline: string | null;
  serverTime: string;
  onExpire?: () => void;
}) {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!deadline) {
      setRemaining(0);
      return;
    }
    const offset = new Date(serverTime).getTime() - Date.now();
    let expired = false;
    const tick = () => {
      const n = Math.max(
        0,
        Math.ceil((new Date(deadline).getTime() - Date.now() - offset) / 1000),
      );
      setRemaining(n);
      if (n === 0 && !expired) {
        expired = true;
        onExpire?.();
      }
    };
    tick();
    const t = setInterval(tick, 200);
    return () => clearInterval(t);
  }, [deadline, serverTime, onExpire]);
  return (
    <span
      className={`countdown ${remaining > 0 && remaining <= 5 ? "urgent" : ""}`}
    >
      {remaining}
      <small>sec</small>
    </span>
  );
}
export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <Coffee size={36} />
      <h2>{title}</h2>
      <p>{body}</p>
      {action}
    </div>
  );
}
export function External({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="button secondary"
    >
      {children}
      <ArrowUpRight size={16} />
    </a>
  );
}
