# Fieldwork — Physics & Engineering Laboratory

A browser-based studio for exploring nine undergraduate physics models, with interactive 3D apparatus, adjustable parameters, live measurements, charts, and a local research notebook. Drone flight is one of nine experiments, not a centerpiece.

## Open the studio

Open `Fieldwork_Laboratory.html` from the top level of the downloadable package in a current Chrome, Edge, Firefox, or Safari browser. No local server or package installation is required for this portable edition. An internet connection is required to load pinned Three.js 0.180.0 from jsDelivr; Google Fonts are optional. If the graphics module cannot load, the model controls and measurements continue to work with a visible notice.

The source edition is in `source/`. From that directory, `npm run build` produces `dist/`. This command uses Node built-ins, with no install step. Serve `dist/` using any static host. `npm run dev` uses Python's HTTP server on 127.0.0.1:5173.

## Experiments

| Experiment | Model | Main controls |
| --- | --- | --- |
| The edge of chaos | Nonlinear double pendulum, fourth-order Runge–Kutta | Lengths, masses, initial angles, joint damping |
| Celestial mechanics | Restricted two-body dynamics, velocity Verlet | Radius, circular-speed ratio, inclination |
| Invisible currents | Analytic potential flow around a cylinder | Freestream speed, cylinder radius, density |
| Structures under stress | Static Euler–Bernoulli cantilever | Tip load, Young's modulus, beam dimensions |
| Interference patterns | Fraunhofer double-slit diffraction | Wavelength, separation, slit width, screen distance |
| Through the barrier | Exact stationary rectangular-barrier electron scattering | Electron energy, barrier height and width |
| Order from motion | Ideal monatomic argon gas with deterministic tracers | Temperature, volume, amount of gas |
| Flight through terrain | Reduced translational quadrotor dynamics | Mass, collective thrust, tilt, wind, drag |
| Fields in motion | Nonrelativistic proton in uniform E and B, Boris pusher | Field strength, initial speed, electric field |

Titles in the interface are authoritative if updated. The model description, equations, source and assumptions are included inside every experiment.

## Use it as a lab

1. Choose a discipline or search the experiment collection.
2. Open an experiment. Drag to orbit and scroll to zoom the apparatus.
3. Write a hypothesis in Investigation, adjust one parameter, and compare the measurements. Changing parameters starts a fresh run.
4. Use pause, restart, time scale, camera presets and Guides. Space toggles pause when not editing a control.
5. Live data plots a selected metric against model time. CSV export contains up to 1,800 recent samples. Static and stationary models correctly give flat traces.
6. Save a run to My notebook. It retains conditions, final measurements, observations and the latest 300 samples. Rerun restores the saved conditions for a new experiment, rather than resuming the final state.
7. Export the notebook JSON for backup. Notebook data is browser-local, not an account-synced backend. Up to 40 recent runs are retained.

## Scientific scope

These are bounded educational models, not certified design tools or a full multiphysics engine. Read the limitations in each experiment before interpreting the output. In particular:

- Ideal cylinder flow does not model viscosity, turbulence, wake formation or real drag.
- Beam bending assumes small strains and deflections, linear elasticity and a slender beam. Warnings flag some conditions outside that regime. Visual deflection may be amplified and labeled.
- The quantum model is a stationary scattering solution, not a moving wave-packet PDE solver. The phase animation is illustrative.
- Orbital units are dimensionless DU and TU with gravitational parameter μ=1, not Earth kilometers and seconds.
- Molecular and cyclotron motion is shown in slowed physical time. Wave phase is illustrative.
- Gas tracers visualize an ensemble; pressure follows the ideal-gas equation, not noisy collision-based pressure estimation.
- The quadrotor uses prescribed attitude and a point-mass translational model, with terrain contact. It does not model a complete six-degree-of-freedom flight controller, rotors, battery or sensor stack.
- MIT OpenCourseWare and other university/open-textbook references are provided for independent study. This project has no university affiliation.

## Verification and delivery status

`npm test` runs numerical validation with the Node test runner. At delivery, 25 tests pass, including conservation, analytic scaling, flux normalization, terrain contact, reproducibility, and all controls at their endpoints and combined extremes.

Source syntax and the static/portable packaging were checked. Browser rendering and end-to-end UI behavior could not be verified in the creation environment: local server binding was denied, and the preview browser disallowed local-file URLs. Network DNS restrictions prevented source publication to the registered private Site. The existing Site ID is retained in `.openai/hosting.json`; it should be reused when publication is retried, not replaced with another Site.

A physics review request was submitted in Claude through the school Chrome profile. Its saved conversation page became blank, so no Claude response was incorporated or claimed as reviewed. Numerical implementation and an independent code review were completed separately.

## Files

- `src/physics.js`: deterministic models, metadata, units, controls and references.
- `src/scene.js`: Three.js scenes and camera/guide interactions.
- `src/artwork.js`: original Canvas illustrations for the collection.
- `src/main.js`, `src/style.css`: application interface and notebook.
- `src/physics.test.js`: numerical validation.
- `STATE.md`: model-to-renderer interface.
- `build.mjs`: static distribution packaging.
- `package-portable.mjs`: produces the single-file browser edition in the parent `outputs` directory.

Three.js is an external MIT-licensed dependency loaded from a version-pinned CDN. No paid services, secrets, or API keys are needed by the application.
