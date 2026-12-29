import type { MonitorKind, SiteDetail } from "@mettles/core/watching";
import { removeThisSite, saveSettings, togglePause } from "./actions";
import { startSiteProof } from "./prove/actions";
import { WatchButton } from "./watch-button";
import { Button } from "@mettles/ui";

const choices: ReadonlyArray<[MonitorKind, string]> = [
  ["records", "Mail and DNS"], ["certificate", "Certificate"], ["web", "Redirects and availability"], ["links", "Links"], ["security", "Security headers"],
];

export function SiteSettings({ detail, expanded }: { detail: SiteDetail; expanded: boolean }) {
  const { site, settings } = detail;
  const domain = site.domain;
  return (
    <aside id="site-settings" className="watch-settings" aria-label="Settings for this site">
      <details open={expanded || undefined}>
        <summary><h2>Settings for this site</h2></summary>
        <form action={saveSettings.bind(null, domain)}>
          <fieldset>
            <legend>What we check</legend>
            {choices.filter(([kind]) => kind !== "links" || settings.some(row => row.kind === kind)).map(([kind, label]) => <label className="watch-option" key={kind}>
              <input type="checkbox" name="monitor" value={kind} defaultChecked={settings.some(row => row.kind === kind && row.enabled)} />
              {label}
            </label>)}
          </fieldset>
          <label htmlFor="watch-dkim">DKIM selector</label>
          <input id="watch-dkim" name="selector" type="text" maxLength={253} defaultValue={site.dkimSelector ?? ""} autoCapitalize="none" spellCheck={false} />
          <WatchButton variant="dark">Save</WatchButton>
        </form>
        <form action={togglePause.bind(null, domain, !site.pausedAt)} className="watch-pause">
          <WatchButton>{site.pausedAt ? "Resume alerts for this site" : "Pause alerts for this site"}</WatchButton>
        </form>
        <form action={startSiteProof.bind(null, domain, undefined)} className="watch-pause">
          <WatchButton>Prove you control this site</WatchButton>
        </form>
        <section className="watch-remove">
          <h3>Remove this site</h3>
          <p>This stops all checks for {domain} and deletes its history.</p>
          <details>
            <summary className="button button-outline">Remove site</summary>
            <form action={removeThisSite.bind(null, domain)}>
              <h3>Remove {domain}?</h3>
              <Button variant="dark" type="submit">Remove this site now</Button>
            </form>
          </details>
        </section>
      </details>
    </aside>
  );
}
