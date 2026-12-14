import Link from "next/link";
import { ArrowRight } from "./Logo";
import { TokenCA } from "./TokenCA";

export function Closing() {
  return (
    <section className="closing" aria-labelledby="closing-title">
      <div className="wrap">
        <h2 id="closing-title" className="h2">The next block is already being mined.</h2>
        <p className="lead">Launch your coin into the open generation, or explore the ones before it.</p>
        <div className="closing-actions">
          <Link href="/launch" className="btn btn-primary btn-arrow">Launch a Coin <ArrowRight /></Link>
          <Link href="/generations" className="btn btn-ghost">Explore Generations</Link>
        </div>
        <TokenCA />
      </div>
    </section>
  );
}
