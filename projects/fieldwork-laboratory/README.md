# Fieldwork — Physics & Engineering Laboratory

A browser-based studio for exploring nine undergraduate physics models, with interactive 3D apparatus, adjustable parameters, live measurements, charts, and a local research notebook.

## Open the studio

Run `npm run dev` here and visit [localhost:5173](http://127.0.0.1:5173). The 3D scenes load Three.js from jsDelivr. Run `npm test` for the numerical tests and `npm run build` to create the static distribution.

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

## Model assumptions

The experiments use simplified models to isolate specific physical relationships.

- Ideal cylinder flow does not model viscosity, turbulence, wake formation or real drag.
- Beam bending assumes small strains and deflections, linear elasticity and a slender beam. Warnings flag some conditions outside that regime. Visual deflection may be amplified and labeled.
- The quantum model is a stationary scattering solution, not a moving wave-packet PDE solver. The phase animation is illustrative.
- Orbital units are dimensionless DU and TU with gravitational parameter μ=1, not Earth kilometers and seconds.
- Molecular and cyclotron motion is shown in slowed physical time. Wave phase is illustrative.
- Gas tracers visualize an ensemble; pressure follows the ideal-gas equation, not noisy collision-based pressure estimation.
- The quadrotor uses prescribed attitude and a point-mass translational model, with terrain contact. It does not model a complete six-degree-of-freedom flight controller, rotors, battery or sensor stack.
- MIT OpenCourseWare and other university/open-textbook references are provided for independent study. This project has no university affiliation.

## Files

- `src/physics.js`: deterministic models, metadata, units, controls and references.
- `src/scene.js`: Three.js scenes and camera/guide interactions.
- `src/artwork.js`: original Canvas illustrations for the collection.
- `src/main.js`, `src/style.css`: application interface and notebook.
- `src/physics.test.js`: numerical validation.
- `build.mjs`: static distribution packaging.
- `package-portable.mjs`: produces the single-file browser edition in the parent `outputs` directory.

Three.js is an external MIT-licensed dependency loaded from a version-pinned CDN. No paid services, secrets, or API keys are needed by the application.
