import { readClientReport } from "@mettles/core/reports";
import { PlainTable } from "@mettles/ui";
import { notFound } from "next/navigation";
import "./public-report.css";

export const metadata = { title: "Client report | Mettles", robots: { index: false, follow: false } };

export default async function ClientReportPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const report = await readClientReport(key);
  if (!report) notFound();
  const open = report.readings.some(reading => reading.state === "problem");
  const fullDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: report.timeZone });
  const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: report.timeZone });
  return <main className="client-report">
    <header className="client-report-hero">
      <div className="client-report-width">
        <p>Domain report, {fullDate.format(report.publishedAt)}</p>
        <h1>{report.domain} {open ? "has checks that need attention" : "has no open issues"}</h1>
        <p className="client-report-by">Shared by {report.name}</p>
      </div>
    </header>
    <div className="client-report-width client-report-body">
      <section aria-labelledby="client-report-readings">
        <h2 id="client-report-readings">What’s being watched</h2>
        <ul>{report.readings.map(reading => <li key={reading.label}>
          <span className={`client-report-mark ${reading.state}`} aria-hidden="true">
            {reading.state === "good" ? "✓" : reading.state === "problem" ? "!" : "–"}
          </span>
          <div><strong>{reading.label}</strong><br />{reading.text}</div>
        </li>)}</ul>
      </section>
      <section aria-labelledby="client-report-history">
        <h2 id="client-report-history">Changes in the last 30 days</h2>
        {report.changes.length
          ? <PlainTable label="Changes in the last 30 days" columns={["Change", "What it means", "Date"]}
            rows={report.changes.map(change => [change.title, change.impact, shortDate.format(change.at)])} />
          : <p>No changes in the included checks.</p>}
      </section>
      <footer>This read-only report covers the checks shown for one domain. Passing these checks doesn’t guarantee that mail reaches the inbox.
        The person who shared this link can turn it off. Made with <a href="/">Mettles</a>.</footer>
    </div>
  </main>;
}
