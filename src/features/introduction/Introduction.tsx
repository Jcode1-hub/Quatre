"use client";

import { useState } from "react";
import Image from "next/image";
import { ArrowRight, ArrowUpRight, ChevronLeft, X } from "lucide-react";

type Scene = "welcome" | "juan" | "john" | "reveal";
const scenes: Scene[] = ["welcome", "juan", "john", "reveal"];

export function Introduction({ onComplete }: { onComplete: () => void }) {
  const [index, setIndex] = useState(0);
  const scene = scenes[index];
  const next = () => index === scenes.length - 1 ? onComplete() : setIndex((value) => Math.min(value + 1, scenes.length - 1));
  const previous = () => setIndex((value) => Math.max(value - 1, 0));

  return <section className={`intro-overlay intro-scene-${scene}`} role="dialog" aria-modal="true" aria-label="Welcome to Quatre">
    <div className="intro-ambient intro-ambient-one"/><div className="intro-ambient intro-ambient-two"/>
    <header className="intro-header"><a className="intro-brand" href="#workspace" aria-label="Quatre"><Image src="/icon.svg" alt="" width={30} height={30} priority/><span>quatre</span></a><button onClick={onComplete} aria-label="Skip introduction">Skip <X size={14}/></button></header>
    <div className="intro-stage" key={scene} aria-live="polite">
      {scene === "welcome" && <div className="intro-welcome">
        <div className="intro-logo-orbit"><span className="intro-logo-glow"/><Image className="intro-logo" src="/icon.svg" alt="Quatre mark" width={112} height={112} priority/><i/><i/><i/><i/></div>
        <p className="intro-kicker">A BETTER WAY TO KEEP THE THREAD</p><h1 aria-label="Welcome to Quatre">Welcome to<br/><span>Quatre.</span></h1>
        <p className="intro-copy">Quatre means <em>four</em>: a place for different AI perspectives to work around the context that matters to you.</p>
      </div>}
      {scene === "juan" && <div className="intro-story">
        <div className="story-copy"><p className="intro-kicker">A FAMILIAR RESET</p><h2>MRS. JUAN</h2><p>PhD student. Mum. Caterer. One person, three AI models, a full life to explain.</p><div className="story-tags"><span>Research</span><span>Family</span><span>Catering</span></div></div>
        <div className="story-visual juan-visual" aria-label="Mrs. Juan moves between AI models and has to repeat her background">
          <div className="story-model-row"><span>ChatGPT</span><span>Gemini</span><span>Claude</span></div>
          <div className="context-card"><b>Her context</b><span>PhD research · two children · weekend catering</span></div>
          <svg className="story-flow" viewBox="0 0 500 110" aria-hidden="true"><path className="flow-track" d="M14 18 C160 18 135 92 248 55 S350 18 486 92"/><path className="flow-arrow" d="M465 80 L488 92 L475 106"/></svg>
          <div className="repeat-card"><span>New model</span><b>“Let me explain my work again…”</b><i/></div>
        </div>
      </div>}
      {scene === "john" && <div className="intro-story">
        <div className="story-copy"><p className="intro-kicker">THE ENGINEER’S LOOP</p><h2>JOHN</h2><p>A software engineer switching models to solve one project, one decision at a time.</p><div className="story-tags"><span>Project history</span><span>Tech choices</span><span>Edge cases</span></div></div>
        <div className="story-visual john-visual" aria-label="John repeats his project history when changing AI models">
          <div className="project-stack"><span>Project Atlas</span><b>TypeScript · Postgres</b><small>Queue stays in-process</small><small>Retry after 3 attempts</small></div>
          <svg className="story-flow story-flow-john" viewBox="0 0 500 110" aria-hidden="true"><path className="flow-track" d="M12 86 C145 86 120 18 248 55 S350 95 486 20"/><path className="flow-arrow" d="M465 8 L488 20 L475 34"/></svg>
          <div className="repeat-card repeat-card-john"><span>Switch model</span><b>“Here’s the project context…”</b><i/></div>
          <div className="model-pill">Another AI</div>
        </div>
      </div>}
      {scene === "reveal" && <div className="intro-reveal">
        <div className="reveal-network"><span className="reveal-node reveal-node-one">Context</span><span className="reveal-node reveal-node-two">Work</span><span className="reveal-node reveal-node-three">Decisions</span><svg viewBox="0 0 520 210" aria-hidden="true"><path d="M70 48 C195 45 180 160 260 105 S360 44 450 64"/><path d="M70 160 C180 168 198 55 260 105 S365 173 450 150"/><path d="M132 105 H442"/><path className="reveal-arrow" d="M425 89 L450 105 L425 121"/></svg><div className="reveal-center"><Image src="/icon.svg" alt="" width={54} height={54}/><b>quatre</b></div></div>
        <p className="intro-kicker">KEEP THE THREAD</p><h2 aria-label="Stop starting over with AI">Stop starting over<br/>with AI.</h2><p className="intro-copy">Your context. Across AI models.</p>
        <p className="intro-disclosure">Quatre uses AI models to respond. Your prompt is shared with the model you choose; conversation history is shared only when you turn on context sharing. AI can make mistakes.</p>
      </div>}
    </div>
    <footer className="intro-footer"><div className="intro-dots" aria-label={`Scene ${index + 1} of ${scenes.length}`}>{scenes.map((item, dot) => <button key={item} aria-label={`Go to scene ${dot + 1}`} aria-current={index === dot ? "step" : undefined} onClick={() => setIndex(dot)}/>)}</div><div className="intro-controls">{index > 0 && <button className="intro-back" onClick={previous}><ChevronLeft size={16}/> Back</button>}<button className="intro-next" onClick={next}>{index === scenes.length - 1 ? "Enter Quatre" : "Continue"}{index === scenes.length - 1 ? <ArrowUpRight size={16}/> : <ArrowRight size={16}/>}</button></div></footer>
  </section>;
}
