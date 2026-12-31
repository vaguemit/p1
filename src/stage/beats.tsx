import Link from "next/link";
import { codeforces, education, experience, person, projects, skills, type Project } from "@/content/resume";
import { chaseScroll, type ActId } from "./types";

export type Beat = {
  act: ActId;
  /** fade in over a..b, out over c..d, in act progress */
  t: [number, number, number, number];
  side: "left" | "right" | "center" | "low";
  body: React.ReactNode;
};

const ProjectPanel = ({ p }: { p: Project }) => (
  <article>
    <p className="when">{p.dates}</p>
    <h2><a href={p.href} target="_blank" rel="noreferrer">{p.name} ↗</a></h2>
    <p className="lead">{p.line}</p>

  </article>
);

export const Contact = () => (
  <p className="contact">
    {person.email && <a className="primary" href={`mailto:${person.email}`}>Email me</a>}
    {person.links.map((l, i) => (
      <a key={l.label} className={!person.email && i === 0 ? "primary" : ""} href={l.href} target="_blank" rel="noreferrer">
        {l.label}
      </a>
    ))}
    <Link href="/resume">Résumé</Link>
  </p>
);

/** Places on the chase's own clock. */
const chase = (...at: Beat["t"]) => at.map(chaseScroll) as Beat["t"];

export const BEATS: Beat[] = [
  {
    act: "home", t: [-1, -0.5, 0.084, 0.168], side: "center",
    body: (<><h1>{person.name}</h1><p className="lead">{person.title}</p></>),
  },
  {
    act: "earth", t: chase(0.262, 0.285, 0.345, 0.37), side: "left",
    body: (<><p className="lead">{person.summary}</p></>),
  },
  {
    act: "earth", t: chase(0.385, 0.41, 0.462, 0.486), side: "right",
    body: (
      <>
        <p className="when">{codeforces.title}</p>
        <h2 className="figure">{codeforces.rating}</h2>
        <p className="lead">Peak {codeforces.peak}. {codeforces.note}.</p>
        <p>{codeforces.solved}.</p>
      </>
    ),
  },
  {
    act: "home", t: [0.571, 0.605, 0.722, 0.764], side: "left",
    body: (<><p className="when">{education.dates}</p><p className="lead">{education.degree}</p><p>{education.school}. {person.place}.</p></>),
  },
  { act: "water", t: [0.13, 0.165, 0.265, 0.295], side: "left", body: <ProjectPanel p={projects.aegis} /> },
  { act: "water", t: [0.335, 0.37, 0.47, 0.5], side: "right", body: <ProjectPanel p={projects.sentinel} /> },
  { act: "water", t: [0.73, 0.765, 0.845, 0.87], side: "right", body: <ProjectPanel p={projects.atlas} /> },
  {
    act: "ice", t: [0.405, 0.46, 0.66, 0.74], side: "left",
    body: (
      <>
        <h2>Experience</h2>
        {experience.map((e) => (<article key={e.role} className="job"><h3>{e.role}</h3><p className="when">{e.org}, {e.dates}</p></article>))}
      </>
    ),
  },
  {
    act: "blackhole", t: [0.06, 0.14, 0.36, 0.44], side: "low",
    body: (<><h2>A black hole, computed live</h2><p className="lead">Light bends around a spinning mass, traced for every pixel, with the physics running in Rust. Keep scrolling, or press the dark centre, to fall in.</p></>),
  },
  {
    act: "tesseract", t: [0.06, 0.1, 0.19, 0.25], side: "center",
    body: <h2 className="whisper">Every moment, side by side.</h2>,
  },
  // The three points placed in the bedroom
  {
    act: "tesseract", t: [0.53, 0.565, 0.635, 0.665], side: "right",
    body: (
      <>
        <h2>About</h2>
        <p className="lead">AI-focused Computer Science undergrad building machine learning systems, offline computer vision, and interactive 3D web experiences.</p>
        <p>{education.degree}, {education.school}.</p>
        <p>{codeforces.title}, rating {codeforces.rating}, peak {codeforces.peak}. {codeforces.solved}.</p>
        <p className="contact">{person.links.map((l) => (<a key={l.label} href={l.href} target="_blank" rel="noreferrer">{l.label}</a>))}</p>
      </>
    ),
  },
  {
    act: "tesseract", t: [0.705, 0.74, 0.805, 0.835], side: "left",
    body: (
      <>
        <h2>Projects</h2>
        <article className="job"><h3><a href="https://github.com/vaguemit/AlgoAtlas" target="_blank" rel="noreferrer">AlgoAtlas</a></h3><p>Competitive programming platform with 400+ users, a multi-language compiler, an adaptive Virtual Gym, and a Llama-70B assistant.</p></article>
        <article className="job"><h3><a href="https://github.com/vaguemit/BlackHole" target="_blank" rel="noreferrer">Sentinel and BlackHole</a></h3><p>Offline YOLOv8 and ChromaDB surveillance pipeline, and the relativistic black hole you just fell through.</p></article>
      </>
    ),
  },
  {
    act: "tesseract", t: [0.885, 0.92, 2, 3], side: "right",
    body: (
      <>
        <h2>Skills and contact</h2>
        <dl>{skills.map((s) => (<div key={s.group}><dt>{s.group}</dt><dd>{s.items}</dd></div>))}</dl>
        <p>{person.seeking}</p>
        <Contact />
      </>
    ),
  },
];
