# Yubi Voice Agent Safety & Invariant Verification (Problem 4)

Full-stack streaming safety and invariant verification system for autonomous voice agents operating at **100,000+ daily calls**. Built with **Node.js (>=22.0.0)**, **Fastify** (REST + WebSocket), and a **React + Vite + Tailwind CSS v4** inspection console.

## Repository Structure

```text
.
├── README.md
├── SUBMISSION.md
├── Dockerfile
├── Makefile
├── package.json
├── package-lock.json
├── src/
│   ├── invariants.mjs
│   ├── verifier.mjs
│   ├── benchmark.mjs
│   ├── server.mjs
│   └── cli.mjs
├── frontend/
│   ├── package.json
│   ├── vite.config.js
│   ├── index.html
│   └── src/
│       ├── main.jsx
│       ├── index.css
│       └── App.jsx
└── tests/
    ├── invariants.test.mjs
    └── engine.test.mjs