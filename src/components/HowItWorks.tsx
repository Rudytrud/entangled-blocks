import { FINGERPRINT_DOMAIN } from "@/lib/config";

// One equation instead of three feature cards: block hash + quantum value → fingerprint → coins.
function BlockFigure() {
  return (
    <svg width="120" height="96" viewBox="0 0 120 96" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${i * 38} ${i === 2 ? 0 : 14})`}>
          <rect x="0.5" y="0.5" width="30" height="30" rx="3" fill={i === 2 ? "#1d1712" : "#161616"} stroke={i === 2 ? "#F7931A" : "#3a3a3a"} />
          {i < 2 && <line x1="31" y1="15.5" x2="38" y2={i === 1 ? 1.5 : 15.5} stroke="#3a3a3a" />}
        </g>
      ))}
    </svg>
  );
}

function QuantumFigure() {
  // Two measurement outcomes, correlated: a pair of dotted waves locked in phase.
  const pts = (phase: number, y: number) =>
    Array.from({ length: 24 }, (_, i) => `${4 + i * 4.8},${y + Math.sin(i * 0.55 + phase) * 9}`).join(" ");
  return (
    <svg width="120" height="96" viewBox="0 0 120 96" aria-hidden="true">
      <polyline points={pts(0, 30)} fill="none" stroke="#929292" strokeWidth="1.25" />
      <polyline points={pts(Math.PI, 66)} fill="none" stroke="#F7931A" strokeWidth="1.25" />
      {[4, 10, 16].map((i) => (
        <line key={i} x1={4 + i * 4.8} x2={4 + i * 4.8} y1={30 + Math.sin(i * 0.55) * 9} y2={66 + Math.sin(i * 0.55 + Math.PI) * 9} stroke="#3a3a3a" strokeDasharray="2 3" />
      ))}
    </svg>
  );
}

function SolanaFigure() {
  // Coins as cells leaving the block one by one.
  return (
    <svg width="120" height="96" viewBox="0 0 120 96" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const out = i === 4 ? 46 : i === 5 ? 30 : 0;
        return (
          <rect
            key={i}
            x={4 + col * 22 + out}
            y={14 + row * 22}
            width="18"
            height="18"
            rx="2"
            fill={i === 4 ? "#F7931A" : "#1b1b1b"}
            stroke={i === 4 ? "#F7931A" : "#3a3a3a"}
            opacity={i === 5 ? 0.6 : 1}
          />
        );
      })}
    </svg>
  );
}

export function HowItWorks({ sample }: { sample: { blockHash: string; quantum: string | null; fingerprint: string | null } | null }) {
  return (
    <section id="how" className="section" aria-labelledby="how-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="how-title" className="h2">
            Three technologies.
            <br />
            One origin.
          </h2>
          <p className="body-copy">
            Bitcoin decides when a generation begins. Quantum randomness decides who it is. Solana is where its coins live and
            trade. Together they give every coin a public origin that anyone can recompute.
          </p>
        </div>

        <div className="origin">
          <div className="origin-term">
            <div className="origin-figure"><BlockFigure /></div>
            <h3 className="h3">Bitcoin</h3>
            <p>Every new Bitcoin block opens a new generation. Its hash is the first input.</p>
            {sample && <span className="origin-sample">{sample.blockHash}</span>}
          </div>
          <div className="origin-op" aria-hidden="true">+</div>
          <div className="origin-term">
            <div className="origin-figure"><QuantumFigure /></div>
            <h3 className="h3">Quantum</h3>
            <p>Quantum randomness gives each generation its unique identity. Nobody can predict it, including us.</p>
            {sample?.quantum && <span className="origin-sample">{sample.quantum.slice(0, 64)}</span>}
          </div>
          <div className="origin-op" aria-hidden="true">=</div>
          <div className="origin-term">
            <div className="origin-figure"><SolanaFigure /></div>
            <h3 className="h3">Solana</h3>
            <p>Every coin launches through Pump.fun and trades normally on Solana, stamped with its generation.</p>
            {sample?.fingerprint && <span className="origin-sample" style={{ color: "var(--accent)" }}>{sample.fingerprint}</span>}
          </div>
        </div>

        <div className="origin-formula">
          <span>The fingerprint, exactly:</span>
          <code>SHA-256( &quot;{FINGERPRINT_DOMAIN}&quot; ‖ 0x00 ‖ block hash ‖ quantum value )</code>
        </div>
      </div>
    </section>
  );
}
