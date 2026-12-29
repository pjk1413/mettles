"use client";

import type { JobSchedule } from "@mettles/core/jobs";
import { Button, ButtonLink, Panel } from "@mettles/ui";
import { useActionState, useId, useState } from "react";
import { CopyText } from "../../r/[key]/result-actions";
import { type JobFormState, rotateJob } from "./actions";

type JobFields = { name?: string; siteId?: string | null; schedule?: JobSchedule; grace?: number };
type SiteChoice = { id: string; domain: string };
const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Setup({ command, heading }: { command: string; heading: string }) {
  return <div className="job-command">
    <h2>{heading}</h2>
    <code>{command}</code>
    <CopyText text={command} label="Copy line" variant="outline" />
    <p>Not using a script? Anything that can open a web address works.</p>
    <p>Keep the address private. A check-in tells us that the job ran.</p>
  </div>;
}

export function JobForm({ action, sites, timeZone, defaults, edit = false }: {
  action: (state: JobFormState, form: FormData) => Promise<JobFormState>;
  sites: SiteChoice[]; timeZone: string; defaults?: JobFields; edit?: boolean;
}) {
  const [result, submit, pending] = useActionState(action, {});
  const [frequency, setFrequency] = useState<JobSchedule["frequency"]>(defaults?.schedule?.frequency ?? "daily");
  const id = useId();
  if (result.command && result.jobId) return <div className="job-columns">
    <div>
      <Setup command={result.command} heading="Add this to the end of the script" />
      <ButtonLink href={`/app/jobs/${result.jobId}`}>Open this job</ButtonLink>
    </div>
    <Waiting />
  </div>;
  return <div className="job-columns">
    <form action={submit} className="job-form">
      {!edit && <h2>When does it run?</h2>}
      <label htmlFor={id + "-name"}>Name</label>
      <input id={id + "-name"} name="name" defaultValue={defaults?.name} placeholder="Nightly backup" maxLength={100} required />
      <label htmlFor={id + "-site"}>Site (optional)</label>
      <select id={id + "-site"} name="siteId" defaultValue={defaults?.siteId ?? ""}>
        <option value="">No site</option>
        {sites.map(site => <option key={site.id} value={site.id}>{site.domain}</option>)}
      </select>
      <div className="job-fields">
        <div>
          <label htmlFor={id + "-frequency"}>Runs</label>
          <select id={id + "-frequency"} name="frequency" value={frequency}
            onChange={event => setFrequency(event.target.value as JobSchedule["frequency"])}>
            <option value="daily">Every day</option>
            <option value="hourly">Every hour</option>
            <option value="weekly">Every week</option>
            <option value="monthly">Every month</option>
          </select>
        </div>
        {frequency === "hourly" ? <div>
          <label htmlFor={id + "-hourly"}>Minute of the hour</label>
          <input id={id + "-hourly"} name="hourlyMinute" type="number" min={0} max={59} required
            defaultValue={Number(defaults?.schedule?.time.split(":")[1] ?? 0)} />
        </div> : <div>
          <label htmlFor={id + "-time"}>At</label>
          <input id={id + "-time"} name="time" type="time" defaultValue={defaults?.schedule?.time ?? "02:00"} required />
        </div>}
      </div>
      {frequency === "weekly" && <>
        <label htmlFor={id + "-weekday"}>Day of the week</label>
        <select id={id + "-weekday"} name="weekday" defaultValue={defaults?.schedule?.weekday ?? 1}>
          {days.map((day, value) => <option value={value} key={day}>{day}</option>)}
        </select>
      </>}
      {frequency === "monthly" && <>
        <label htmlFor={id + "-month"}>Day of the month</label>
        <input id={id + "-month"} name="monthDay" type="number" min={1} max={31} defaultValue={defaults?.schedule?.monthDay ?? 1} required />
      </>}
      <p className="job-help">Times use {timeZone}.</p>
      <label htmlFor={id + "-grace"}>Alert me if it’s late by</label>
      <select id={id + "-grace"} name="grace" defaultValue={defaults?.grace ?? 30}>
        <option value={30}>30 minutes</option>
        <option value={5}>5 minutes</option>
        <option value={120}>2 hours</option>
      </select>
      {!edit && <section className="job-setup-preview">
        <h2>Add this to the end of the script</h2>
        <code>curl -fsS https://mettles.dev/ping/your-job-key</code>
        <p>Save the job to get the private address for this command.</p>
      </section>}
      {result.error && <p role="alert" className="job-error">{result.error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : edit ? "Save changes to job" : "Save job"}</Button>
    </form>
    {!edit && <Waiting />}
  </div>;
}

function Waiting() {
  return <div>
    <Panel className="job-waiting">
      <h2><span className="watch-mark quiet" aria-hidden="true">–</span> Waiting for the first check-in</h2>
      <p>Run the job once to test it. Alerts start after we’ve heard from it.</p>
    </Panel>
    <p className="job-help">Keep the address private. A check-in tells us that the job ran.</p>
  </div>;
}

export function PrivateAddress({ jobId, masked }: { jobId: string; masked: string }) {
  const [result, submit, pending] = useActionState(rotateJob.bind(null, jobId), {});
  return <Panel className="job-private" tone="tint">
    <h2>Private address</h2>
    {result.command ? <Setup command={result.command} heading="Use the new address" /> : <code>{masked}</code>}
    <form action={submit}>
      <Button variant="outline" type="submit" disabled={pending}>{pending ? "Changing…" : "Change address"}</Button>
    </form>
    <p>The old one stops working right away.</p>
  </Panel>;
}
