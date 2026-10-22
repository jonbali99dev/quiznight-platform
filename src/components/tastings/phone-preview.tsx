"use client";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

// A separate viewport keeps mobile breakpoints and fixed reference drawers accurate.
export function PhonePreview({ children }: { children: ReactNode }) {
  const [body, setBody] = useState<HTMLElement | null>(null);
  return (
    <>
      <iframe
        className="tasting-phone-frame"
        title="Participant phone"
        srcDoc={
          '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body></body></html>'
        }
        onLoad={(event) => {
          const doc = event.currentTarget.contentDocument;
          if (!doc) return;
          document
            .querySelectorAll('link[rel="stylesheet"], style')
            .forEach((style) => {
              doc.head.appendChild(style.cloneNode(true));
            });
          doc.documentElement.lang = "en";
          setBody(doc.body);
        }}
      />
      {body && createPortal(children, body)}
    </>
  );
}
