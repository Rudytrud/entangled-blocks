import Link from "next/link";

export default function NotFound() {
  return (
    <div className="notfound">
      <p className="mono muted">404</p>
      <h1 className="h2">No block here.</h1>
      <p className="lead" style={{ margin: "0 auto" }}>
        That generation or coin is not in our records. It may not have been mined, or launched, yet.
      </p>
      <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", marginTop: "0.75rem", flexWrap: "wrap" }}>
        <Link className="btn btn-primary" href="/generations">Browse generations</Link>
        <Link className="btn btn-ghost" href="/">Home</Link>
      </div>
    </div>
  );
}
