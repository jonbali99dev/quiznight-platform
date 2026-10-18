"use client";
import type { ReactNode } from "react";
import { ArrowUpRight, CheckCircle2, Copy, Radio, Trash2 } from "lucide-react";
import {
  eventTypeLabels,
  type EventType,
  type HostedEvent,
} from "@/lib/events";

export function SetupCard({
  title,
  type,
  date,
  cover,
  edit,
  onEdit,
  editHref,
  onHost,
  onDuplicate,
  onDelete,
  disabled,
}: {
  title: string;
  type: EventType;
  date: string;
  cover: ReactNode;
  edit: ReactNode;
  onHost: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  disabled: boolean;
  onEdit?: () => void;
  editHref?: string;
}) {
  return (
    <article className="deck-card">
      <div className="setup-cover">{cover}</div>
      <div className="deck-info">
        <div>
          <button
            className="icon-button"
            aria-label={`Duplicate ${title}`}
            disabled={disabled}
            onClick={onDuplicate}
          >
            <Copy size={16} />
          </button>
        </div>
        <span className="badge">{eventTypeLabels[type]}</span>
        <h3>
          {onEdit ? (
            <button onClick={onEdit}>{title}</button>
          ) : (
            <a href={editHref}>{title}</a>
          )}
        </h3>
        <p>Updated {new Date(date).toLocaleDateString("en-AU")}</p>
        <div className="card-actions">
          {edit}
          <button
            className="button primary"
            disabled={disabled}
            onClick={onHost}
          >
            Host
            <ArrowUpRight size={15} />
          </button>
          <button
            className="icon-button"
            aria-label={`Delete ${title}`}
            disabled={disabled}
            onClick={onDelete}
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>
    </article>
  );
}
export function HostedEventRow({
  event,
  onDelete,
  disabled,
}: {
  event: HostedEvent;
  onDelete: () => void;
  disabled: boolean;
}) {
  const completed = event.status === "completed";
  return (
    <article className="event-row">
      <span
        className={`event-icon ${completed ? "complete" : ""}`}
        aria-label={completed ? "Hosted complete" : "Hosting"}
      >
        {completed ? <CheckCircle2 /> : <Radio />}
      </span>
      <div className="event-details">
        <span className="badge">{eventTypeLabels[event.type]}</span>
        <h3>
          <a href={event.href}>{event.title}</a>
        </h3>
        <p>
          <time dateTime={event.createdAt}>
            {new Date(event.createdAt).toLocaleString("en-AU", {
              day: "numeric",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              timeZoneName: "short",
            })}
          </time>
        </p>
        <small>
          Code {event.code}
          {!completed && event.phase === "closed"
            ? " · Submissions closed"
            : !completed && ["draft", "lobby"].includes(event.phase)
              ? " · Waiting to start"
              : ""}
        </small>
      </div>
      <a
        href={event.href}
        className={`button hosted-status ${completed ? "completed" : "live"}`}
      >
        {completed ? "Completed" : "Live"}
        <ArrowUpRight size={15} />
      </a>
      <button
        className="icon-button"
        aria-label={`Delete hosted ${event.title}`}
        disabled={disabled}
        onClick={onDelete}
      >
        <Trash2 size={16} />
      </button>
    </article>
  );
}
