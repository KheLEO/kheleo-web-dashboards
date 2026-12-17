"use client";

import { useState } from "react";
import { Activity, ArrowUpRight, MapPin, Radar, ShieldCheck, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";

type DemoView = "athlete" | "organizer" | "scout";
interface DemoMetric {
  label: string;
  value: string;
  detail: string;
}
interface DemoPerspective {
  title: string;
  description: string;
  metrics: readonly DemoMetric[];
}
interface DemoProspect {
  name: string;
  sport: string;
  location: string;
  score: string;
}

const perspectives: Record<DemoView, DemoPerspective> = {
  athlete: {
    title: "Your potential, made visible.",
    description: "A sports passport brings training, fair competition and team discovery together.",
    metrics: [
      {
        label: "Sample GTI",
        value: "76.4",
        detail: "Illustrative score, not a live athlete rating",
      },
      { label: "Practice sessions", value: "12", detail: "Fictional training history" },
      { label: "Nearby competitions", value: "3", detail: "Sample tournament opportunities" },
    ],
  },
  organizer: {
    title: "A clearer view of the field.",
    description:
      "Bring bracket eligibility, team rosters and safety signals into one command center.",
    metrics: [
      { label: "Sample tournament", value: "U-19 Open", detail: "Fictional community competition" },
      { label: "Sample teams", value: "8", detail: "Illustrative bracket participants" },
      { label: "Safety scenario", value: "Paused", detail: "Simulated alert; no live telemetry" },
    ],
  },
  scout: {
    title: "Look beyond the usual pipeline.",
    description: "Discover performance by sport and region, with context beyond a single ranking.",
    metrics: [
      { label: "Sample prospects", value: "3", detail: "Entirely fictional athlete records" },
      { label: "Regions represented", value: "3", detail: "Illustrative grassroots discovery" },
      {
        label: "Scouting approach",
        value: "Evidence-led",
        detail: "Inspect context, not just the score",
      },
    ],
  },
};

const prospects: readonly DemoProspect[] = [
  { name: "Aarav · Sample athlete", sport: "Cricket", location: "Ghaziabad", score: "86.4" },
  { name: "Meera · Sample athlete", sport: "Badminton", location: "Meerut", score: "83.1" },
  { name: "Kabir · Sample athlete", sport: "Football", location: "Lucknow", score: "79.8" },
];

export function DemoExplorer() {
  const [view, setView] = useState<DemoView>("athlete");
  const [search, setSearch] = useState("");
  const perspective = perspectives[view];
  const visibleProspects = prospects.filter((prospect) =>
    `${prospect.name} ${prospect.sport} ${prospect.location}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  return (
    <>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Explore a perspective">
        {(["athlete", "organizer", "scout"] as const).map((role) => (
          <Button
            key={role}
            aria-pressed={view === role}
            variant={view === role ? "primary" : "secondary"}
            onClick={() => setView(role)}
            className="capitalize"
          >
            {role === "athlete" ? (
              <Activity size={16} />
            ) : role === "organizer" ? (
              <Trophy size={16} />
            ) : (
              <Radar size={16} />
            )}
            {role}
          </Button>
        ))}
      </div>

      <section className="mt-8" aria-live="polite" aria-atomic="true">
        <p className="eyebrow">{view} perspective · sample data</p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          {perspective.title}
        </h2>
        <p className="mt-3 max-w-2xl leading-7 text-muted-foreground">{perspective.description}</p>
        <div className="mt-7 grid gap-4 sm:grid-cols-3">
          {perspective.metrics.map((metric) => (
            <article className="rounded-xl border bg-secondary/40 p-5" key={metric.label}>
              <h3 className="text-sm text-muted-foreground">{metric.label}</h3>
              <p className="mt-3 break-words text-3xl font-semibold text-primary">{metric.value}</p>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">{metric.detail}</p>
            </article>
          ))}
        </div>
      </section>

      {view === "athlete" && (
        <section className="mt-7 grid gap-5 md:grid-cols-2" aria-label="Sample athlete workspace">
          <article className="panel">
            <ShieldCheck className="text-primary" aria-hidden="true" />
            <h3 className="mt-4 text-xl font-semibold">One passport. A longer sporting story.</h3>
            <p className="mt-3 leading-7 text-muted-foreground">
              A verified identity links competition outcomes and practice evidence to the same
              athlete. This preview contains no identity records or personal documents.
            </p>
            <dl className="mt-5 space-y-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt>Sample sport</dt>
                <dd>Cricket</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Sample role</dt>
                <dd>All-rounder</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Example next step</dt>
                <dd>Find a local bracket</dd>
              </div>
            </dl>
          </article>
          <article className="panel">
            <Activity className="text-primary" aria-hidden="true" />
            <h3 className="mt-4 text-xl font-semibold">Practice stays on your device.</h3>
            <p className="mt-3 leading-7 text-muted-foreground">
              The signed-in drill studio uses local pose analysis for technique feedback. This demo
              does not request camera permission or upload video.
            </p>
            <ol className="mt-5 space-y-3 text-sm">
              <li>01 · Choose a supported sport and drill.</li>
              <li>02 · Position the camera and complete your movement.</li>
              <li>03 · Review feedback before submitting validated practice evidence.</li>
            </ol>
          </article>
        </section>
      )}

      {view === "organizer" && (
        <section className="mt-7 grid gap-5 md:grid-cols-2" aria-label="Sample organizer workspace">
          <article className="panel border-amber-500/50">
            <p className="text-sm font-semibold text-amber-600 dark:text-amber-400">
              Simulated safety scenario
            </p>
            <h3 className="mt-3 text-xl font-semibold">Pause the match. Check the athlete.</h3>
            <p className="mt-3 leading-7 text-muted-foreground">
              An example wearable signal raises a match-pause alert for field staff. Acknowledgement
              and human clearance are separate decisions. No medical staff are dispatched by this
              preview.
            </p>
            <p className="mt-5 rounded-lg border p-4 text-sm">
              Read-only example · no sensor is connected · no live match is affected.
            </p>
          </article>
          <article className="panel">
            <Trophy className="text-primary" aria-hidden="true" />
            <h3 className="mt-4 text-xl font-semibold">Fair entry, before the first whistle.</h3>
            <p className="mt-3 leading-7 text-muted-foreground">
              Tournament brackets compare an athlete’s verified skill level with entry requirements.
              Complementary free-agent roles help solo players find a balanced team.
            </p>
            <p className="mt-5 text-sm text-muted-foreground">
              Registrations, matchmaking and safety controls remain available only in authorized
              workspaces.
            </p>
          </article>
        </section>
      )}

      {view === "scout" && (
        <section className="panel mt-7" aria-label="Sample scouting workspace">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h3 className="text-xl font-semibold">Grassroots discovery</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Fictional prospects for exploring the scouting workflow.
              </p>
            </div>
            <label className="field w-full sm:w-72">
              Search sample prospects
              <input
                className="control"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Sport, region or sample name"
              />
            </label>
          </div>
          <ul className="mt-6 space-y-3">
            {visibleProspects.map((prospect) => (
              <li
                className="flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4"
                key={prospect.name}
              >
                <div>
                  <p className="font-semibold">{prospect.name}</p>
                  <p className="mt-2 flex items-center gap-1 text-sm text-muted-foreground">
                    <MapPin size={14} aria-hidden="true" />
                    {prospect.location} · {prospect.sport}
                  </p>
                </div>
                <p className="text-sm">
                  Sample GTI <strong className="ml-2 text-xl text-primary">{prospect.score}</strong>
                </p>
              </li>
            ))}
          </ul>
          {visibleProspects.length === 0 && (
            <p className="mt-5 text-sm" role="status">
              No sample prospects match your search.
            </p>
          )}
          <p className="mt-5 flex items-center gap-2 text-xs text-muted-foreground">
            <ArrowUpRight size={14} aria-hidden="true" />
            Scores are illustrative examples, not evaluated live performance.
          </p>
        </section>
      )}
    </>
  );
}
