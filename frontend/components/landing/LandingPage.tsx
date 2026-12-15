"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, BarChart3, Home, Sun, Zap } from "lucide-react";
import { SiteMenu } from "@/components/SiteMenu";
import { ConstellationBg } from "./ConstellationBg";
import { MiniGridModel } from "./MiniGridModel";
import styles from "./landing.module.css";

const DASH_PAGES = [
  { href: "/simulation", title: "Overview", icon: Sun, text: "The live 3D village with headline solar, battery and load numbers." },
  { href: "/simulation/energy", title: "Energy", icon: Zap, text: "Animated power flow, battery and solar gauges, 24 h chart." },
  { href: "/simulation/community", title: "Community", icon: Home, text: "Clinic, homes, shops and e-boda: requested vs served power." },
  { href: "/simulation/insights", title: "Insights", icon: BarChart3, text: "AI forecast, explainable decisions and Solaris vs baseline." },
] as const;

const SECTIONS = [
  { id: "top", label: "Intro" },
  { id: "problem", label: "Problem" },
  { id: "how", label: "System" },
  { id: "sim", label: "Simulation" },
  { id: "explore", label: "Dashboard" },
  { id: "path", label: "Roadmap" },
] as const;

export function LandingPage(): React.JSX.Element {
  const [activeSection, setActiveSection] = useState<string>("top");

  useEffect(() => {
    const revObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add(styles.rvIn);
          }
        }
      },
      { threshold: 0.12 },
    );
    document.querySelectorAll(`.${styles.rv}`).forEach((el) => revObserver.observe(el));

    const secObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.target.id) {
            setActiveSection(entry.target.id);
          }
        }
      },
      { threshold: 0.35 },
    );
    document.querySelectorAll("section[id]").forEach((el) => secObserver.observe(el));

    return () => {
      revObserver.disconnect();
      secObserver.disconnect();
    };
  }, []);

  return (
    <div className={styles.shell}>
      <ConstellationBg />

      <nav className={styles.topNav}>
        <Link className={styles.logo} href="/">
          SOLARIS<b>GRID AI</b>
        </Link>
        <div className={styles.navActions}>
          <a className={`${styles.pill} ${styles.hideMobile}`} href="#sim">
            24h Model
          </a>
          <Link className={`${styles.pill} ${styles.hideMobile}`} href="/simulation/energy">
            Energy
          </Link>
          <Link className={`${styles.pill} ${styles.hideMobile}`} href="/simulation/community">
            Community
          </Link>
          <Link className={`${styles.pill} ${styles.hideMobile}`} href="/simulation/insights">
            Insights
          </Link>
          <Link className={`${styles.pill} ${styles.pillPrimary}`} href="/simulation">
            3D Simulation <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
          <SiteMenu />
        </div>
      </nav>

      <nav className={styles.dots} aria-label="Section navigation">
        {SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className={activeSection === s.id ? styles.dotOn : ""}>
            <span>{s.label}</span>
            <i />
          </a>
        ))}
      </nav>

      <main className={styles.main}>
        <section id="top" className={`${styles.section} ${styles.hero}`}>
          <div className={styles.eyebrow}>IEEE KSYP 2026 · Renewable Energy · Prototype stage</div>
          <h1 className={`${styles.display} ${styles.heroTitle}`}>
            <span className={styles.out}>Sunlight.</span>
            <br />
            <span className={styles.lime}>Scheduled.</span>
          </h1>
          <p className={styles.heroLead}>
            An explainable energy-management layer for solar mini-grids. It moves flexible e-boda charging into the
            midday surplus and always protects clinics and water pumps first.
          </p>
          <div className={styles.ctaRow}>
            <Link className={styles.cta} href="/simulation">
              Launch 3D simulation
              <span className={styles.ctaCircle}>
                <ArrowRight size={16} aria-hidden="true" />
              </span>
            </Link>
            <a className={styles.ctaSecondary} href="#sim">
              Try 24h comparison below
            </a>
          </div>
          <div className={styles.facts}>
            <div>
              30–60 min
              <small>Demand forecast horizon</small>
            </div>
            <div>
              &lt; 2 s<small>Sensor-to-dashboard target</small>
            </div>
            <div>
              12 V<small>Safe low-voltage prototype</small>
            </div>
          </div>
        </section>

        <section id="problem" className={styles.section}>
          <div className={`${styles.eyebrow} ${styles.rv}`}>The problem</div>
          <h2 className={`${styles.display} ${styles.out} ${styles.sectionTitle} ${styles.rv}`}>
            Midday surplus.
            <br />
            Evening strain.
          </h2>
          <p className={`${styles.lead} ${styles.rv}`}>
            Mini-grids are proven for access, yet many are financially fragile. Solar peaks at noon while homes need
            power after sunset, and batteries are the largest cost. Unmanaged e-motorcycles would deepen the evening
            peak.
          </p>
          <div className={`${styles.grid} ${styles.g3}`}>
            <div className={`${styles.card} ${styles.rv}`}>
              <span className={styles.cardNum}>01</span>
              <h3>Low utilization</h3>
              <p>
                Demand is low and uneven, so many systems never reach the usage that makes them profitable.
              </p>
            </div>
            <div className={`${styles.card} ${styles.rv}`}>
              <span className={styles.cardNum}>02</span>
              <h3>Peak-driven oversizing</h3>
              <p>
                Columbia University modeling found that shedding about 5% of annual consumption on peak days can
                roughly halve generation costs.
              </p>
            </div>
            <div className={`${styles.card} ${styles.rv}`}>
              <span className={styles.cardNum}>03</span>
              <h3>E-mobility load</h3>
              <p>
                Unmanaged charging worsens peaks. Managed, it becomes a flexible load that fills the midday valley.
              </p>
            </div>
          </div>
        </section>

        <section id="how" className={styles.section}>
          <div className={`${styles.eyebrow} ${styles.rv}`}>The system</div>
          <h2 className={`${styles.display} ${styles.out} ${styles.sectionTitle} ${styles.rv}`}>
            Sense. Forecast.
            <br />
            Decide. Explain.
          </h2>
          <div className={`${styles.grid} ${styles.g4}`}>
            <div className={`${styles.step} ${styles.rv}`}>
              <h3>Sense</h3>
              <p>Solar, battery, zone loads and EV power measured every few seconds.</p>
              <code>ESP32 · INA219 · MQTT</code>
            </div>
            <div className={`${styles.step} ${styles.rv}`}>
              <h3>Forecast</h3>
              <p>Demand predicted 30–60 minutes ahead and compared with a persistence baseline.</p>
              <code>FastAPI · XGBoost</code>
            </div>
            <div className={`${styles.step} ${styles.rv}`}>
              <h3>Decide</h3>
              <p>A transparent, priority-weighted optimizer with battery and safety limits.</p>
              <code>Rule-based · auditable</code>
            </div>
            <div className={`${styles.step} ${styles.rv}`}>
              <h3>Explain</h3>
              <p>
                Every action is shown with its reason. If the network drops, the edge node falls back to safe local
                rules.
              </p>
              <code>Next.js dashboard</code>
            </div>
          </div>
          <div className={`${styles.chips} ${styles.rv}`}>
            <span>
              Clinic <b>100</b>
            </span>
            <span>
              Water pump <b>90</b>
            </span>
            <span>
              Homes <b>80</b>
            </span>
            <span>
              Shops <b>60</b>
            </span>
            <span>
              EV charging <b>50</b> flexible
            </span>
            <span>
              Flexible loads <b>30</b>
            </span>
          </div>
        </section>

        <MiniGridModel />

        <section id="explore" className={styles.section}>
          <div className={`${styles.eyebrow} ${styles.rv}`}>The dashboard</div>
          <h2 className={`${styles.display} ${styles.out} ${styles.sectionTitle} ${styles.rv}`}>
            Four pages.
            <br />
            One live grid.
          </h2>
          <div className={`${styles.grid} ${styles.g4}`}>
            {DASH_PAGES.map(({ href, title, icon: Icon, text }, i) => (
              <Link key={href} href={href} className={`${styles.card} ${styles.pageCard} ${styles.rv}`}>
                <span className={styles.cardNum}>0{i + 1}</span>
                <Icon size={26} aria-hidden="true" className={styles.pageIcon} />
                <h3>{title}</h3>
                <p>{text}</p>
                <span className={styles.pageGo}>
                  Open <ArrowRight size={14} aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section id="path" className={styles.section}>
          <div className={`${styles.eyebrow} ${styles.rv}`}>Roadmap</div>
          <h2 className={`${styles.display} ${styles.out} ${styles.sectionTitle} ${styles.rv}`}>
            From demo
            <br />
            to pilot.
          </h2>
          <div className={`${styles.road} ${styles.rv}`}>
            <div>
              <b>Prototype</b>
              <small>Now – month 1</small>
              <p>Hardware demonstrator, simulation, dashboard.</p>
            </div>
            <div>
              <b>Validate</b>
              <small>Months 2–6</small>
              <p>Operator interviews, real load data, retrained forecast.</p>
            </div>
            <div>
              <b>Pilot</b>
              <small>Months 7–18</small>
              <p>1–5 sites with engineer sign-off and an EPRA-compliant partner.</p>
            </div>
            <div>
              <b>Scale</b>
              <small>Years 2–3</small>
              <p>20–50 sites, charging partnerships, carbon MRV.</p>
            </div>
            <div>
              <b>Expand</b>
              <small>Year 3+</small>
              <p>East African markets and multi-grid coordination.</p>
            </div>
          </div>
        </section>

        <section className={`${styles.section} ${styles.end}`}>
          <Link className={styles.bigLink} href="/simulation">
            Launch 3D simulation
          </Link>
          <Link className={styles.bigLink} href="/simulation/insights">
            Explore insights
          </Link>
          <a className={styles.bigLink} href="#sim">
            Run 24h model
          </a>
          <a className={styles.bigLink} href="#how">
            See how it works
          </a>
          <a className={styles.bigLink} href="#top">
            Back to top
          </a>
          <p className={styles.foot}>
            Solaris Grid AI · IEEE KSYP 2026
            <br />
            Prototype-stage project. Figures labelled illustrative are assumptions, not measured results.
          </p>
        </section>
      </main>
    </div>
  );
}
