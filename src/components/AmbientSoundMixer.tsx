import React, { useEffect, useRef, useState } from 'react';
import { CloudRain, Flame, Headphones, Music, Pause, Play, Volume2, VolumeX, Waves, Wind } from 'lucide-react';
import { StatusPill } from '@/components/ui/Clay';

type ChannelId = 'rain' | 'brown' | 'fireplace' | 'hum';

interface ChannelDef {
  id: ChannelId;
  label: string;
  color: string;
  icon: typeof CloudRain;
}

const CHANNELS: ChannelDef[] = [
  { id: 'rain', label: 'Rain', color: '#3B82D6', icon: CloudRain },
  { id: 'brown', label: 'Brown Noise', color: '#6B52D6', icon: Wind },
  { id: 'fireplace', label: 'Fireplace', color: '#E07A57', icon: Flame },
  { id: 'hum', label: 'Soft Hum', color: '#3DA56D', icon: Waves },
];

interface AudioNodes {
  ctx: AudioContext;
  master: GainNode;
  gains: Record<ChannelId, GainNode>;
  sources: AudioNode[];
}

function createNoiseBuffer(ctx: AudioContext, type: 'white' | 'pink' | 'brown'): AudioBuffer {
  const bufferSize = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  if (type === 'white') {
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
  } else if (type === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 2.8;
    }
  } else {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }
  }
  return buffer;
}

export function AmbientSoundMixer() {
  const [volumes, setVolumes] = useState<Record<ChannelId, number>>({
    rain: 0,
    brown: 0,
    fireplace: 0,
    hum: 0,
  });
  const [muted, setMuted] = useState(false);
  const audioRef = useRef<AudioNodes | null>(null);
  const [localTrackName, setLocalTrackName] = useState('');
  const [localPlaying, setLocalPlaying] = useState(false);
  const localAudioEl = useRef<HTMLAudioElement | null>(null);

  const ensureAudio = (): AudioNodes | null => {
    if (audioRef.current) return audioRef.current;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.7;
      master.connect(ctx.destination);

      const gains = {} as Record<ChannelId, GainNode>;
      const sources: AudioNode[] = [];

      // Rain: filtered pink noise
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = createNoiseBuffer(ctx, 'pink');
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1100;
      rainFilter.Q.value = 0.6;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(rainFilter).connect(rainGain).connect(master);
      rainSrc.start();
      gains.rain = rainGain;
      sources.push(rainSrc);

      // Brown noise: deep soothing rumble
      const brownSrc = ctx.createBufferSource();
      brownSrc.buffer = createNoiseBuffer(ctx, 'brown');
      brownSrc.loop = true;
      const brownFilter = ctx.createBiquadFilter();
      brownFilter.type = 'lowpass';
      brownFilter.frequency.value = 380;
      const brownGain = ctx.createGain();
      brownGain.gain.value = 0;
      brownSrc.connect(brownFilter).connect(brownGain).connect(master);
      brownSrc.start();
      gains.brown = brownGain;
      sources.push(brownSrc);

      // Fireplace: warm low-mid noise
      const fireSrc = ctx.createBufferSource();
      fireSrc.buffer = createNoiseBuffer(ctx, 'white');
      fireSrc.loop = true;
      const fireFilter = ctx.createBiquadFilter();
      fireFilter.type = 'lowpass';
      fireFilter.frequency.value = 520;
      const fireGain = ctx.createGain();
      fireGain.gain.value = 0;
      fireSrc.connect(fireFilter).connect(fireGain).connect(master);
      fireSrc.start();
      gains.fireplace = fireGain;
      sources.push(fireSrc);

      // Soft Hum: gentle warm drone
      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.value = 136.1;
      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.value = 204.15;
      const humGain = ctx.createGain();
      humGain.gain.value = 0;
      osc1.connect(humGain);
      osc2.connect(humGain);
      humGain.connect(master);
      osc1.start();
      osc2.start();
      gains.hum = humGain;
      sources.push(osc1, osc2);

      const nodes: AudioNodes = { ctx, master, gains, sources };
      audioRef.current = nodes;
      return nodes;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    const nodes = audioRef.current;
    if (!nodes) return;
    nodes.master.gain.setTargetAtTime(muted ? 0 : 0.7, nodes.ctx.currentTime, 0.08);
  }, [muted]);

  useEffect(() => {
    return () => {
      const nodes = audioRef.current;
      if (nodes) {
        try {
          void nodes.ctx.close();
        } catch {
          /* ignore */
        }
        audioRef.current = null;
      }
    };
  }, []);

  const setChannel = (id: ChannelId, val: number) => {
    setVolumes((prev) => ({ ...prev, [id]: val }));
    const nodes = val > 0 ? ensureAudio() : audioRef.current;
    if (!nodes) return;
    if (nodes.ctx.state === 'suspended') {
      void nodes.ctx.resume();
    }
    const scaled = id === 'hum' ? (val / 100) * 0.08 : id === 'fireplace' ? (val / 100) * 0.16 : (val / 100) * 0.32;
    nodes.gains[id].gain.setTargetAtTime(scaled, nodes.ctx.currentTime, 0.08);
  };

  const activeCount = Object.values(volumes).filter((v) => v > 0).length;

  return (
    <div className="clay-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Headphones size={16} className="text-[#6B52D6] shrink-0" />
          <h3 className="text-[14px] font-extrabold text-ink truncate">Ambient Sounds</h3>
          {activeCount > 0 && (
            <StatusPill color="lavender" className="text-[10.5px] px-2">
              {muted ? 'Muted' : `${activeCount} on`}
            </StatusPill>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {activeCount > 0 && (
            <button
              type="button"
              onClick={() => {
                CHANNELS.forEach((c) => setChannel(c.id, 0));
              }}
              className="text-[11px] font-bold text-ink-muted hover:text-[#A32D27] px-2 py-1"
            >
              Stop
            </button>
          )}
          <button
            type="button"
            onClick={() => setMuted((v) => !v)}
            aria-label={muted ? 'Unmute ambient sounds' : 'Mute ambient sounds'}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
              muted ? 'bg-peach-tint text-peach-dark' : 'bg-canvas-alt text-ink-secondary hover:bg-lavender-tint'
            }`}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {CHANNELS.map((ch) => {
          const Icon = ch.icon;
          const val = volumes[ch.id];
          return (
            <div key={ch.id} className="p-2.5 rounded-[12px] bg-canvas-alt/60 space-y-1.5">
              <div className="flex items-center justify-between text-[12px] font-bold">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <Icon size={13} style={{ color: ch.color }} />
                  {ch.label}
                </span>
                <span className="text-[11px] tabular-nums text-ink-muted">{val}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={val}
                onChange={(e) => setChannel(ch.id, Number(e.target.value))}
                className="clay-slider w-full"
                style={
                  {
                    '--slider-color': ch.color,
                    '--slider-pct': `${val}%`,
                  } as React.CSSProperties
                }
                aria-label={`${ch.label} volume`}
              />
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-ink-muted">Generated locally offline — zero streaming or downloads.</p>

      {/* Local Offline Music Player */}
      <div className="pt-2.5 border-t border-[rgba(60,48,92,0.08)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Music size={14} className="text-[#6B52D6] shrink-0" />
          <span className="text-[12px] font-bold text-ink truncate">
            {localTrackName || 'Play local audio (.mp3 / .flac / .wav)'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <label className="clay-btn-secondary px-3 py-1 text-[11px] font-bold cursor-pointer">
            Pick File
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const url = URL.createObjectURL(file);
                if (!localAudioEl.current) {
                  localAudioEl.current = new Audio();
                  localAudioEl.current.loop = true;
                }
                localAudioEl.current.src = url;
                setLocalTrackName(file.name);
                void localAudioEl.current.play().then(() => setLocalPlaying(true)).catch(() => {});
              }}
            />
          </label>
          {localTrackName && (
            <button
              type="button"
              onClick={() => {
                const el = localAudioEl.current;
                if (!el) return;
                if (el.paused) {
                  void el.play().then(() => setLocalPlaying(true));
                } else {
                  el.pause();
                  setLocalPlaying(false);
                }
              }}
              className="clay-btn-primary w-7 h-7 flex items-center justify-center"
              aria-label={localPlaying ? 'Pause local audio' : 'Play local audio'}
            >
              {localPlaying ? <Pause size={12} /> : <Play size={12} />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
