"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="notfound">
      <h1 className="h2">Something went wrong loading this page.</h1>
      <p className="lead" style={{ margin: "0 auto" }}>A data source did not respond. Try again in a moment.</p>
      <div style={{ display: "flex", justifyContent: "center", marginTop: "0.75rem" }}>
        <button className="btn btn-primary" onClick={() => reset()}>Try again</button>
      </div>
    </div>
  );
}
