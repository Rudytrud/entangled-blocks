"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Keypair, VersionedTransaction } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { launchFields, IMAGE_MAX_BYTES } from "@/lib/validate";
import { int, shortHash, sol } from "@/lib/format";
import { MiniCoin } from "@/components/MiniCoin";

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
  { key: ["preparing", "review"], label: "Build and simulate the Pump.fun transaction" },
  { key: ["signing"], label: "Sign in your wallet" },
  { key: ["confirming"], label: "Confirm on Solana" },
  { key: ["done"], label: "Open your coin page" },
];
const ORDER: Phase[] = ["uploading", "preparing", "review", "signing", "confirming", "done"];

const PENDING_KEY = "qb:pending-launch";

const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const toB64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
};

export function LaunchForm({ enabled, network, initialGen, demo = false, draft = null, draftBuy = null }: { enabled: boolean; network: "mainnet" | "devnet"; initialGen: Gen; demo?: boolean; draft?: string | null; draftBuy?: string | null }) {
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
  // The generation the visitor saw when they started; used to flag a block arriving mid-form.
  const [seenHeight, setSeenHeight] = useState<number | null>(initialGen?.height ?? null);
  const [over, setOver] = useState(false);
  const prepared = useRef<{ launchId: string; tx: string; mint: Keypair; metadataId: string } | null>(null);
  const meta = useRef<{ id: string; key: string } | null>(null);
  const [final, setFinal] = useState<{ mint: string; signature: string | null; generation: number | null } | null>(null);
  const [draftState, setDraftState] = useState<"none" | "loading" | "ready" | "failed">(draft ? "loading" : "none");

  // A prepared draft (/launch?draft=<metadataId>&buy=0.1): its details and image were uploaded ahead of
  // time, so the form fills itself and the existing upload is reused. The visitor still reviews,
  // connects their wallet and approves; nothing launches without their signature.
  useEffect(() => {
    if (!draft || !/^[0-9a-f-]{36}$/.test(draft)) return;
    let stop = false;
    (async () => {
      try {
        const j = (await fetch(`/api/m/${draft}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error("missing"))))) as Record<string, string>;
        let blob: Blob | null = null;
        const local = await fetch(`/api/m/${draft}/image`);
        if (local.ok) blob = await local.blob();
        else if (j.image) blob = await fetch(j.image).then((r) => (r.ok ? r.blob() : null));
        if (!blob || stop) throw new Error("image");
        const type = blob.type && /^image\//.test(blob.type) ? blob.type : "image/png";
        const file = new File([blob], `${(j.symbol ?? "coin").toLowerCase()}.${type.split("/")[1]}`, { type, lastModified: 1 });
        const v = {
          name: j.name ?? "",
          symbol: j.symbol ?? "",
          description: j.description ?? "",
          website: j.website ?? "",
          twitter: j.twitter ?? "",
          telegram: j.telegram ?? "",
          buy: draftBuy && Number.isFinite(Number(draftBuy)) ? String(Number(draftBuy)) : "",
        };
        setValues(v);
        setImage(file);
        meta.current = { id: draft, key: JSON.stringify(v) + `${file.name}:${file.size}:${file.lastModified}` };
        setDraftState("ready");
      } catch {
        if (!stop) setDraftState("failed");
      }
    })();
    return () => {
      stop = true;
    };
  }, [draft, draftBuy]);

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
    void tick();
    const id = setInterval(tick, 15_000);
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
      <label htmlFor={`f-${k}`} style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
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

  const moved = gen && seenHeight != null && gen.height !== seenHeight && phase !== "done";
  const symbol = values.symbol.trim().toUpperCase();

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
        <div className="field">
          <span className="label" style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
            <span>Token image</span>
            <span className="hint">PNG, JPEG, GIF or WebP · up to 4 MB</span>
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
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" strokeWidth="1.4" />
                <circle cx="9" cy="10" r="1.8" stroke="currentColor" strokeWidth="1.4" />
                <path d="m4 18 5-5 4 4 3-3 4 4" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
              </svg>
            )}
            <span>
              <span style={{ display: "block", color: "var(--ink)", fontWeight: 500 }}>{image ? image.name : "Upload image"}</span>
              <span className="hint">{image ? "Click to replace" : "Click or drop a file here. Square images look best."}</span>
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
        <div className="row-2">
          {field("name", "Token name", { maxLength: 32, autoComplete: "off", placeholder: "e.g. Quantum Cat" }, "Up to 32 characters")}
          {field("symbol", "Ticker", { maxLength: 11, autoComplete: "off", placeholder: "QCAT", style: { textTransform: "uppercase" } }, "Up to 10")}
        </div>
        <div className="field">
          <label htmlFor="f-description" style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
            <span>Description</span>
            <span className="hint tnum">{values.description.length}/1000</span>
          </label>
          <textarea
            id="f-description"
            name="description"
            className="textarea"
            maxLength={1000}
            value={values.description}
            onChange={set("description")}
            disabled={busy}
            placeholder="A short description of your coin"
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? "e-description" : undefined}
          />
          {errors.description && <span id="e-description" className="err">{errors.description}</span>}
        </div>
        {field("website", "Website", { inputMode: "url", placeholder: "https://", autoComplete: "url" }, "Optional")}
        <div className="row-2">
          {field("twitter", "X profile", { inputMode: "url", placeholder: "https://x.com/…" }, "Optional")}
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

        {demo ? (
          <p className="notice notice-warn">
            <strong>Demo mode.</strong> Launching is turned off on this preview. You can fill in the form and see the preview; nothing is
            uploaded or sent.
          </p>
        ) : !enabled && (
          <p className="notice notice-warn">
            <strong>Launching is paused</strong> while the launch flow is tested on Solana {network}. You can fill in the form and preview
            your coin; the button unlocks when launches open.
          </p>
        )}
        {draftState === "loading" && <p className="notice">Loading the prepared coin…</p>}
        {draftState === "ready" && phase === "form" && (
          <p className="notice">
            <strong>Prepared coin loaded.</strong> Check the details below, then review the launch and approve it in your wallet.
          </p>
        )}
        {draftState === "failed" && (
          <p className="notice notice-err">This prepared coin could not be loaded. The link may be wrong; you can still fill in the form yourself.</p>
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
              Connect wallet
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
        <p className="hint" style={{ fontSize: "var(--fs-xs)" }}>
          You sign with your own wallet. QBLOCKS never asks for or stores private keys or seed phrases; the new coin&apos;s mint key is
          created in this browser tab and used once.
        </p>
      </form>

      <aside className="launch-side" aria-label="Launch summary">
        <div className="panel">
          <p className="label">Preview</p>
          <div className="preview-card" style={{ marginTop: "0.75rem" }}>
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="ph" src={preview} alt="" />
            ) : (
              <span className="ph monogram" aria-hidden="true" style={{ display: "grid", placeItems: "center" }}>{symbol.slice(0, 2) || "?"}</span>
            )}
            <div style={{ minWidth: 0 }}>
              <div className="n" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{values.name.trim() || "Token name"}</div>
              <div className="muted small">{symbol ? `$${symbol}` : "$TICKER"}{gen ? ` · Generation #${int(gen.height)}` : ""}</div>
            </div>
          </div>
          {values.description.trim() && <p className="muted small" style={{ marginTop: "0.75rem", overflowWrap: "anywhere" }}>{values.description.trim().slice(0, 180)}{values.description.trim().length > 180 ? "…" : ""}</p>}
        </div>

        <div className="panel">
          <div style={{ display: "flex", gap: "0.9rem", alignItems: "center" }}>
            <MiniCoin active size={52} />
            <div style={{ minWidth: 0 }}>
              <div className="label">Bitcoin generation</div>
              <div className="tnum" style={{ fontSize: "1.5rem", fontWeight: 600, letterSpacing: "-0.03em" }}>{gen ? `#${int(gen.height)}` : "Unavailable"}</div>
              <div className="muted small mono" title={gen?.fingerprint ?? ""}>
                {gen?.fingerprint ? `Fingerprint ${shortHash(gen.fingerprint, 8, 6)}` : gen ? "Fingerprint pending quantum randomness" : "Live data unavailable"}
              </div>
            </div>
          </div>
          {moved && (
            <div className="notice notice-warn" role="status" style={{ marginTop: "1rem" }}>
              <strong>A new Bitcoin block arrived.</strong> Generation #{int(seenHeight!)} is sealed; your coin will now join #{int(gen!.height)}.
              The generation is fixed when your transaction lands on Solana, not when you open this page.{" "}
              <button type="button" className="link" onClick={() => setSeenHeight(gen!.height)}>Got it</button>
            </div>
          )}
          <hr className="rule" style={{ margin: "1.1rem 0 0.4rem" }} />
          <dl className="launch-facts">
            <div><dt>Wallet</dt><dd className="tnum">{publicKey ? `${publicKey.toBase58().slice(0, 4)}…${publicKey.toBase58().slice(-4)}` : "Not connected"}</dd></div>
            <div><dt>Network</dt><dd>Solana {network}</dd></div>
            <div><dt>Wallet balance</dt><dd>{estimate ? sol(estimate.walletBalanceLamports) : "—"}</dd></div>
            <div><dt>Initial purchase</dt><dd>{estimate ? sol(estimate.initialBuyLamports) : values.buy ? `${values.buy} SOL` : "None"}</dd></div>
            <div><dt>Network fee</dt><dd>{estimate?.networkFeeLamports != null ? sol(estimate.networkFeeLamports) : "Simulated at review"}</dd></div>
            <div><dt>Estimated total</dt><dd>{estimate?.totalLamports != null ? `≈ ${sol(estimate.totalLamports)}` : estimate ? "Unavailable" : "Simulated at review"}</dd></div>
            <div><dt>QBLOCKS fee</dt><dd>None</dd></div>
          </dl>
          {estimate?.simulationError && <p className="notice notice-err" style={{ marginTop: "1rem" }}>{estimate.simulationError}</p>}
          {insufficient && !estimate?.simulationError && (
            <p className="notice notice-err" style={{ marginTop: "1rem" }}>This wallet doesn&apos;t hold enough SOL to cover the launch.</p>
          )}
          <p className="hint" style={{ marginTop: "0.75rem" }}>
            {estimate && !estimate.simulationError
              ? "Simulated against the current chain state: account rent, the initial purchase, the network fee and a small priority fee."
              : "The cost is account rent, the network fee and any initial purchase. Review simulates the exact amount against your wallet before you sign."}
          </p>
        </div>

        <div className="panel">
          <p className="sr-only" role="status" aria-live="polite">
            {STEPS.find((s) => s.key.includes(phase))?.label ?? (phase === "error" ? "Launch stopped. See the message above the button." : "")}
          </p>
          <ol className="steps" aria-label="Launch progress">
            {STEPS.map((s) => {
              const st = phase === "error" && s.key.includes(ORDER[Math.max(0, ORDER.indexOf("confirming"))]) ? "todo" : stepState(s.key);
              return (
                <li key={s.label} data-state={st} aria-current={st === "active" ? "step" : undefined} style={{ color: st === "todo" ? "var(--ink-3)" : "var(--ink)" }}>
                  {st === "active" ? <span className="spinner" aria-hidden="true" /> : <span className={`dot${st === "done" ? " dot-ok" : ""}`} aria-hidden="true" style={{ margin: "0 3.5px" }} />}
                  {s.label}
                </li>
              );
            })}
          </ol>
          {final && (
            <p className="notice notice-ok" role="status" style={{ marginTop: "1rem" }}>
              Launched into generation #{final.generation != null ? int(final.generation) : "—"}. Opening your coin page…
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
