"use client";

import { Button, Panel } from "@mettles/ui";
import { useActionState, useState } from "react";
import { submitRemove } from "./actions";

export function RemoveForm({ sites, toFit }: { sites: { id: string; domain: string }[]; toFit: number }) {
  const [message, action, pending] = useActionState(submitRemove, "");
  const [selected, setSelected] = useState(0);
  const remaining = Math.max(0, toFit - selected);
  const label = `${selected} ${selected === 1 ? "site" : "sites"}`;
  return (
    <form action={action} className="site-removal" onChange={event => setSelected(new FormData(event.currentTarget).getAll("site").length)}>
      <fieldset>
        <legend className="site-legend">Select sites</legend>
        {sites.map(site => (
          <label key={site.id}>
            <input type="checkbox" name="site" value={site.id} />
            <span><code>{site.domain}</code><small>Waiting for the first check</small></span>
          </label>
        ))}
      </fieldset>
      <div>
        <Panel>
          <h2><span role="status">{selected} selected</span></h2>
          {toFit > 0 && <p>{remaining ? `Choose ${remaining} more to fit the Solo plan.` : "This selection fits the Solo plan."}</p>}
          {message && <p role="alert">{message}</p>}
          <details>
            <summary>{selected ? `Remove ${label}` : "Remove sites"}</summary>
            <div>
              <p>This stops their checks and deletes their history. It can&apos;t be undone.</p>
              <Button type="submit" className="site-delete" disabled={pending}>{selected ? `Remove ${label} now` : "Remove selected sites"}</Button>
            </div>
          </details>
        </Panel>
      </div>
    </form>
  );
}
