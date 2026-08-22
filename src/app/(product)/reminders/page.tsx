import Link from "next/link";

import { PageHeader, StatePill } from "../../../components/app-shell.tsx";
import { createSupabaseServerClient } from "../../../server/auth/supabase-server-client.ts";
import {
  configureReminder,
  retryReminderDelivery,
  updateReminderState,
} from "../../../server/reminders/actions.ts";
import {
  listCurrentUserReminders,
  type ReminderSummary,
} from "../../../server/reminders/reminder-adapter.ts";
import { samplePrivatePortfolio } from "../../../server/view-models/sample-private-portfolio.ts";

export const metadata = { title: "Reminders" };

type ReminderSearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" })
    .format(new Date(`${value}T00:00:00Z`));
}

function stateTone(state: ReminderSummary["occurrenceState"]): "urgent" | "soon" | "review" | "private" {
  if (state === "overdue") return "urgent";
  if (state === "due") return "soon";
  if (state === "upcoming") return "private";
  return "review";
}

function stateLabel(reminder: ReminderSummary): string {
  if (reminder.deliveryStatus === "failed") return "Delivery failed";
  return reminder.occurrenceState === "muted"
    ? "Muted"
    : reminder.occurrenceState.charAt(0).toUpperCase() + reminder.occurrenceState.slice(1);
}

function reasonLabel(reason: ReminderSummary["reason"]): string {
  if (reason === "benefit_expiration") return "Benefit reset";
  if (reason === "welcome_offer_deadline") return "Welcome offer";
  return "Annual-fee review";
}

function LocalReminderPreview() {
  return (
    <div className="page-stack">
      <PageHeader eyebrow="Low-noise reminders" title="A nudge before value disappears." description="Local preview data only. Hosted reminders derive from each signed-in owner's stored benefit and lifecycle state." aside={<StatePill tone="private">In app only</StatePill>} />
      <section className="reminder-list" aria-label="Configured reminders">
        {samplePrivatePortfolio.reminders.map((reminder) => (
          <article key={reminder.id}><div className="reminder-date" aria-hidden="true"><span>ON</span><strong>✓</strong></div><div><h2>{reminder.title}</h2><p>{reminder.context}</p><span>{reminder.timing}</span></div><StatePill tone="private">{reminder.state}</StatePill></article>
        ))}
      </section>
    </div>
  );
}

async function loadHostedReminders(): Promise<{ reminders: readonly ReminderSummary[]; unavailable: boolean }> {
  try {
    return {
      reminders: await listCurrentUserReminders(await createSupabaseServerClient(process.env, false)),
      unavailable: false,
    };
  } catch {
    return { reminders: [], unavailable: true };
  }
}

function ReminderCard({ reminder }: { reminder: ReminderSummary }) {
  return (
    <article className="reminder-card">
      <div className="reminder-date" aria-hidden="true"><span>{reminder.deliveryStatus === "delivered" ? "IN" : "ON"}</span><strong>{reminder.deliveryStatus === "failed" ? "!" : "✓"}</strong></div>
      <div className="reminder-copy">
        <div className="attention-meta">
          <StatePill tone={reminder.deliveryStatus === "failed" ? "urgent" : stateTone(reminder.occurrenceState)}>{stateLabel(reminder)}</StatePill>
          <span>{reasonLabel(reminder.reason)} · {reminder.timezone}</span>
        </div>
        <h2>{reminder.title}</h2>
        <p>Due {formatDate(reminder.dueOn)} · starts {reminder.leadDays} {reminder.leadDays === 1 ? "day" : "days"} before</p>
        {reminder.occurrenceState === "snoozed" && reminder.snoozedUntil ? <small>Snoozed until {formatDate(reminder.snoozedUntil)}.</small> : null}
        {reminder.deliveryStatus === "delivered" ? <small>Delivered privately in this app. No external message was sent.</small> : null}
        {reminder.deliveryStatus === "failed" ? <small>In-app rendering was unavailable. No card details were sent externally.</small> : null}
        <Link className="text-link" href={reminder.actionPath}>Open card action <span aria-hidden="true">→</span></Link>
      </div>
      <div className="reminder-controls">
        <details>
          <summary>Configure</summary>
          <form action={configureReminder} className="reminder-config-form">
            <input name="reminderId" type="hidden" value={reminder.reminderId} />
            <label>Lead days<input defaultValue={reminder.leadDays} max="365" min="0" name="leadDays" required type="number" /></label>
            <label className="checkbox-row"><input defaultChecked={reminder.enabled} name="enabled" type="checkbox" /> Enabled</label>
            <button className="text-button" type="submit">Save</button>
          </form>
        </details>
        <form action={updateReminderState}>
          <input name="reminderId" type="hidden" value={reminder.reminderId} />
          <input name="reminderState" type="hidden" value={reminder.enabled ? "disable" : "enable"} />
          <button className="text-button" type="submit">{reminder.enabled ? "Mute" : "Enable"}</button>
        </form>
        {reminder.enabled ? (
          <form action={updateReminderState}>
            <input name="reminderId" type="hidden" value={reminder.reminderId} />
            <input name="reminderState" type="hidden" value="dismiss" />
            <button className="text-button" type="submit">Dismiss this date</button>
          </form>
        ) : null}
        {reminder.enabled ? (
          <form action={updateReminderState} className="reminder-snooze-form">
            <input name="reminderId" type="hidden" value={reminder.reminderId} />
            <input name="reminderState" type="hidden" value="snooze" />
            <label>Snooze until<input min={reminder.localToday} name="snoozedUntil" required type="date" /></label>
            <button className="text-button" type="submit">Snooze</button>
          </form>
        ) : null}
        {reminder.deliveryStatus === "failed" ? (
          <form action={retryReminderDelivery}>
            <input name="reminderId" type="hidden" value={reminder.reminderId} />
            <button className="button button-secondary" type="submit">Retry in-app delivery</button>
          </form>
        ) : null}
      </div>
    </article>
  );
}

export default async function RemindersPage({ searchParams }: { searchParams: ReminderSearchParams }) {
  if (process.env.APP_ENV === "local") return <LocalReminderPreview />;
  const query = await searchParams;
  const update = firstValue(query.reminder);
  const error = firstValue(query.error);
  const { reminders, unavailable } = await loadHostedReminders();
  const dueCount = reminders.filter(({ occurrenceState }) => occurrenceState === "due" || occurrenceState === "overdue").length;
  const mutedCount = reminders.filter(({ occurrenceState }) => occurrenceState === "muted").length;
  const failedCount = reminders.filter(({ deliveryStatus }) => deliveryStatus === "failed").length;

  return (
    <div className="page-stack">
      {update ? <p className="settings-message settings-message-success" role="status">Reminder settings and append-only evidence were updated.</p> : null}
      {error === "invalid-reminder-config" || error === "invalid-reminder-state" || error === "invalid-reminder-retry" ? (
        <p className="settings-message settings-message-error" role="alert">Check the reminder choice, lead time, or snooze date. No reminder history was changed.</p>
      ) : null}
      {error === "reminder-update-unavailable" ? (
        <p className="settings-message settings-message-error" role="alert">Reminder updates are temporarily unavailable. No reminder history was changed.</p>
      ) : null}
      <PageHeader eyebrow="Low-noise reminders" title="A nudge before value disappears." description="Derived from your active benefit, welcome-offer, and annual-review dates—never from transactions." aside={<StatePill tone="private">In app only</StatePill>} />

      {unavailable ? (
        <section className="empty-state"><p className="eyebrow">Private failure state</p><h2>Reminders are temporarily unavailable.</h2><p>No reminder, card, benefit, or lifecycle data was changed or disclosed.</p></section>
      ) : (
        <>
          <section className="metric-strip" aria-label="Reminder summary">
            <article><span>Active reminders</span><strong>{reminders.length}</strong><small>owner-scoped stored state</small></article>
            <article><span>Due now</span><strong>{dueCount}</strong><small>in each source timezone</small></article>
            <article><span>Muted</span><strong>{mutedCount}</strong><small>independent per account</small></article>
            <article><span>Delivery failures</span><strong>{failedCount}</strong><small>safe and retryable</small></article>
          </section>
          {reminders.length === 0 ? (
            <section className="empty-state"><p className="eyebrow">No active reminder source</p><h2>Nothing is scheduled right now.</h2><p>Set card dates, confirm benefit periods, or add a welcome offer. Completed, expired, and historical items stay out of active delivery.</p></section>
          ) : (
            <section className="reminder-list" aria-label="Configured reminders">
              {reminders.map((reminder) => <ReminderCard key={reminder.reminderId} reminder={reminder} />)}
            </section>
          )}
        </>
      )}
      <aside className="boundary-banner"><div className="boundary-icon" aria-hidden="true">i</div><div><strong>Email, SMS, and push are not enabled</strong><p>Delivery stays inside Card Benefits. Adding an external channel requires a separate privacy, retention, region, reliability, and cost review.</p></div></aside>
    </div>
  );
}
