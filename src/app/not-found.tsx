import Link from "next/link";

export default function NotFound() {
  return (
    <main className="standalone-message">
      <p className="eyebrow">Not found</p>
      <h1>That card or page is not in this private portfolio.</h1>
      <p>Return to your cards and choose an item that is still available.</p>
      <Link className="button button-primary" href="/cards">View my cards</Link>
    </main>
  );
}
