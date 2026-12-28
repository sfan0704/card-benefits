import Link from "next/link";
import type { ReactNode } from "react";

import { PRODUCT_NAVIGATION } from "../product/navigation.ts";

interface AppShellProps {
  children: ReactNode;
  identityAction?: ReactNode;
  identityLabel: string;
}

export function AppShell({ children, identityAction, identityLabel }: AppShellProps) {
  return (
    <div className="app-frame">
      <aside className="side-rail">
        <Link className="wordmark" href="/use-soon">
          <span className="wordmark-mark" aria-hidden="true">CB</span>
          <span>Card Benefits</span>
        </Link>

        <p className="rail-kicker">Private card companion</p>
        <nav className="primary-nav" aria-label="Primary navigation">
          {PRODUCT_NAVIGATION.map((item) => (
            <Link href={item.href} key={item.href}>
              <span aria-hidden="true">{item.marker}</span>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="privacy-note">
          <span className="privacy-dot" aria-hidden="true" />
          <div>
            <strong>Manual-first mode</strong>
            <p>No purchase history is connected.</p>
          </div>
        </div>
        <div className="identity-row">
          <p className="identity-label">{identityLabel}</p>
          {identityAction}
        </div>
      </aside>

      <main className="main-canvas">
        {identityAction ? <div className="mobile-account-actions">{identityAction}</div> : null}
        {children}
      </main>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {PRODUCT_NAVIGATION.map((item) => (
          <Link href={item.href} key={item.href}>
            <span aria-hidden="true">{item.marker}</span>
            {item.shortLabel}
          </Link>
        ))}
      </nav>
    </div>
  );
}

interface PageHeaderProps {
  eyebrow: string;
  title: string;
  description: string;
  aside?: ReactNode;
}

export function PageHeader({ eyebrow, title, description, aside }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="page-description">{description}</p>
      </div>
      {aside ? <div className="header-aside">{aside}</div> : null}
    </header>
  );
}

export function StatePill({ children, tone = "neutral" }: { children: ReactNode; tone?: string }) {
  return <span className={`state-pill state-pill-${tone}`}>{children}</span>;
}
