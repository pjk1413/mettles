const settings = [
  ["/app/settings/alerts", "Alerts"], ["/app/settings/connect", "Slack and webhooks"],
  ["/app/settings/billing", "Billing"], ["/app/settings/account", "Account"],
] as const;

export function SettingsTabs({ active }: { active: typeof settings[number][1] }) {
  return <nav aria-label="Settings" className="billing-tabs">
    {settings.map(([href, title]) => <a key={href} href={href} aria-current={title === active ? "page" : undefined}>{title}</a>)}
  </nav>;
}
