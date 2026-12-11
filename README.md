# Mech3D V10 Studio

**Deterministic, Pure-Math Image-to-3D Mechanical & Architectural Reconstruction Engine**

![Version](https://img.shields.io/badge/version-10.0-blue.svg)
![Rendering](https://img.shields.io/badge/WebGL2-Three.js-black.svg)
![Pipeline](https://img.shields.io/badge/Pipeline-Pure%20Math-emerald.svg)
![License](https://img.shields.io/badge/license-MIT-lightgrey.svg)

**Mech3D V10 Studio** generates crisp, solid 3D models directly from 2D images using deterministic mathematical pipelines rather than black-box generative hallucination or destructive blind mesh smoothing. Engineered for mechanical parts, hard-surface geometry, and architectural structures, V10 preserves sharp creases, planar surfaces, and deep ambient shadows in real time.

---

## Key Innovations in V10

* **Guided Bilateral Face-Normal Filtering:** Replaces blind Laplacian/Taubin mesh smoothing. Denoises surface micro-jitter while strictly preserving sharp mechanical bevels, dihedral angles, and hard architectural edges.
* **Sun-Zheng Vertex Reconstruction:** Recomputes vertex positions directly from the filtered face normals, locking flat faces into crisp, solid geometry without volume shrinkage.
* **L0 Gradient Minimization:** Suppresses low-amplitude texture noise in depth and height fields while keeping high-contrast structural edges razor-sharp.
* **12-Direction Horizon Ray-Marched Ambient Occlusion (HBAO):** Computes physically grounded multi-directional horizon occlusion across 12 azimuth angles for realistic, deep shadows inside alcoves, recesses, and balconies.
* **Architectural Snapping:** Aligns near-orthogonal planes and structural edges to clean geometric axes, eliminating organic "melting" artifacts common in image-to-3D pipelines.
* **Hardened WebGL2 & Worker Runtime:** Resolves prior WebGL context/operational errors and worker connection bottlenecks for stable, high-throughput client-side reconstruction.

---

## Reconstruction Pipeline

1. **Input Ingestion & Normalization:** Extracts luminance, edge structure, and depth cues from the source image.
2. **L0 Gradient Minimization:** Flattens surface noise while isolating primary structural boundaries.
3. **Architectural Snapping:** Regularizes dominant planes and hard-surface alignments.
4. **Guided Bilateral Face-Normal Filtering:** Smooths face normals across continuous surfaces while halting across sharp creases.
5. **Sun-Zheng Vertex Reconstruction:** Iteratively updates mesh vertices to conform to the denoised normal field.
6. **12-Direction Horizon Ray-Marched AO:** Bakes/renders multi-angle horizon occlusion for depth realism.
7. **Interactive WebGL2 Viewport & Export:** Inspect, orbit, and export the final solid mesh.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Core Math & Geometry** | Pure TypeScript / Web Workers (Deterministic DSP & Mesh Processing) |
| **3D Rendering** | WebGL2, Three.js / Custom GLSL Shaders |
| **Frontend** | Next.js (App Router), React, TypeScript |
| **Shading & Occlusion** | 12-Direction Horizon Ray-Marched AO |

---
