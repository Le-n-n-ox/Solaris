"use client";

import Link from "next/link";
import { themeColors } from "@/lib/themes";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import styles from "./landing.module.css";

const N = 240;
const DT = 0.1;
const CAP = 8000;
const FL = 0.2;
const MX = 0.95;
const EVM = 300;
const IDS = ["clinic", "water", "homes", "shops"] as const;

type LoadId = (typeof IDS)[number];
type NodeId = "solar" | "batt" | LoadId | "ev";

interface MetricsAcc {
  e: number;
  d: number;
  pk: number;
  uc: number;
  cu: number;
  ev: number;
  evs: number;
  n: number;
}

interface GridSide {
  soc: number;
  need: number;
  H: number[];
  M: MetricsAcc;
  w: Partial<Record<LoadId | "ev", number>>;
  q: Partial<Record<LoadId | "ev", number>>;
  s: number;
  chg: number;
  dis: number;
  why: string;
}

interface LogEntry {
  time: string;
  text: string;
}

interface SimView {
  T: number;
  socPct: number;
  why: string;
  log: LogEntry[];
  spikeActive: boolean;
  cloudActive: boolean;
  nodes: Record<NodeId, { p: number; max: number; color: string; text: string }>;
  metrics: { label: string; unmanaged: string; solaris: string }[];
}

const NP: Record<NodeId, { x: number; y: number; label: string }> = {
  solar: { x: 60, y: 50, label: "Solar" },
  batt: { x: 60, y: 250, label: "Battery" },
  clinic: { x: 380, y: 34, label: "Clinic" },
  water: { x: 410, y: 110, label: "Water pump" },
  homes: { x: 410, y: 190, label: "Homes" },
  shops: { x: 380, y: 266, label: "Shops" },
  ev: { x: 225, y: 282, label: "E-boda charging" },
};

const NODE_KEYS: NodeId[] = ["solar", "batt", "clinic", "water", "homes", "shops", "ev"];

const cl = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const gauss = (h: number, m: number, s: number): number => Math.exp(-((h - m) ** 2) / (2 * s * s));
const fmt = (h: number): string =>
  `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`;

function makeSide(): GridSide {
  return {
    soc: 0.6 * CAP,
    need: 0,
    H: [],
    M: { e: 0, d: 0, pk: 0, uc: 0, cu: 0, ev: 0, evs: 0, n: 0 },
    w: {},
    q: {},
    s: 0,
    chg: 0,
    dis: 0,
    why: "",
  };
}

function acct(
  st: GridSide,
  T: number,
  w: Record<LoadId | "ev", number>,
  q: Record<LoadId | "ev", number>,
  s: number,
  chg: number,
  dis: number,
  cu: number,
  idx: number,
): void {
  const M = st.M;
  const sv = w.clinic + w.water + w.homes + w.shops + w.ev;
  M.e += sv * DT;
  if (T >= 9 && T < 16) M.d += sv * DT;
  M.pk = Math.max(M.pk, sv);
  M.n += DT;
  M.uc += (q.clinic - w.clinic + q.water - w.water) * DT;
  M.cu += cu * DT;
  M.ev += w.ev * DT;
  M.evs += Math.min(w.ev, Math.max(0, s - (sv - w.ev))) * DT;
  st.H[idx] = sv;
  st.w = w;
  st.q = q;
  st.s = s;
  st.chg = chg;
  st.dis = dis;
}

function buildView(T: number, U: GridSide, O: GridSide, log: LogEntry[], spike: number, cloud: number): SimView {
  const cColor = (p: number, q: number): string => (q < 1 ? "#6b7d70" : p < q * 0.98 ? "#ffb020" : themeColors().accent2Hex);
  const evW = O.w.ev ?? 0;
  const f = (a: number, b: number): number => (b > 0 ? a / b : 0);

  return {
    T,
    socPct: Math.round((O.soc / CAP) * 100),
    why: O.why,
    log: [...log],
    spikeActive: spike > 0,
    cloudActive: cloud > 0,
    nodes: {
      solar: { p: O.s, max: 2000, color: themeColors().accentHex, text: `${Math.round(O.s)} W` },
      batt: {
        p: O.chg - O.dis,
        max: 1500,
        color: O.chg >= O.dis ? themeColors().accent2Hex : "#ff8a3d",
        text: `${Math.round((O.soc / CAP) * 100)}% charge`,
      },
      clinic: {
        p: O.w.clinic ?? 0,
        max: 260,
        color: cColor(O.w.clinic ?? 0, O.q.clinic ?? 0),
        text: `${Math.round(O.w.clinic ?? 0)} W`,
      },
      water: {
        p: O.w.water ?? 0,
        max: 260,
        color: cColor(O.w.water ?? 0, O.q.water ?? 0),
        text: `${Math.round(O.w.water ?? 0)} W`,
      },
      homes: {
        p: O.w.homes ?? 0,
        max: 260,
        color: cColor(O.w.homes ?? 0, O.q.homes ?? 0),
        text: `${Math.round(O.w.homes ?? 0)} W`,
      },
      shops: {
        p: O.w.shops ?? 0,
        max: 260,
        color: cColor(O.w.shops ?? 0, O.q.shops ?? 0),
        text: `${Math.round(O.w.shops ?? 0)} W`,
      },
      ev: {
        p: evW,
        max: EVM,
        color: evW > 1 ? themeColors().accent2Hex : O.need > 1 ? "#ffb020" : "#6b7d70",
        text: evW > 1 ? `${Math.round(evW)} W` : O.need > 1 ? "delayed" : "idle",
      },
    },
    metrics: [
      {
        label: "Daytime load share (9–16)",
        unmanaged: `${(100 * f(U.M.d, U.M.e)).toFixed(0)}%`,
        solaris: `${(100 * f(O.M.d, O.M.e)).toFixed(0)}%`,
      },
      {
        label: "Peak-to-average ratio",
        unmanaged: U.M.n > 1 ? (U.M.pk / (U.M.e / U.M.n)).toFixed(2) : "–",
        solaris: O.M.n > 1 ? (O.M.pk / (O.M.e / O.M.n)).toFixed(2) : "–",
      },
      {
        label: "Unserved critical load",
        unmanaged: `${Math.round(U.M.uc)} Wh`,
        solaris: `${Math.round(O.M.uc)} Wh`,
      },
      {
        label: "Curtailed solar",
        unmanaged: `${Math.round(U.M.cu)} Wh`,
        solaris: `${Math.round(O.M.cu)} Wh`,
      },
      {
        label: "Solar share of EV charge",
        unmanaged: U.M.ev > 1 ? `${(100 * f(U.M.evs, U.M.ev)).toFixed(0)}%` : "–",
        solaris: O.M.ev > 1 ? `${(100 * f(O.M.evs, O.M.ev)).toFixed(0)}%` : "–",
      },
    ],
  };
}

export function MiniGridModel(): React.JSX.Element {
  const sectionRef = useRef<HTMLElement | null>(null);
  const chartRef = useRef<HTMLCanvasElement | null>(null);

  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(1.2);
  const runningRef = useRef(running);
  const speedRef = useRef(speed);
  runningRef.current = running;
  speedRef.current = speed;

  const simRef = useRef({
    T: 5,
    U: makeSide(),
    O: makeSide(),
    SH: [] as number[],
    spike: 0,
    cloud: 0,
    log: [] as LogEntry[],
    lk: -1,
    vis: false,
  });

  const stepSim = (): SimView => {
    const s = simRef.current;
    const h = s.T;
    const sp = s.spike > 0;
    const r: Record<LoadId, number> = {
      clinic: 100,
      water: h >= 8 && h < 16 ? 90 : 15,
      homes: (50 + 170 * gauss(h, 19.5, 1.6) + 40 * gauss(h, 6.8, 0.8)) * (sp ? 1.2 : 1),
      shops: (30 + 220 * gauss(h, 12.5, 3) * (h > 6 && h < 19 ? 1 : 0.3)) * (sp ? 1.9 : 1),
    };
    const solar = 2000 * Math.pow(Math.max(0, Math.sin((Math.PI * (h - 6)) / 12)), 1.2) * (s.cloud > 0 ? 0.3 : 1);
    const idx = Math.min(N - 1, Math.floor(h / DT));
    s.SH[idx] = solar;

    [7.5, 17.5].forEach((a, k) => {
      if (h - DT < a && h >= a) {
        const n = k ? 1500 : 900;
        s.U.need += n;
        s.O.need += n;
      }
    });

    // Unmanaged mode
    {
      const u = s.U;
      const eW = Math.min(EVM, u.need / DT);
      const q: Record<LoadId | "ev", number> = { ...r, ev: eW };
      const tot = r.clinic + r.water + r.homes + r.shops + eW;
      const dis = Math.max(0, Math.min(tot - solar, 1500, (u.soc - 0.05 * CAP) / DT));
      const frac = Math.min(1, (solar + dis) / tot);
      let chg = 0;
      let cu = 0;
      if (solar > tot) {
        chg = Math.min(solar - tot, 1200, (MX * CAP - u.soc) / DT);
        cu = solar - tot - chg;
      }
      u.soc = cl(u.soc + (chg - dis) * DT, 0.05 * CAP, MX * CAP);
      u.need -= eW * frac * DT;
      const w: Record<LoadId | "ev", number> = {
        clinic: q.clinic * frac,
        water: q.water * frac,
        homes: q.homes * frac,
        shops: q.shops * frac,
        ev: q.ev * frac,
      };
      acct(u, s.T, w, q, solar, chg, dis, cu, idx);
    }

    // Solaris-managed mode
    {
      const o = s.O;
      const peak = h >= 17 && h < 21.5;
      const eReq = Math.min(EVM, o.need / DT);
      const bA = Math.max(0, Math.min(1500, (o.soc - FL * CAP) / DT));
      const bC = Math.max(0, Math.min(1500, (o.soc - 0.05 * CAP) / DT));

      const cs = Math.min(r.clinic + r.water, solar + bC);
      const clinicW = Math.min(r.clinic, cs);
      const waterW = Math.min(r.water, cs - clinicW);
      let rem = Math.max(0, solar + bA - clinicW - waterW);
      const homesW = Math.min(r.homes, rem);
      rem -= homesW;
      const shopsW = Math.min(r.shops, rem);

      const T0 = clinicW + waterW + homesW + shopsW;
      const sur = Math.max(0, solar - T0);
      let eW = 0;
      if (sur > 0) eW = Math.min(eReq, sur);
      else if (!peak && h > 7 && h < 17 && o.soc > 0.8 * CAP) eW = Math.min(eReq, 120);
      else if (h >= 21.5 && o.soc > 0.55 * CAP) eW = Math.min(eReq, 100);

      const w: Record<LoadId | "ev", number> = {
        clinic: clinicW,
        water: waterW,
        homes: homesW,
        shops: shopsW,
        ev: eW,
      };
      const dis = Math.max(0, T0 + eW - solar);
      const chg = Math.min(Math.max(0, sur - eW), 1200, (MX * CAP - o.soc) / DT);
      const cu = Math.max(0, sur - eW - chg);
      const short = T0 < r.clinic + r.water + r.homes + r.shops - 1;
      const E = Math.round(eW);
      const R = Math.round(eReq);

      let k: number;
      let text: string;
      if (o.soc <= FL * CAP + 30 && solar < T0 + 1) {
        k = 0;
        text = "Battery at the 20% floor: only critical loads are served, EV charging is off.";
      } else if (short && s.cloud > 0) {
        k = 1;
        text = "Cloud cover: solar down 70%. Non-critical loads optimized, EV delayed, battery protected.";
      } else if (short) {
        k = 2;
        text = "Supply short: clinic and water protected first, shops throttled, EV delayed.";
      } else if (s.spike > 0) {
        k = 3;
        text = "Shop demand spike: EV and flexible loads reduced, battery supports the peak, clinic unaffected.";
      } else if (peak && o.need > 0 && eW < eReq) {
        k = 4;
        text = "Evening peak forecast: EV charging held back, battery preserved for homes.";
      } else if (eW > 0 && sur > 0) {
        k = 5;
        text = `Surplus solar: EV charging at ${E} W of ${R} W requested, remainder charges the battery.`;
      } else if (eW > 0) {
        k = 6;
        text = `Battery is high and no peak is ahead: EV charging at ${E} W from stored solar.`;
      } else if (sur > 0 && chg > 0) {
        k = 7;
        text = "Surplus solar: charging the battery, no EV waiting.";
      } else if (sur > 0) {
        k = 8;
        text = "Battery full: surplus is curtailed until an EV or load can use it.";
      } else {
        k = 9;
        text = "Balanced: all loads served from solar and battery.";
      }

      o.soc = cl(o.soc + (chg - dis) * DT, 0.05 * CAP, MX * CAP);
      o.need -= eW * DT;
      acct(o, s.T, w, { ...r, ev: eReq }, solar, chg, dis, cu, idx);
      o.why = text;
      if (k !== s.lk) {
        s.lk = k;
        s.log.unshift({
          time: fmt(s.T),
          text: text.replace(/ at \d+ W of \d+ W requested/, ""),
        });
        s.log.length = Math.min(s.log.length, 4);
      }
    }

    s.spike = Math.max(0, s.spike - DT);
    s.cloud = Math.max(0, s.cloud - DT);
    s.T += DT;
    if (s.T >= 24) {
      s.T -= 24;
      const keep = [s.U.soc, s.U.need, s.O.soc, s.O.need];
      s.U = makeSide();
      s.O = makeSide();
      s.SH = [];
      s.U.soc = keep[0];
      s.U.need = keep[1];
      s.O.soc = keep[2];
      s.O.need = keep[3];
    }

    return buildView(s.T, s.U, s.O, s.log, s.spike, s.cloud);
  };

  const [view, setView] = useState<SimView>(() => stepSim());

  const drawChart = (): void => {
    const canvas = chartRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = canvas.clientWidth || 1;
    const chh = canvas.clientHeight || 1;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(chh * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(chh * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, chh);

    const s = simRef.current;
    const p = 12;
    const X = (hr: number): number => p + ((cw - 2 * p) * hr) / 24;
    const Y = (val: number): number => chh - 22 - ((chh - 34) * val) / 2200;
    const idx = Math.floor(s.T / DT);

    ctx.font = "10px system-ui, sans-serif";
    ctx.fillStyle = themeColors().muted;
    ctx.strokeStyle = `rgba(${themeColors().accent},.1)`;
    ctx.lineWidth = 1;
    ctx.textAlign = "center";

    [0, 6, 12, 18, 24].forEach((hr) => {
      ctx.beginPath();
      ctx.moveTo(X(hr), 10);
      ctx.lineTo(X(hr), chh - 22);
      ctx.stroke();
      ctx.fillText(`${hr}:00`, X(hr), chh - 8);
    });

    ctx.beginPath();
    ctx.moveTo(X(0), Y(0));
    for (let k = 0; k <= idx; k += 1) {
      ctx.lineTo(X(k * DT), Y(s.SH[k] ?? 0));
    }
    ctx.lineTo(X(idx * DT), Y(0));
    ctx.fillStyle = `rgba(${themeColors().accent},.14)`;
    ctx.fill();

    const drawLine = (arr: number[], color: string): void => {
      ctx.beginPath();
      let started = false;
      for (let k = 0; k <= idx; k += 1) {
        const val = arr[k];
        if (val == null) continue;
        if (started) ctx.lineTo(X(k * DT), Y(val));
        else {
          ctx.moveTo(X(k * DT), Y(val));
          started = true;
        }
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    };

    drawLine(s.U.H, "#ff8a3d");
    drawLine(s.O.H, themeColors().accent2Hex);

    ctx.strokeStyle = `rgba(${themeColors().accent},.6)`;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(X(s.T), 10);
    ctx.lineTo(X(s.T), chh - 22);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setRunning(false);
    }

    const sec = sectionRef.current;
    let observer: IntersectionObserver | null = null;
    if (sec) {
      observer = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            simRef.current.vis = e.isIntersecting;
          }
        },
        { threshold: 0.04 },
      );
      observer.observe(sec);
    }

    let lt = 0;
    let acc = 0;
    let rafId = 0;
    const loop = (t: number): void => {
      const dt = Math.min(0.1, (t - lt) / 1000 || 0);
      lt = t;
      if (simRef.current.vis && runningRef.current) {
        acc += (dt * speedRef.current) / DT;
        let stepped: SimView | null = null;
        while (acc >= 1) {
          acc -= 1;
          stepped = stepSim();
        }
        if (stepped) setView(stepped);
      }
      rafId = window.requestAnimationFrame(loop);
    };

    drawChart();
    const onResize = (): void => drawChart();
    window.addEventListener("resize", onResize);
    rafId = window.requestAnimationFrame(loop);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    drawChart();
  }, [view]);

  const refreshView = (): void => {
    const s = simRef.current;
    setView(buildView(s.T, s.U, s.O, s.log, s.spike, s.cloud));
  };

  const triggerSpike = (): void => {
    simRef.current.spike = 1.5;
    refreshView();
  };

  const triggerCloud = (): void => {
    simRef.current.cloud = 1.5;
    refreshView();
  };

  const triggerEv = (): void => {
    simRef.current.U.need += 1200;
    simRef.current.O.need += 1200;
    refreshView();
  };

  const resetSim = (): void => {
    const s = simRef.current;
    s.T = 5;
    s.U = makeSide();
    s.O = makeSide();
    s.SH = [];
    s.log = [];
    s.lk = -1;
    s.spike = 0;
    s.cloud = 0;
    setView(stepSim());
  };

  return (
    <section id="sim" ref={sectionRef} className={styles.section}>
      <div className={styles.simHeaderRow}>
        <div>
          <div className={`${styles.eyebrow} ${styles.rv}`}>Interactive model</div>
          <h2 className={`${styles.display} ${styles.out} ${styles.sectionTitle} ${styles.rv}`}>
            Watch it
            <br />
            <span className={styles.lime}>decide.</span>
          </h2>
          <p className={`${styles.lead} ${styles.rv}`}>
            A 24-hour mini-grid runs twice on identical solar and demand: one unmanaged, one with Solaris. Trigger
            events and watch the decision panel explain every move.
          </p>
        </div>
        <Link href="/simulation" className={`${styles.pill} ${styles.pillPrimary} ${styles.rv}`}>
          Open 3D village simulation <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </div>

      <div className={`${styles.simGrid} ${styles.rv}`}>
        <div className={styles.simCol}>
          <div className={styles.box}>
            <h4>Component network · Solaris-managed</h4>
            <svg
              className={styles.netSvg}
              viewBox="0 0 450 310"
              role="img"
              aria-label="Live power flows between solar, battery, loads and the AI core"
            >
              {NODE_KEYS.map((k) => {
                const { x, y } = NP[k];
                const n = view.nodes[k];
                const ratio = cl(Math.abs(n.p) / n.max, 0, 1);
                return (
                  <line
                    key={`l-${k}`}
                    x1={225}
                    y1={150}
                    x2={x}
                    y2={y}
                    className={styles.netLine}
                    style={{
                      strokeWidth: 1 + 4.5 * ratio,
                      stroke: n.color,
                      opacity: 0.25 + 0.75 * ratio,
                    }}
                  />
                );
              })}
              <circle cx={225} cy={150} r={22} className={styles.netCore} />
              <text x={225} y={154} className={styles.netCoreText}>
                AI
              </text>
              {NODE_KEYS.map((k) => {
                const { x, y, label } = NP[k];
                const n = view.nodes[k];
                return (
                  <g key={`n-${k}`}>
                    <circle cx={x} cy={y} r={9} className={styles.netNode} style={{ fill: n.color }} />
                    <text x={x} y={y - 16} className={styles.netLabel}>
                      {label}
                    </text>
                    <text x={x} y={y + 25} className={styles.netVal}>
                      {n.text}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className={styles.box}>
            <h4>Total power vs time (W)</h4>
            <canvas ref={chartRef} className={styles.chartCanvas} />
            <div className={styles.legend}>
              <span>
                <i style={{ background: "var(--c-accent)" }} />
                Solar
              </span>
              <span>
                <i style={{ background: "#ff8a3d" }} />
                Unmanaged
              </span>
              <span>
                <i style={{ background: "var(--c-accent2)" }} />
                Solaris
              </span>
            </div>
          </div>
        </div>

        <div className={styles.simCol}>
          <div className={styles.box}>
            <h4>Controls</h4>
            <div className={styles.ctl}>
              <button
                type="button"
                className={`${styles.btn} ${view.spikeActive ? styles.btnOn : ""}`}
                onClick={triggerSpike}
              >
                Demand spike
              </button>
              <button
                type="button"
                className={`${styles.btn} ${view.cloudActive ? styles.btnOn : ""}`}
                onClick={triggerCloud}
              >
                Cloud cover
              </button>
              <button type="button" className={styles.btn} onClick={triggerEv}>
                EV arrives
              </button>
            </div>
            <div className={styles.ctl} style={{ marginTop: 8 }}>
              <button type="button" className={styles.btn} onClick={() => setRunning((r) => !r)}>
                {running ? "Pause" : "Play"}
              </button>
              <select
                aria-label="Simulation speed"
                className={`${styles.btn} ${styles.selectBtn}`}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
              >
                <option value={0.6}>Slow</option>
                <option value={1.2}>Normal</option>
                <option value={2.4}>Fast</option>
              </select>
              <button type="button" className={styles.btn} onClick={resetSim}>
                Reset
              </button>
            </div>
            <div className={styles.clock}>
              <b>{fmt(view.T)}</b>
              <span>Battery {view.socPct}% · floor 20%</span>
            </div>
            <div className={styles.bar}>
              <i style={{ width: `${view.socPct}%` }} />
            </div>
          </div>

          <div className={styles.box}>
            <h4>Decision panel</h4>
            <div className={styles.why}>
              <small>Action and reason</small>
              <span>{view.why}</span>
            </div>
            <ul className={styles.log}>
              {view.log.map((entry, idx) => (
                <li key={`${entry.time}-${idx}`}>
                  <b>{entry.time}</b>
                  {entry.text}
                </li>
              ))}
            </ul>
          </div>

          <div className={styles.box}>
            <h4>Metrics since 00:00</h4>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th />
                  <th>Unmanaged</th>
                  <th>Solaris</th>
                </tr>
              </thead>
              <tbody>
                {view.metrics.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td className={styles.u}>{row.unmanaged}</td>
                    <td className={styles.s}>{row.solaris}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <p className={styles.note}>
        Prototype-stage simulation with illustrative assumptions (2 kWp solar, 8 kWh battery, 300 W per EV charger,
        about 10 kWh/day of load). Values are not measured results. Unmanaged mode serves loads first-come with EVs
        charging at full power on arrival.
      </p>
    </section>
  );
}
