"use client";
import { eventThemeProps } from "@/lib/event-themes";
import { useEffect, useState } from "react";
import { client } from "@/lib/supabase";
import type { TastingResults, TastingStanding } from "@/lib/tasting";
import { Brand, Notice } from "./ui";
import { TastingResultsView, TastingStandings } from "./tastings/tasting-results";
export function PublicResults({ token }: { token: string }) {
  const [report, setReport] = useState<{
      eventTheme?: string;
      title: string;
      standings: TastingStanding[];
      summary: TastingResults;
    } | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error } = await client("display")
          .rpc("event_results", { token })
          .abortSignal(AbortSignal.timeout(12000));
        if (error) throw Error(error.message);
        if (active) setReport(data);
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);
  return (
    <main className="tasting-page event-themed" {...eventThemeProps(report?.eventTheme)}>
      <Brand linked={false} />
      {error ? (
        <Notice>{error}</Notice>
      ) : report ? (
        <>
          <h1>{report.title}</h1>
          <section className="tasting-panel">
            <h2>Standings</h2>
            <TastingStandings standings={report.standings} />
          </section>
          {report.summary?.samples.length > 0 && (
            <TastingResultsView summary={report.summary} />
          )}
        </>
      ) : (
        <p>Opening results…</p>
      )}
    </main>
  );
}
