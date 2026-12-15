"use client";

import { useEffect, useRef } from "react";
import { themeColors } from "@/lib/themes";
import styles from "./landing.module.css";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hot: boolean;
}

type Star = [number, number, number];

export function ConstellationBg(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let particles: Particle[] = [];
    let stars: Star[] = [];
    let mx = 0.5;
    let my = 0.5;
    let rafId = 0;

    const resize = (): void => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      const count = Math.round((w * h) / 42000) + 12;
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        r: 1.5 + Math.random() * 2.5,
        hot: Math.random() < 0.22,
      }));
      stars = Array.from({ length: 110 }, () => [
        Math.random() * w,
        Math.random() * h,
        Math.random() * 1.2 + 0.3,
      ]);
    };

    const onMove = (e: MouseEvent): void => {
      if (w > 0 && h > 0) {
        mx = e.clientX / w;
        my = e.clientY / h;
      }
    };

    const draw = (t: number): void => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "rgba(94,234,212,.35)";
      for (const d of stars) {
        ctx.fillRect(d[0], (d[1] + t * 0.004 * d[2]) % h, d[2], d[2]);
      }

      const ox = (mx - 0.5) * 30;
      const oy = (my - 0.5) * 30;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < -20) p.x = w + 20;
        if (p.x > w + 20) p.x = -20;
        if (p.y < -20) p.y = h + 20;
        if (p.y > h + 20) p.y = -20;
      }

      for (let i = 0; i < particles.length; i += 1) {
        for (let j = i + 1; j < particles.length; j += 1) {
          const a = particles[i];
          const b = particles[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < 170) {
            ctx.strokeStyle = `rgba(${themeColors().accent2},${0.22 * (1 - d / 170)})`;
            ctx.beginPath();
            ctx.moveTo(a.x + (ox * a.r) / 3, a.y + (oy * a.r) / 3);
            ctx.lineTo(b.x + (ox * b.r) / 3, b.y + (oy * b.r) / 3);
            ctx.stroke();
          }
        }
      }

      for (const p of particles) {
        const pu = 0.6 + 0.4 * Math.sin(t / 700 + p.x);
        ctx.fillStyle = p.hot ? `rgba(${themeColors().accent},${pu})` : `rgba(${themeColors().accent2},.85)`;
        ctx.shadowColor = p.hot ? themeColors().accentHex : themeColors().accent2Hex;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(p.x + (ox * p.r) / 3, p.y + (oy * p.r) / 3, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    };

    const loop = (t: number): void => {
      draw(t);
      rafId = window.requestAnimationFrame(loop);
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", onMove);

    if (reducedMotion) {
      draw(0);
    } else {
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return <canvas ref={canvasRef} className={styles.bgCanvas} aria-hidden="true" />;
}
