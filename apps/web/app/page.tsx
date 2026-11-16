const features = [
  [
    "01",
    "Discover",
    "Follow your curiosity.",
    "A quieter way to explore scientific literature. Search across PubMed, OpenAlex, and Crossref, with original sources always close at hand.",
  ],
  [
    "02",
    "Read",
    "Make room for deep reading.",
    "Move from an abstract to an available open-access or publisher route. Bring authorized PDFs into a focused integrated reader.",
  ],
  [
    "03",
    "Connect",
    "Your institution. Your identity.",
    "Keep a permanent personal account as your research takes you somewhere new. Approved library routes will stay separate from your identity.",
  ],
  [
    "04",
    "Organize",
    "Build a library that thinks with you.",
    "Save references, collect ideas, and take your citations with you. Zotero connectivity uses your own authorized library key.",
  ],
  [
    "05",
    "Share",
    "Good research starts conversations.",
    "Private connections and thoughtful exchanges. No public popularity scores. No race for attention.",
  ],
];
export default function Home() {
  const flight = process.env.NEXT_PUBLIC_APP_URL;
  return (
    <>
      <header className="masthead">
        <a className="wordmark" href="/">
          r<span>Researcher</span>
        </a>
        <nav aria-label="Main navigation">
          <a href="#discover">The experience</a>
          <a href="#privacy">Our principles</a>
          <a className="nav-cta" href={flight || "#download"}>
            Open Researcher ↗
          </a>
        </nav>
      </header>
      <main id="main">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">
              <span className="dot" /> A HOME FOR THE CURIOUS
            </p>
            <h1>
              Your world
              <br />
              of research.
              <br />
              <em>In one place.</em>
            </h1>
            <p className="intro">
              Discover the latest scientific publications, read research,
              organize your library, and share knowledge with the people who
              matter.
            </p>
            <div className="hero-actions">
              <a className="button" href={flight || "#download"}>
                {flight ? "Open Researcher" : "Web application in development"}{" "}
                <span>↗</span>
              </a>
              <a className="text-link" href="#discover">
                Explore features <span>↓</span>
              </a>
            </div>
            <p className="small">Discovery belongs to everyone.</p>
          </div>
          <div className="hero-art">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="orbit orbit-three" />
            <span className="art-caption">
              A LITTLE CURIOSITY.
              <br />
              AN ENTIRE WORLD.
            </span>
            <div
              className="phone"
              aria-label="Illustrative app preview, demonstration content"
            >
              <div className="phone-top">
                <span>9:41</span>
                <span>▰ ▰</span>
              </div>
              <div className="phone-island" />
              <div className="phone-content">
                <p className="preview-overline">YOUR DAILY PERSPECTIVE</p>
                <h2>
                  Discover<span>✳</span>
                </h2>
                <p className="phone-date">A new chapter in your research.</p>
                <div className="phone-tabs">
                  <b>For you</b>
                  <span>Latest</span>
                  <span>Journals</span>
                </div>
                <div className="specimen">
                  <div className="cell c1" />
                  <div className="cell c2" />
                  <div className="cell c3" />
                  <span>FOLLOW YOUR CURIOSITY</span>
                </div>
                <p className="paper-source">GENOMICS · EXAMPLE TOPIC</p>
                <h3>A closer look at the living world.</h3>
                <p className="paper-preview">
                  Explore new questions, follow the evidence, and keep the ideas
                  that move your work forward.
                </p>
                <div className="preview-bottom">
                  <span>Demonstration content</span>
                  <span>♧</span>
                </div>
                <div className="mini-paper">
                  <span>YOUR LIBRARY</span>
                  <h4>Space for your next discovery.</h4>
                </div>
              </div>
              <div className="phone-nav">
                <span>
                  ⌂<small>Discover</small>
                </span>
                <span>
                  ⌕<small>Search</small>
                </span>
                <span>
                  ▤<small>Library</small>
                </span>
                <span>
                  ♧<small>Connections</small>
                </span>
                <span>
                  ○<small>Profile</small>
                </span>
              </div>
            </div>
            <p className="preview-label">
              DESIGN PREVIEW · NOT LIVE RESEARCH RESULTS
            </p>
          </div>
        </section>
        <section className="manifesto">
          <p className="eyebrow">LESS FRICTION. MORE DISCOVERY.</p>
          <p>
            Research is a journey.
            <br />
            Give it <em>a place to belong.</em>
          </p>
          <div className="journey">
            <span>Discover</span>
            <i>→</i>
            <span>Read</span>
            <i>→</i>
            <span>Understand</span>
            <i>→</i>
            <span>Organize</span>
            <i>→</i>
            <span>Share</span>
          </div>
        </section>
        <section className="features" id="discover">
          <div className="section-heading">
            <p className="eyebrow">DESIGNED AROUND YOUR WORK</p>
            <h2>
              From the first question
              <br />
              to the next idea.
            </h2>
          </div>
          {features.map(([n, label, title, body]) => (
            <article className="feature" key={n}>
              <span className="feature-no">
                {n} / {label}
              </span>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </section>
        <section className="privacy" id="privacy">
          <div>
            <p className="eyebrow">YOUR RESEARCH IS YOURS</p>
            <h2>
              A private space.
              <br />
              <em>An open mind.</em>
            </h2>
          </div>
          <div>
            <p>
              What you read is personal. Researcher is being built around
              private libraries, transparent recommendations, and control over
              your data.
            </p>
            <ul>
              <li>No advertising-based profiling</li>
              <li>Behavioral personalization only with consent</li>
              <li>Export your data. Delete your account.</li>
              <li>Original sources and clear access boundaries</li>
            </ul>
            <a className="text-link" href="/privacy">
              Read our privacy approach ↗
            </a>
          </div>
        </section>
        <section className="download" id="download">
          <p className="eyebrow">DISCOVERY BELONGS TO EVERYONE.</p>
          <h2>
            Your next discovery
            <br />
            is waiting.
          </h2>
          <p>
            Researcher starts on the web. iOS and Android clients will follow.
          </p>
          {flight ? (
            <a className="button" href={flight}>
              Open Researcher ↗
            </a>
          ) : (
            <span className="coming">Web application in development</span>
          )}
          <p className="small">
            No public release date yet. Features shown describe the product in
            development.
          </p>
        </section>
      </main>
      <footer>
        <a className="wordmark" href="/">
          r<span>Researcher</span>
        </a>
        <div>
          <a href="/about">About</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/contact">Contact</a>
          <a href="/accessibility">Accessibility</a>
          <a href="/account">Manage account</a>
        </div>
        <p>
          © {new Date().getFullYear()} Researcher. No affiliation with or
          endorsement by publishers.
        </p>
      </footer>
    </>
  );
}
