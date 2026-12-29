import type { LinkProblem } from "@mettles/core/link-pages";
import { ButtonLink } from "@mettles/ui";
import type { SiteIssue } from "@mettles/core/watching";
import { ShareSteps, Steps } from "../../../r/[key]/fix-components";
import { foundWhen, issueTitle } from "../watch-copy";
import { actOnLink, checkPage } from "./links/actions";
import { WatchButton } from "./watch-button";

const steps = [
  "Open the page in the site’s editor.",
  "Point missing links to the current page or file.",
  "Ask whether the destination changes were planned. If they weren’t, restore the earlier links.",
];

function linkAddress(value: string) {
  const url = new URL(value);
  return url.hostname + (url.pathname === "/" ? "" : url.pathname) + url.search;
}

function description(problem: LinkProblem) {
  const text = problem.text || linkAddress(problem.url);
  if (problem.kind === "new_destination") return `“${text}” goes to a different website`;
  return `“${text}” leads to a missing ${problem.kind === "link_missing_file" ? "file" : "page"}`;
}

export function LinkFix({ issue, domain, timeZone, at }: {
  issue: SiteIssue; domain: string; timeZone: string; at: Date;
}) {
  if (issue.after.type !== "links") return null;
  const { problems } = issue.after;
  const first = problems[0];
  const multiplePages = new Set(problems.map(problem => problem.pageId)).size > 1;
  const title = issueTitle(issue, at);

  return <article id={`issue-${issue.id}`} className="watch-fix">
    <p className="watch-fix-urgency"><span className="watch-mark problem" aria-hidden="true">!</span>
      Fix this week, found {foundWhen(issue.openedAt, at, timeZone)}
    </p>
    <h2>{title}</h2>
    <p className="watch-fix-why">Visitors may be unable to open a page or file, or may end up somewhere unexpected.</p>
    <ul className="watch-reads">
      {problems.map(problem => <li key={problem.linkId}>
        <div>
          <strong>{description(problem)}</strong>
          <div>{problem.kind === "new_destination" && problem.after
            ? `Was ${problem.before ? linkAddress(problem.before) : "the earlier site"}. Now ${linkAddress(problem.after)}.`
            : `${linkAddress(problem.url)}: ${problem.statusCode ? `HTTP ${problem.statusCode}` : "not found"}`}</div>
        </div>
        <form action={actOnLink.bind(null, domain, problem.pageId, problem.linkId, problem.kind === "new_destination" ? "expected" : "ignore")}>
          <WatchButton>{problem.kind === "new_destination" ? "This was expected" : "Ignore this link"}</WatchButton>
        </form>
      </li>)}
    </ul>
    <Steps steps={steps} />
    <div className="watch-actions">
      {first && (multiplePages ?
        <ButtonLink variant="dark" href={`/app/sites/${encodeURIComponent(domain)}/links?page=${first.pageId}`}>Check affected pages</ButtonLink>
        : <form action={checkPage.bind(null, domain, first.pageId, true)}>
          <WatchButton variant="dark" busy="Checking…">I fixed it, check now</WatchButton>
        </form>)}
      <ShareSteps title={`${title} · ${domain}`} steps={steps} />
    </div>
  </article>;
}
