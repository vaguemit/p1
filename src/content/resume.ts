/** Single source for every word on the site. Facts come from the two resumes; nothing here is invented. */
export type Project = {
  href: string;
  name: string;
  role: string;
  dates: string;
  line: string;
  points: string[];
  tech: string;
};

export const person = {
  name: "Mit Parikh",
  title: "AI engineer and competitive programmer",
  place: "Ahmedabad, India",
  summary:
    "I build machine learning systems end to end, from graph neural networks that forecast cyber attacks to offline computer vision that runs on a laptop.",
  seeking: "Looking for an AI/ML internship in applied machine learning, computer vision or security.",
  /** Optional. Set NEXT_PUBLIC_CONTACT_EMAIL to show an email button; without it the page links to LinkedIn. */
  email: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "",
  links: [
    { label: "LinkedIn", href: "https://linkedin.com/in/mit-parikh/" },
    { label: "GitHub", href: "https://github.com/vaguemit" },
    { label: "Codeforces", href: "https://codeforces.com/profile/darcasterr" },
  ],
};

export const education = {
  degree: "B.Tech in Computer Science Engineering (Artificial Intelligence)",
  school: "Unitedworld Institute of Technology, Karnavati University",
  dates: "Aug 2023 to present",
};

export const codeforces = {
  title: "Codeforces Candidate Master",
  rating: 1898,
  peak: 2029,
  note: "Top 3% globally",
  solved: "1000+ problems solved across Codeforces, LeetCode, CSES, USACO, CodeChef and more",
};

export const projects: Record<"aegis" | "ghost" | "sentinel" | "atlas" | "blackhole", Project> = {
  aegis: {
    href: "https://github.com/vaguemit/Aegis",
    name: "AegisPath",
    role: "Solo and lead developer",
    dates: "June 2026 to present",
    line: "Forecasts how an attacker will move through a company network, and explains why.",
    points: [
      "4-head relational graph attention network across 16 Active Directory edge types, tested against 6 baselines on 1,033 graphs.",
      "Link prediction cut from 1,500 ms to under 1.5 ms per graph.",
      "Each predicted hop is mapped to MITRE ATT&CK, with a simulator for what a patch would change.",
    ],
    tech: "Python, PyTorch Geometric, FastAPI, React, Docker",
  },
  ghost: {
    href: "https://ghost-desk.app",
    name: "GhostDesk",
    role: "Founder and solo developer",
    dates: "Feb 2026 to present",
    line: "A live AI overlay for meetings, built for Windows and macOS.",
    points: [
      "Real-time transcription at about 300 ms, with a filter that cut transcription errors by about 90%.",
      "Serverless backend with 11 endpoints, 4 pricing tiers and no manual activations.",
      "Native C++ and Objective-C++ add-ons with AES-256-GCM encrypted storage.",
    ],
    tech: "Electron, TypeScript, C++, Deepgram, Redis, Vercel",
  },
  sentinel: {
    href: "https://github.com/vaguemit/Sentinel",
    name: "Sentinel",
    role: "Solo and lead developer",
    dates: "Mar to May 2026",
    line: "A surveillance system that sees, remembers and answers questions, with no cloud at all.",
    points: [
      "YOLOv8 detection with persistent tracking, face recognition and pose-based action classification at live frame rates.",
      "A local language model summarises each scene into searchable memory you can chat with.",
      "Restricted zones, density heatmaps and automatic capture when something is wrong.",
    ],
    tech: "Python, YOLOv8, MediaPipe, OpenCV, ChromaDB, Ollama",
  },
  atlas: {
    href: "https://github.com/vaguemit/AlgoAtlas",
    name: "AlgoAtlas",
    role: "Solo and lead developer",
    dates: "Jan to Apr 2025",
    line: "A competitive programming platform that grew to 400+ active users.",
    points: [
      "Online compiler for C++, Python and Java with average responses under 2 seconds.",
      "A virtual gym that builds problem sets across 10+ difficulty tiers from your own results.",
      "AI hints and code review that cut resolution time by about 30%.",
    ],
    tech: "Node.js, PostgreSQL, React, Docker, Redis",
  },
  blackhole: {
    name: "BlackHole",
    href: "https://github.com/vaguemit/BlackHole",
    role: "Browser simulation",
    dates: "",
    line: "Trace light around a spinning black hole and follow it across the event horizon.",
    points: ["The simulation runs in real time in the browser and responds to a tap or click."],
    tech: "WebGL 2, GLSL, TypeScript",
  },
};

export const experience = [
  {
    role: "AI Engineer Intern",
    org: "Kamnath Pvt. Ltd.",
    dates: "May to July 2026",
    text: "Supported the evaluation and integration of AI tools into internal workflows, and helped document automations for non-technical teams.",
  },
  {
    role: "Technical Lead",
    org: "GeeksforGeeks Campus Body, Karnavati University",
    dates: "Aug 2025 to Jan 2026",
    text: "Led technical events and workshops for 100+ students and mentored them in algorithms.",
  },
  {
    role: "DSA and CP Lead",
    org: "Developer Club, UIT Karnavati University",
    dates: "Dec 2024 to Jan 2026",
    text: "Taught data structures and competitive programming to 30+ students, and built the club's website.",
  },
];

export const skills = [
  { group: "AI and vision", items: "PyTorch, YOLOv8, OpenCV, MediaPipe, ONNX, Ollama, ChromaDB, RAG pipelines" },
  { group: "Languages", items: "C++, Python, TypeScript, JavaScript, Rust, C, Objective-C++" },
  { group: "Web and desktop", items: "React, Next.js, Node.js, Electron, Tailwind CSS" },
  { group: "Data and tools", items: "PostgreSQL, Supabase, Redis, SQLite, Docker, Linux, GitHub Actions" },
];
