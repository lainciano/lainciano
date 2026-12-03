"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { whiteNoise } from "@/interaction/sound/buffers";
import { soundEngine } from "@/interaction/sound/engine";
import { createGameAudio } from "../audio/game-audio";
import { createStepSampleBank, type StepSampleBank } from "../audio/samples";
import type { GameAudio } from "../audio/types";
import { playSound, SOUND_CATALOG, SOUND_KEYS, soundGain, toDb } from "./sounds";

/**
 * Mesa de sons do laboratório (V0.1.4; `?debug=1&lab=1&som=1`). Toca cada chave pelo MESMO caminho do jogo
 * (`createGameAudio` sobre o barramento de ambiência do site) e mede o pico num analisador em série. Só sai som com o
 * som do site ligado e depois de um gesto; com ele desligado os botões ficam desabilitados e nenhum nó de áudio é
 * criado (o áudio e o analisador nascem no primeiro toque). Rótulos literais: ferramenta de desenvolvimento.
 * O pico é medido DEPOIS do barramento do site (0,35 × volume do site), então vale para comparar sons, não é o nível final.
 */

const WINDOW_MS = 1200;
const POLL_MS = 20;

export default function SoundPanel() {
  const enabled = useSyncExternalStore(soundEngine.subscribe, soundEngine.isEnabled, () => false);
  const [peaks, setPeaks] = useState<Record<string, number>>({});
  const [playing, setPlaying] = useState<string | null>(null);
  const [status, setStatus] = useState<"none" | "ready">("none");
  const audioRef = useRef<GameAudio | null>(null);
  const samplesRef = useRef<StepSampleBank | null>(null);
  const tapRef = useRef<{ ctx: AudioContext; analyser: AnalyserNode } | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(
    () => () => {
      clearInterval(timerRef.current);
      audioRef.current?.dispose();
      audioRef.current = null;
      samplesRef.current?.dispose();
      samplesRef.current = null;
      tapRef.current?.analyser.disconnect();
      tapRef.current = null;
    },
    [],
  );

  const ensureAudio = (): GameAudio => {
    if (audioRef.current) return audioRef.current;
    const samples = createStepSampleBank();
    samplesRef.current = samples;
    audioRef.current = createGameAudio(
      1,
      samples.overrides,
      {
        bus: () => {
          const real = soundEngine.ambienceBus();
          if (!real) return null;
          if (!tapRef.current || tapRef.current.ctx !== real.ctx) {
            tapRef.current?.analyser.disconnect();
            const analyser = real.ctx.createAnalyser();
            analyser.fftSize = 32768; // janela de ~0,7 s: um estalo de 20 ms não escapa se a thread principal travar entre duas leituras
            analyser.connect(real.destination);
            tapRef.current = { ctx: real.ctx, analyser };
          }
          return { ctx: real.ctx, destination: tapRef.current.analyser };
        },
        subscribe: (fn) => soundEngine.subscribe(fn),
        noise: whiteNoise,
        rand: Math.random,
      },
      samples.warm, // carrega as amostras no 1º barramento; o 1º toque logo depois ainda pode sair procedural
    );
    setStatus("ready");
    return audioRef.current;
  };

  const play = (key: string) => {
    if (!soundEngine.isEnabled()) return;
    const audio = ensureAudio();
    clearInterval(timerRef.current);
    setPlaying(key);
    setPeaks((p) => ({ ...p, [key]: -120 }));
    playSound(audio, key);
    const tap = tapRef.current;
    if (!tap) {
      setPlaying(null); // sem barramento (ainda sem gesto): nada tocou
      return;
    }
    const buf = new Float32Array(tap.analyser.fftSize);
    let max = 0;
    const t0 = performance.now();
    timerRef.current = setInterval(() => {
      tap.analyser.getFloatTimeDomainData(buf);
      for (let i = 0; i < buf.length; i++) max = Math.max(max, Math.abs(buf[i]));
      const done = performance.now() - t0 >= WINDOW_MS;
      setPeaks((p) => ({ ...p, [key]: toDb(max) }));
      if (done) {
        clearInterval(timerRef.current);
        setPlaying(null);
      }
    }, POLL_MS);
  };

  return (
    <section aria-label="mesa de sons" data-lab-sounds data-lab-sounds-audio={status} data-state={enabled ? "on" : "off"}>
      <h3>mesa de sons</h3>
      {!enabled && <p data-lab-sounds-off>som do site desligado: ligue o som para tocar</p>}
      <ul>
        {SOUND_KEYS.map((key) => {
          const entry = SOUND_CATALOG[key];
          const peak = peaks[key];
          return (
            <li key={key} data-lab-sound={key}>
              <span>
                <strong>{key}</strong>
                <span data-lab-sound-meta>
                  {entry.origin} · {entry.category} · ganho {soundGain(key).toFixed(2)} · pico{" "}
                  <span data-lab-sound-peak={key}>{peak === undefined ? "—" : `${peak.toFixed(1)} dBFS`}</span>
                </span>
              </span>
              <button type="button" className="focus-ring" data-lab-sound-play={key} disabled={!enabled} aria-label={`tocar ${key}`} aria-busy={playing === key} onClick={() => play(key)}>
                tocar
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
