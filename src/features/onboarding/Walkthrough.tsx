"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";

type TourStep = { target: string; title: string; body: string };
const baseSteps: TourStep[] = [
  { target: "new-conversation", title: "Start with a fresh thread", body: "Open a new conversation whenever you want to give a question its own space." },
  { target: "workspace", title: "Your personal workspace", body: "Your conversations live here. Guest history stays on this device; signed-in history is kept with your account." },
  { target: "conversation-history", title: "Pick up where you left off", body: "Recent conversations stay in the sidebar, ready to reopen, rename, or remove." },
  { target: "mode", title: "Choose how Quatre works", body: "Solo asks one model. Compare gathers independent answers. Panel adds peer replies. Auto chooses an approach for your prompt." },
  { target: "model-selection", title: "Choose a model", body: "Pick from models currently available to this workspace. Compare and Panel use the available models together." },
  { target: "context-sharing", title: "You control shared context", body: "Recent turns stay private by default. Turn this on when you want selected models to use the current conversation." },
  { target: "community", title: "Community", body: "Visit Community to discover members who chose to share their profile, connect, and exchange messages." },
];

export function Walkthrough({ open, hasModels, onClose }: { open: boolean; hasModels: boolean; onClose: () => void }) {
  const steps = hasModels ? baseSteps : baseSteps.filter((step) => step.target !== "model-selection");
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = steps[index];

  const measure = useCallback(() => {
    if (!open || !step) return;
    const target = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    if (!target) { setRect(null); return; }
    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
    setRect(target.getBoundingClientRect());
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(measure);
    const update = () => measure();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true); };
  }, [open, measure]);

  if (!open || !step) return null;
  const back = () => setIndex((value) => Math.max(0, value - 1));
  const next = () => index >= steps.length - 1 ? onClose() : setIndex((value) => Math.min(steps.length - 1, value + 1));

  return <div className="tour-layer">
    <div className="tour-scrim" aria-hidden="true"/>
    <div className="tour-click-shield" aria-hidden="true"/>
    {rect && <div className="tour-spotlight" aria-hidden="true" style={{ left: rect.left - 7, top: rect.top - 7, width: rect.width + 14, height: rect.height + 14 }}/>}
    <section className="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body">
      <div className="tour-card-top"><span>QUATRE WALKTHROUGH <i>{String(index + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}</i></span><button onClick={onClose} aria-label="Skip walkthrough"><X size={16}/></button></div>
      <h2 id="tour-title">{step.title}</h2><p id="tour-body">{step.body}</p>
      <div className="tour-card-footer"><button className="tour-skip" onClick={onClose}>Skip</button><div>{index > 0 && <button className="tour-back" onClick={back}><ArrowLeft size={15}/> Back</button>}<button className="tour-next" onClick={next}>{index === steps.length - 1 ? "Done" : "Next"}{index === steps.length - 1 ? <Check size={15}/> : <ArrowRight size={15}/>}</button></div></div>
    </section>
  </div>;
}
