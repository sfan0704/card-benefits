import { PageHeader, StatePill } from "../../../components/app-shell.tsx";
import { samplePrivatePortfolio } from "../../../server/view-models/sample-private-portfolio.ts";

export const metadata = { title: "Reminders" };

export default function RemindersPage() {
  return (
    <div className="page-stack">
      <PageHeader eyebrow="Low-noise reminders" title="A nudge before value disappears." description="Reminder dates come from stored benefit and lifecycle terms. They are not inferred from purchases." aside={<button className="button button-secondary" type="button">Add reminder</button>} />
      <section className="reminder-list" aria-label="Configured reminders">
        {samplePrivatePortfolio.reminders.map((reminder) => (
          <article key={reminder.id}><div className="reminder-date" aria-hidden="true"><span>ON</span><strong>✓</strong></div><div><h2>{reminder.title}</h2><p>{reminder.context}</p><span>{reminder.timing}</span></div><StatePill tone="private">{reminder.state}</StatePill><button className="text-button" type="button">Edit</button></article>
        ))}
      </section>
      <aside className="boundary-banner"><div className="boundary-icon" aria-hidden="true">i</div><div><strong>Email is not enabled</strong><p>The first private shell keeps reminders in the application. Email delivery will require an explicit privacy and delivery decision.</p></div></aside>
    </div>
  );
}
