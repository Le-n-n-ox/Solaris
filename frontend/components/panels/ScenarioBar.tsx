'use client';

import type { ReactNode } from 'react';
import {
  Circle,
  CloudSun,
  Gauge,
  Languages,
  Pause,
  Play,
  PlugZap,
  RotateCw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { Lang } from './types';

type ScenarioKey = 'cloud' | 'spike' | 'ev';

type ScenarioBarProps = {
  onScenario: (k: ScenarioKey) => void;
  onDemo: () => void;
  onRecord: () => void;
  recording: boolean;
  autoRotate: boolean;
  onAutoRotate: (v: boolean) => void;
  speed: number;
  onSpeed: () => void;
  voice: boolean;
  onVoice: (v: boolean) => void;
  lang: Lang;
  onLang: () => void;
  paused: boolean;
  onPause: () => void;
};

const LANG_LABEL: Record<Lang, string> = { en: 'EN', sw: 'SW', luo: 'LUO' };
const LANG_NAME: Record<Lang, string> = { en: 'English', sw: 'Kiswahili', luo: 'Dholuo' };

type BtnProps = {
  onClick: () => void;
  title: string;
  active?: boolean;
  activeColor?: string;
  children: ReactNode;
  label: string;
  /** Visible keyboard-shortcut chip (titles stay byte-identical for verify.mjs). */
  kbd?: string;
};

function Kbd({ k }: { k: string }) {
  return (
    <kbd
      className="font-body hidden rounded border border-[rgb(var(--fg-rgb) / 0.14)] bg-[rgb(var(--fg-rgb)/0.05)] px-1 text-[10px] leading-4 text-[var(--c-muted)] md:inline-block"
      aria-hidden
    >
      {k}
    </kbd>
  );
}

function Btn({ onClick, title, active, activeColor, children, label, kbd }: BtnProps) {
  const color = active === true ? (activeColor ?? '#f5b301') : 'var(--c-text)';
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active ?? false}
      className="font-body flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors"
      style={{
        background: active === true ? `${color}1f` : 'rgb(var(--fg-rgb) / 0.04)',
        border: `1px solid ${active === true ? `${color}66` : 'rgb(var(--fg-rgb) / 0.10)'}`,
        // Blend toward the theme text colour so accent labels stay legible in light mode.
        color: active === true ? `color-mix(in srgb, ${color} 55%, var(--c-text))` : color,
        cursor: 'pointer',
      }}
    >
      {children}
      <span className="hidden sm:inline">{label}</span>
      {kbd !== undefined && <Kbd k={kbd} />}
    </button>
  );
}

export function ScenarioBar({
  onScenario,
  onDemo,
  onRecord,
  recording,
  autoRotate,
  onAutoRotate,
  speed,
  onSpeed,
  voice,
  onVoice,
  lang,
  onLang,
  paused,
  onPause,
}: ScenarioBarProps) {
  return (
    <div
      className="panel-surface flex flex-wrap items-center gap-2 rounded-2xl p-3"
      style={{
        background: 'rgb(var(--panel-rgb) / 0.94)',
      }}
      role="toolbar"
      aria-label="Demo controls"
    >
      <Btn onClick={() => onScenario('cloud')} title="Simulate cloud cover" label="Cloud" kbd="1">
        <CloudSun size={15} aria-hidden />
      </Btn>
      <Btn onClick={() => onScenario('spike')} title="Simulate demand spike" label="Spike" kbd="2">
        <Zap size={15} aria-hidden />
      </Btn>
      <Btn onClick={() => onScenario('ev')} title="E-boda arrives to charge" label="E-boda" kbd="3">
        <PlugZap size={15} aria-hidden />
      </Btn>
      <Btn
        onClick={onPause}
        title={paused ? 'Resume simulation (Space)' : 'Pause simulation (Space)'}
        label={paused ? 'Resume' : 'Pause'}
        kbd="␣"
        active={paused}
        activeColor="#f5b301"
      >
        {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
      </Btn>

      <span className="mx-1 hidden h-6 w-px bg-[rgb(var(--fg-rgb) / 0.10)] sm:inline-block" aria-hidden />

      <Btn onClick={onDemo} title="Play scripted 90 s camera tour" label="Play demo">
        <Play size={15} aria-hidden />
      </Btn>
      <Btn
        onClick={onRecord}
        title={recording ? 'Stop recording' : 'Record screen'}
        label={recording ? 'Stop' : 'Record'}
        active={recording}
        activeColor="#ff5d5d"
      >
        <Circle size={13} fill={recording ? '#ff5d5d' : 'none'} aria-hidden />
      </Btn>
      <Btn
        onClick={() => onAutoRotate(!autoRotate)}
        title="Toggle auto-rotate"
        label="Rotate"
        active={autoRotate}
        activeColor="#35d3ff"
      >
        <RotateCw size={15} aria-hidden />
      </Btn>
      <Btn onClick={onSpeed} title="Cycle simulation speed" label={`×${speed}`}>
        <Gauge size={15} aria-hidden />
      </Btn>
      <Btn
        onClick={() => onVoice(!voice)}
        title={voice ? 'Mute narration' : 'Enable narration'}
        label={voice ? 'Voice on' : 'Muted'}
        active={voice}
        activeColor="#3ddc84"
      >
        {voice ? <Volume2 size={15} aria-hidden /> : <VolumeX size={15} aria-hidden />}
      </Btn>
      <Btn onClick={onLang} title={`Narration language: ${LANG_NAME[lang]} — click to change`} label={LANG_LABEL[lang]} kbd="L">
        <Languages size={15} aria-hidden />
      </Btn>
    </div>
  );
}
