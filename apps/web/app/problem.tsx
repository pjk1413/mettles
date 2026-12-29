import { Button, ButtonLink, Panel } from "@mettles/ui";

export function Problem({ missing = false, retry }: { missing?: boolean; retry?: () => void }) {
  return (
    <main className="public-section public-width">
      <Panel className="problem-panel">
        <h1><span className="problem-mark" aria-hidden="true" />{missing ? "There's nothing on this hook" : "We couldn't load this"}</h1>
        <p>{missing ? "The page may have moved, or the address has a typo." : "Nothing is lost, and watching hasn't stopped."}</p>
        {retry ? <Button type="button" variant="dark" onClick={retry}>Try again</Button>
          : <ButtonLink variant="dark" href="/">Go to the home page</ButtonLink>}
      </Panel>
    </main>
  );
}
