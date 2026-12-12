"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Keypair, VersionedTransaction } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { launchFields, IMAGE_MAX_BYTES } from "@/lib/validate";
import { int, shortHash, sol } from "@/lib/format";
import { Sigil } from "@/components/Sigil";

type Gen = { height: number; fingerprint: string | null; quantum_status: string; block_time: string } | null;
type Estimate = {
  walletBalanceLamports: number;
  totalLamports: number | null;
  networkFeeLamports: number | null;
  initialBuyLamports: number;
  simulationError: string | null;
};
type Phase = "form" | "uploading" | "preparing" | "review" | "signing" | "confirming" | "done" | "error";

const STEPS: Array<{ key: Phase[]; label: string }> = [
  { key: ["uploading"], label: "Upload image and details" },
  { key: ["preparing", "review"], label: "Build the Pump.fun transaction" },
  { key: ["signing"], label: "Sign in your wallet" },
  { key: ["confirming"], label: "Confirm on Solana and verify" },
  { key: ["done"], label: "Join the generation" },
];
const ORDER: Phase[] = ["uploading", "preparing", "review", "signing", "confirming", "done"];

const PENDING_KEY = "eb:pending-launch";

const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const toB64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
};

export function LaunchForm({ enabled, network, initialGen }: { enabled: boolean; network: "mainnet" | "devnet"; initialGen: Gen }) {
  const router = useRouter();
  const { publicKey, signTransaction, connected } = useWallet();
  const { setVisible } = useWalletModal();

  const [values, setValues] = useState({ name: "", symbol: "", description: "", website: "", twitter: "", telegram: "", buy: "" });
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<Phase>("form");
  const [message, setMessage] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [gen, setGen] = useState<Gen>(initialGen);
  const [over, setOver] = useState(false);
  const prepared = useRef<{ launchId: string; tx: string; mint: Keypair; metadataId: string } | null>(null);
  const meta = useRef<{ id: string; key: string } | null>(null);
  const [final, setFinal] = useState<{ mint: string; signature: string | null; generation: number | null } | null>(null);

  // Keep the generation panel current while the form is open.
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const s = await fetch("/api/status", { cache: "no-store" }).then((r) => r.json());
        if (!stop && s.tip) setGen(s.tip);
      } catch {
        /* keep last known */
      }
    };
    const id = setInterval(tick, 20_000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!image) return setPreview(null);
    const u = URL.createObjectURL(image);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [image]);

  const poll = useCallback(
    async (launchId: string, mint: string) => {
      setPhase("confirming");
      const started = Date.now();
      while (Date.now() - started < 150_000) {
        await new Promise((r) => setTimeout(r, 2_000));
        try {
          const s = await fetch(`/api/launch/${launchId}`, { cache: "no-store" }).then((r) => r.json());
          if (s.status === "confirmed") {
            sessionStorage.removeItem(PENDING_KEY);
            setFinal({ mint, signature: s.signature, generation: s.generation });
            setPhase("done");
            setTimeout(() => router.push(`/coin/${mint}?launched=1`), 1600);
            return;
          }
          if (s.status === "failed" || s.status === "expired") {
            sessionStorage.removeItem(PENDING_KEY);
            setMessage(s.error ?? "The launch did not go through. Nothing was created.");
            setPhase("error");
            return;
          }
        } catch {
          /* network blip: keep polling */
        }
      }
      setMessage("Still waiting for Solana to confirm. Your transaction may still land; this page will pick it up if you reload.");
      setPhase("error");
    },
    [router],
  );

  // Resume a launch that was in flight when the tab closed or reloaded.
  useEffect(() => {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return;
    try {
      const p = JSON.parse(raw) as { launchId: string; mint: string };
      void poll(p.launchId, p.mint);
    } catch {
      sessionStorage.removeItem(PENDING_KEY);
    }
  }, [poll]);

  const set = (k: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: "" }));
    meta.current = null; // details changed → re-upload on next attempt
    if (phase === "review") {
      prepared.current = null;
      setPhase("form");
      setEstimate(null);
    }
  };

  function pickImage(f: File | undefined | null) {
    if (!f) return;
    if (f.size > IMAGE_MAX_BYTES) return setErrors((x) => ({ ...x, image: "4 MB at most" }));
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) return setErrors((x) => ({ ...x, image: "PNG, JPEG, GIF or WebP" }));
    setErrors((x) => ({ ...x, image: "" }));
    meta.current = null;
    setImage(f);
  }

  function validate(): boolean {
    const r = launchFields.safeParse(values);
    const errs: Record<string, string> = {};
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message;
    if (!image) errs.image = "Add a token image";
    const buy = values.buy.trim() === "" ? 0 : Number(values.buy);
    if (!Number.isFinite(buy) || buy < 0) errs.buy = "Enter an amount in SOL, or leave empty";
    setErrors(errs);
    if (Object.keys(errs).length) {
      const first = document.querySelector<HTMLElement>(`[name="${Object.keys(errs)[0]}"]`);
      first?.focus();
      return false;
    }
    return true;
  }

  async function prepare() {
    setMessage(null);
    if (!validate()) return;
    if (!publicKey) return setVisible(true);
    try {
      const key = JSON.stringify(values) + (image ? `${image.name}:${image.size}:${image.lastModified}` : "");
      if (!meta.current || meta.current.key !== key) {
        setPhase("uploading");
        const fd = new FormData();
        for (const k of ["name", "symbol", "description", "website", "twitter", "telegram"] as const) fd.append(k, values[k]);
        fd.append("image", image!);
        const r = await fetch("/api/launch/metadata", { method: "POST", body: fd });
        const j = await r.json();
        if (!r.ok) {
          if (j.fields) setErrors(j.fields);
          throw new Error(j.error ?? "Upload failed");
        }
        meta.current = { id: j.metadataId, key };
      }
      setPhase("preparing");
      const mint = Keypair.generate();
      const r = await fetch("/api/launch/prepare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          creator: publicKey.toBase58(),
          mint: mint.publicKey.toBase58(),
          metadataId: meta.current.id,
          initialBuySol: values.buy.trim() === "" ? 0 : Number(values.buy),
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Could not build the transaction");
      prepared.current = { launchId: j.launchId, tx: j.transaction, mint, metadataId: meta.current.id };
      setEstimate(j.estimate);
      if (j.generation) setGen((g) => (g && g.height === j.generation.height ? g : { ...(g ?? { block_time: new Date().toISOString() }), height: j.generation.height, fingerprint: j.generation.fingerprint, quantum_status: j.generation.quantumStatus } as Gen));
      setPhase("review");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Something went wrong");
      setPhase("error");
    }
  }

  async function signAndLaunch() {
    const p = prepared.current;
    if (!p || !publicKey) return;
    if (!signTransaction) {
      setMessage("This wallet cannot sign transactions for websites. Try Phantom, Solflare or Backpack.");
      return setPhase("error");
    }
    setMessage(null);
    try {
      setPhase("signing");
      const tx = VersionedTransaction.deserialize(fromB64(p.tx));
      // Wallet first (it may add a priority fee or safety checks), then the one-time mint key.
      const signed = await signTransaction(tx);
      signed.sign([p.mint]);
      setPhase("confirming");
      // Remember the launch before submitting, so a closed tab or lost response can resume it.
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ launchId: p.launchId, mint: p.mint.publicKey.toBase58() }));
      const r = await fetch("/api/launch/submit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ launchId: p.launchId, signedTransaction: toB64(new Uint8Array(signed.serialize())) }),
      });
      const j = await r.json();
      if (!r.ok) {
        sessionStorage.removeItem(PENDING_KEY);
        throw new Error(j.error ?? "Submission failed");
      }
      prepared.current = null;
      await poll(p.launchId, p.mint.publicKey.toBase58());
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setMessage(/reject|denied|cancel/i.test(msg) ? "You declined the signature in your wallet. Nothing was sent." : msg);
      setPhase(/reject|denied|cancel/i.test(msg) ? "review" : "error");
      if (!/reject|denied|cancel/i.test(msg)) prepared.current = null;
    }
  }

  const busy = phase === "uploading" || phase === "preparing" || phase === "signing" || phase === "confirming";
  const stepState = (k: Phase[]) => {
    const cur = ORDER.indexOf(phase === "error" ? "form" : phase);
    const idx = Math.min(...k.map((x) => ORDER.indexOf(x)));
    if (phase === "done") return "done";
    if (k.includes(phase)) return "active";
    return cur > idx ? "done" : "todo";
  };
  const insufficient =
    estimate?.totalLamports != null && estimate.walletBalanceLamports < estimate.totalLamports;

  const field = (k: keyof typeof values, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => (
    <div className="field">
      <label htmlFor={`f-${k}`}>
        <span>{label}</span>
        {hint && <span className="hint">{hint}</span>}
      </label>
      <input
        id={`f-${k}`}
        name={k}
        className="input"
        value={values[k]}
        onChange={set(k)}
        aria-invalid={Boolean(errors[k])}
        aria-describedby={errors[k] ? `e-${k}` : undefined}
        disabled={busy}
        {...props}
      />
      {errors[k] && <span id={`e-${k}`} className="err">{errors[k]}</span>}
    </div>
  );

  return (
    <div className="launch-grid">
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (phase === "review") void signAndLaunch();
          else void prepare();
        }}
      >
        <div className="row-2">
          {field("name", "Token name", { maxLength: 32, autoComplete: "off", placeholder: "Genesis Pebble" }, "32 max")}
          {field("symbol", "Ticker", { maxLength: 11, autoComplete: "off", placeholder: "PEBL", style: { textTransform: "uppercase" } }, "10 max")}
        </div>
        <div className="field">
          <label htmlFor="f-description">
            <span>Description</span>
            <span className="hint">{values.description.length}/1000</span>
          </label>
          <textarea
            id="f-description"
            name="description"
            className="textarea"
            maxLength={1000}
            value={values.description}
            onChange={set("description")}
            disabled={busy}
            placeholder="What is this coin about?"
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? "e-description" : undefined}
          />
          {errors.description && <span id="e-description" className="err">{errors.description}</span>}
        </div>
        <div className="field">
          <span className="label">
            <span>Token image</span>
            <span className="hint">PNG, JPEG, GIF or WebP · 4 MB max</span>
          </span>
          <label
            className="drop"
            data-over={over}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              pickImage(e.dataTransfer.files[0]);
            }}
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="drop-thumb" src={preview} alt="Selected token image" />
            ) : (
              <span className="drop-thumb" aria-hidden="true" />
            )}
            <span>
              <span style={{ display: "block" }}>{image ? image.name : "Choose an image"}</span>
              <span className="hint muted" style={{ fontSize: "var(--fs-micro)" }}>
                {image ? "Click to replace" : "or drop it here. Square images look best."}
              </span>
            </span>
            <input
              type="file"
              name="image"
              accept="image/png,image/jpeg,image/gif,image/webp"
              className="sr-only"
              aria-label="Token image"
              aria-invalid={Boolean(errors.image)}
              aria-describedby={errors.image ? "e-image" : undefined}
              onChange={(e) => pickImage(e.target.files?.[0])}
              disabled={busy}
            />
          </label>
          {errors.image && <span id="e-image" className="err">{errors.image}</span>}
        </div>
        {field("website", "Website", { inputMode: "url", placeholder: "https://", autoComplete: "url" }, "Optional")}
        <div className="row-2">
          {field("twitter", "X", { inputMode: "url", placeholder: "https://x.com/…" }, "Optional")}
          {field("telegram", "Telegram", { inputMode: "url", placeholder: "https://t.me/…" }, "Optional")}
        </div>
        {field(
          "buy",
          "Initial purchase",
          { inputMode: "decimal", placeholder: "0", pattern: "[0-9]*[.]?[0-9]*" },
          "Optional · SOL, bought in the same transaction",
        )}

        {message && (
          <p className={`notice ${phase === "error" ? "notice-err" : "notice-warn"}`} role="alert">
            {message}
          </p>
        )}

        {!enabled && (
          <p className="notice notice-warn">
            Launching is paused while the launch flow is tested on {network}. Everything else on the site is live.
          </p>
        )}

        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
          {!connected ? (
            <button
              type="button"
              className="btn btn-primary"
              // Check the form first, so problems surface before the wallet prompt.
              onClick={() => validate() && setVisible(true)}
              disabled={!enabled}
            >
              Connect wallet to launch
            </button>
          ) : phase === "review" ? (
            <>
              <button type="submit" className="btn btn-primary" disabled={!enabled || Boolean(estimate?.simulationError) || insufficient}>
                Sign and launch
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  prepared.current = null;
                  setPhase("form");
                  setEstimate(null);
                }}
              >
                Edit details
              </button>
            </>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={!enabled || busy || phase === "done"}>
              {busy ? "Working…" : "Review launch"}
            </button>
          )}
        </div>
        <p className="muted" style={{ fontSize: "var(--fs-micro)" }}>
          You sign with your own wallet. Entangled Blocks never sees or stores private keys; the new coin&apos;s mint key is created
          in this browser tab and used once.
        </p>
      </form>

      <aside className="launch-side" aria-label="Launch summary">
        <div className="panel" style={{ padding: "1.25rem" }}>
          <div style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
            <Sigil fingerprint={gen?.fingerprint ?? null} size={84} />
            <div style={{ minWidth: 0 }}>
              <div className="muted" style={{ fontSize: "var(--fs-micro)" }}>Joins generation</div>
              <div className="mono" style={{ fontSize: "1.375rem" }}>{gen ? int(gen.height) : "Unavailable"}</div>
              <div className="mono muted" title={gen?.fingerprint ?? ""}>
                {gen?.fingerprint ? shortHash(gen.fingerprint, 8, 6) : gen ? "Fingerprint pending" : "—"}
              </div>
            </div>
          </div>
          <hr className="rule" style={{ margin: "1.25rem 0" }} />
          <dl className="launch-facts">
            <div><dt>Network</dt><dd>Solana {network}</dd></div>
            <div><dt>Wallet balance</dt><dd className="mono">{estimate ? sol(estimate.walletBalanceLamports) : "—"}</dd></div>
            <div><dt>Initial purchase</dt><dd className="mono">{estimate ? sol(estimate.initialBuyLamports) : values.buy ? `${values.buy} SOL` : "None"}</dd></div>
            <div>
              <dt>Estimated total</dt>
              <dd className="mono">{estimate?.totalLamports != null ? `≈ ${sol(estimate.totalLamports)}` : estimate ? "Unavailable" : "Simulated at review"}</dd>
            </div>
          </dl>
          {estimate?.simulationError && <p className="notice notice-err" style={{ marginTop: "1rem" }}>{estimate.simulationError}</p>}
          {insufficient && !estimate?.simulationError && (
            <p className="notice notice-err" style={{ marginTop: "1rem" }}>Not enough SOL in this wallet to cover the launch.</p>
          )}
          {!estimate && (
            <p className="muted" style={{ fontSize: "var(--fs-micro)", marginTop: "0.75rem" }}>
              The cost is account rent, the network fee and any initial purchase. Review simulates the exact amount against
              your wallet before you sign anything.
            </p>
          )}
          {estimate && !estimate.simulationError && (
            <p className="muted" style={{ fontSize: "var(--fs-micro)", marginTop: "0.75rem" }}>
              Simulated against the current chain state: account rent, the initial purchase, the network fee and a small priority fee.
            </p>
          )}
          <hr className="rule" style={{ margin: "1.25rem 0" }} />
          <p className="sr-only" role="status" aria-live="polite">
            {STEPS.find((s) => s.key.includes(phase))?.label ?? (phase === "error" ? "Launch stopped. See the message above the button." : "")}
          </p>
          <ol className="steps" aria-label="Launch progress">
            {STEPS.map((s) => {
              const st = phase === "error" && s.key.includes(ORDER[Math.max(0, ORDER.indexOf("confirming"))]) ? "todo" : stepState(s.key);
              return (
                <li key={s.label} data-state={st} aria-current={st === "active" ? "step" : undefined}>
                  {st === "active" ? <span className="spinner" aria-hidden="true" /> : <span className={`dot${st === "done" ? " dot-ok" : ""}`} aria-hidden="true" style={{ margin: "0 3.5px" }} />}
                  {s.label}
                </li>
              );
            })}
          </ol>
          {final && (
            <p className="notice notice-ok" role="status" style={{ marginTop: "1rem" }}>
              Launched into generation {final.generation != null ? int(final.generation) : "—"}. Opening your coin page…
            </p>
          )}
        </div>
        <p className="muted" style={{ fontSize: "var(--fs-micro)", marginTop: "1rem", lineHeight: 1.6 }}>
          Your coin joins the newest generation that had opened when its transaction lands on Solana. If a Bitcoin block arrives while
          you sign, it joins the new generation instead. Standard Pump.fun bonding curve and migration apply; Entangled Blocks takes no fee.
        </p>
      </aside>
    </div>
  );
}
