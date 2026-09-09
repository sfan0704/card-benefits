import type { Metadata } from "next";
import Link from "next/link";

import { startDisposableTestSignIn, startGoogleSignIn } from "../../../server/auth/actions.ts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = { title: "Sign in" };

interface SignInPageProps {
  searchParams: Promise<{ error?: string; signed_out?: string }>;
}
export default async function SignInPage({ searchParams }: SignInPageProps) {
  const params = await searchParams;
  const message = params.error
    ? "Sign-in could not be completed. Please try again."
    : params.signed_out === "true"
      ? "You have been signed out on this device."
      : null;

  return (
    <main className="auth-canvas">
      <section className="auth-card" aria-labelledby="sign-in-title">
        <div className="wordmark auth-wordmark">
          <span className="wordmark-mark" aria-hidden="true">CB</span>
          <span>Card Benefits</span>
        </div>
        <p className="eyebrow">Private card companion</p>
        <h1 id="sign-in-title">Your benefits, without your purchase history.</h1>
        <p className="page-description">
          Sign in to keep your cards, benefit usage, reminders, and annual reviews private to your account.
        </p>
        {message ? <p className="auth-message" role="status">{message}</p> : null}
        {process.env.APP_ENV === "integration" ? (
          <div>
            <p className="auth-message">Disposable local test environment</p>
            <form action={startDisposableTestSignIn}>
              <button className="button button-primary auth-button" name="persona" value="alex" type="submit">Test as Alex</button>
              <button className="button button-secondary auth-button" name="persona" value="blake" type="submit">Test as Blake</button>
            </form>
          </div>
        ) : (
          <form action={startGoogleSignIn}>
            <button className="button button-primary auth-button" type="submit">Continue with Google</button>
          </form>
        )}
        <div className="boundary-banner auth-boundary">
          <span className="boundary-icon" aria-hidden="true">i</span>
          <div>
            <strong>Manual-first and transaction-free</strong>
            <p>Card Benefits does not ask for card numbers, issuer passwords, balances, or purchase history.</p>
          </div>
        </div>
        <p className="auth-privacy-link"><Link className="text-link" href="/privacy">Read what the private beta stores, excludes, exports, and deletes</Link> before continuing.</p>
      </section>
    </main>
  );
}
