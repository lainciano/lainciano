"use client";

import { useRef, useState, type PointerEvent } from "react";
import { STRINGS } from "./strings";

/**
 * A linha do livro de hóspedes (spec do Episódio 1 §8, D9), dentro do leitor: escrever o nome (teclado; o adaptador do
 * jogo ignora as teclas num campo de texto) e, ao lado, o quadrado "retrato", onde se pode desenhar com o ponteiro ou o
 * dedo. Ninguém avisa que dá para desenhar. "assinar" entrega o nome e o desenho (PNG pequeno, ou nulo se não desenhou)
 * à camada; nada sai do navegador.
 */

const FACE_W = 96;
const FACE_H = 120;

export default function GuestbookForm({ name, sign }: { name: string | null; sign(name: string, face: string | null): void }) {
  const [value, setValue] = useState(name ?? "");
  const [signed, setSigned] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const drew = useRef(false);

  const at = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * FACE_W, y: ((e.clientY - r.top) / r.height) * FACE_H };
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const g = canvas.current?.getContext("2d");
    if (!g) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = at(e);
    g.strokeStyle = "#1d1a16";
    g.lineWidth = 1.6;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(p.x, p.y);
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const g = canvas.current?.getContext("2d");
    if (!g) return;
    const p = at(e);
    g.lineTo(p.x, p.y);
    g.stroke();
    drew.current = true;
  };
  const up = () => {
    drawing.current = false;
  };

  return (
    <form
      data-guestbook
      onSubmit={(e) => {
        e.preventDefault();
        const n = value.trim();
        if (!n) return;
        sign(n, drew.current ? (canvas.current?.toDataURL("image/png") ?? null) : null);
        setSigned(true);
      }}
    >
      <label>
        <span>{STRINGS.guestName}</span>
        <input className="focus-ring" value={value} maxLength={40} autoComplete="off" spellCheck={false} onChange={(e) => setValue(e.target.value)} data-guestbook-name />
      </label>
      <canvas ref={canvas} width={FACE_W} height={FACE_H} data-guestbook-face aria-label={STRINGS.guestFace} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <button type="submit" className="focus-ring" data-guestbook-sign disabled={!value.trim()}>
        {signed ? STRINGS.guestSigned : STRINGS.guestSign}
      </button>
    </form>
  );
}
