import type { Metadata } from "next";
import Link from "next/link";
import { codeforces, education, experience, person, projects, skills } from "@/content/resume";

export const metadata: Metadata = { title: `${person.name}, résumé`, description: person.summary };

export default function Resume() {
  return (
    <main className="paper">
      <header>
        <Link href="/" className="back">Back to the journey</Link>
        <h1>{person.name}</h1>
        <p className="lead">{person.summary}</p>
        <p>{person.seeking}</p>
        <p className="contact">
          {person.email && <a href={`mailto:${person.email}`}>{person.email}</a>}
          {person.links.map((l) => (
            <a key={l.label} href={l.href} rel="noreferrer">{l.label}</a>
          ))}
          <span>{person.place}</span>
        </p>
      </header>
      <section>
        <h2>Projects</h2>
        {Object.values(projects).map((p) => (
          <article key={p.name}>
            <h3><a href={p.href} target="_blank" rel="noreferrer">{p.name}</a></h3>
            <p className="when">{[p.role,p.dates].filter(Boolean).join(", ")}</p>
            <p>{p.line}</p>
            <ul>{p.points.map((x) => <li key={x}>{x}</li>)}</ul>
            <p className="tech">{p.tech}</p>
          </article>
        ))}
      </section>
      <section>
        <h2>Experience</h2>
        {experience.map((e) => (
          <article key={e.role}>
            <h3>{e.role}, {e.org}</h3>
            <p className="when">{e.dates}</p>
            <p>{e.text}</p>
          </article>
        ))}
      </section>
      <section>
        <h2>Skills</h2>
        <dl>{skills.map((s) => (<div key={s.group}><dt>{s.group}</dt><dd>{s.items}</dd></div>))}</dl>
      </section>
      <section>
        <h2>Education and achievements</h2>
        <article>
          <h3>{education.degree}</h3>
          <p className="when">{education.school}, {education.dates}</p>
        </article>
        <article>
          <h3>{codeforces.title}</h3>
          <p>Rating {codeforces.rating}, peak {codeforces.peak}. {codeforces.note}. {codeforces.solved}.</p>
        </article>
      </section>
    </main>
  );
}
