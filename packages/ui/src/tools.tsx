type Tool = "mail" | "domain" | "links" | "security" | "forms" | "jobs";

export function ToolDrawing({ tool }: { tool: Tool }) {
  return <span aria-hidden="true" className={`tool-drawing tool-${tool}`} />;
}

export function ToolBoard() {
  return (
    <div className="tool-board-frame" role="region" aria-label="Tool board" tabIndex={0}>
      <div className="tool-board" role="img" aria-label="A workshop wall with tools for mail, domains, links, security, forms and jobs" />
    </div>
  );
}
