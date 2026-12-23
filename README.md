# CALL CUTTER

A cutting-call simulator: play a motorcycle's throttle as an instrument.

CALL CUTTER simulates cutting calls (コール切り), the Japanese art of revving a motorcycle in rhythm. The engine and
its exhaust are computed, not recorded.

**Status: the kernel's package.** This repository holds the exhaust kernel, its engines and everything known about
them, cut loose from the game it was made for ([SUPER OUTRIDE](https://github.com/sayaborg/superoutride), main
`45f943c`, 2026-11-24). The game went on with a lighter kernel; this one was kept whole for this simulator, which is
still to be built. What plays today is a free-rev page: one engine, its throttle under a finger.

## Run

Node 24.

```
npm install
npm test        # the types, then the kernel against the game's saved values
npm run page    # builds page/index.html, one file, and plays it once in Node
npm run call    # builds page/call-index.html, one file: the call prototype
```

`page/call-index.html` is the first prototype of the simulator: eleven motorcycles and a car (the Civic Type R), three or four pipes each, played on two
bars, the throttle and the half clutch. Its engine (`src/call-engine.ts`) turns an inertia estimated from its parts,
made heavier by ear (`CALL_ENGINE.weight`), and stalls when the clutch drags it too slow. The ZX-25R and the
Civic have their rev limiters; the others are given none.

The call page's own engine since 2026-12-23 is one calculation of its gas (`src/gas-engine.ts`), from the carburettors'
mouths to the tail pipes. Nobody tells it a torque: the gas on its pistons turns it, so its idling, its overrun, its
misfires and its power come out of its dimensions (`engines/breathing.json`) and published laws: one law for every
throat (`src/gas-law.ts`, ISO 6358's), Burgers' equation in the pipes (`src/gas-line.ts`), Rhodes and Keck's flame speed
in Blizard and Keck's turbulent flame (`src/flame.ts`), Woschni's heat loss, Chen and Flynn's friction. Values that could
be measured and were not are in `TYPICAL`. The four-strokes give their published greatest power within 15 %; the
Civic gives about 0.7 of its own, and the two-strokes about half. With `train` on, the gas in the first tube keeps its
order (`src/gas-train.ts`), so a chamber pushes back the fresh gas it was given, and the chambers have their cones: their
greatest torque comes to 0.75 to 0.9 of the published, their greatest power still to 0.65 to 0.7. With `walls` on as
well, the tubes' walls count: the stream rubs on them, a wool-lined pipe is a core as wide as its pierced tube with the
wool a yielding layer round it (`src/wool-tube.ts`), and a sudden step has its added length. With `temperatures`
on top, each tube's gas is as hot as what comes into it and its own walls make it, and cycles differ as the eddies a
young flame meets do, in place of 3 % by ear. With `heats` as well, the
cylinders' gas takes more heat the hotter it is (`src/real-space.ts`), where one gamma of 1.3 gave a tenth too much work:
the four-stroke bikes' greatest torque comes to 0.9 to 1.12 of the published. This
last step also takes what `later` in `engines/breathing.json` holds: the Civic's one throttle, plenum and low cams, with
which it gives 0.8 of its greatest power. In it a two-stroke's
ports pass gas as sharp-edged holes were measured to (NACA TN 1947): chambers then give 0.6 to 0.7 of the published greatest power, stock pipes 0.4 to
0.5. Its friction is a four-stroke's, an estimate for its rollers and what the pulled clutch drags. The page has all five, and
a switch, on since K's word of 2026-12-24, for the valves' springs (`src/cam-valve.ts`): past the red line a valve leaves its cam and bounces on its seat,
which ends a four-stroke's revs at about 1.3 times it, where they ran to twice it. It revs up about twice as fast as the sound before it. `tools/idle.mjs` turns the idle screws and `tools/dyno.mjs`
prints the torque and power at full throttle beside the published peaks. The page
switches between them and the sound before, described next.

The call prototype's sound was reworked on 2026-12-23 (`src/cylinder-cycle.ts`), for what a call needs and the game's
kernel leaves out: a shut throttle's charge does not light and its cylinder draws the exhaust back in, a two-stroke
given little fires only now and then, the exhaust valve opens as early as published timings have it, the pipe's gas
warms and its waves quicken as more is burned, the cylinders draw unalike, streams are rough, the limiter's fuel burns in
the pipe, and the Civic changes its cam. The four-stroke bikes' vacuum carburettors lag behind the throttle
(`CALL_ENGINE.slideSeconds`). The values (`CYCLE`) are estimates. K preferred this sound
(2026-12-23), and it is the standard. Since then a two-stroke's exhaust opens as its piston uncovers the port, and the
triples' KING collectors have equal headers. The page switches between K's choice of that day and what came after, and
each part has its own switch; without the model the kernel is the game's, and still meets its saved values.

Open `page/index.html` in a browser: press the pad, move up and down. Space is full throttle; 1 to 9 are 10 to 90 %.

The saved values (`tests/exhaust-render.values.json`) are the game's own, and the kernel meets them within the game's
tolerance (1e-9 of a sound's peak) on Node 24. On Node 22 the last digits of some sounds differ (as far as 4e-7), and
the test fails: the kernel's arithmetic is the same, the engine's `Math` is not.

## The model, briefly

The exhaust is a net of **tubes** and of the **spaces** their ends open into.

- A tube carries two waves. A higher wave travels faster, so waves steepen into shocks as they go: the crack of an
  exhaust is made in the tube, not added.
- A space holds gas in a volume. A junction is a space with no volume; a cylinder is a space whose volume its piston
  moves, behind its valve; the outside is the one space that is heard.
- One law holds at every tube's end: a narrowing stream keeps its total pressure, a widening one keeps its momentum
  and loses the head of the difference.
- A silencer is a wide tube (a box), a turbine a short narrow one; wool lining a pipe takes loss alone.
- Two values were chosen by listening: how far one charge varies from the next (3 %), and how long an afterfire burns
  (1.5 ms). The rest are physical assumptions.

The kernel is one model at every rate: it runs at the output's rate over 1, 2, 4 or 8 and is brought back up by
doubling. The game played its own car at 24 kHz.

The full account is the game's: [origin/docs/audio.md](origin/docs/audio.md) (Engine synthesis, Derived values, Engine
chain, Engine loudness) and [origin/docs/calibration.md](origin/docs/calibration.md).

## What is here

| | |
| --- | --- |
| `src/` | The kernel, made to stand alone. `exhaust-waveguide.ts` and `exhaust-acoustics.ts` (the kernel and its gas, wall loss and wool), `engine-chain.ts` (compressor, gain, soft clip) and `vehicle-engine-sound.ts` are the game's files unchanged. `exhaust-rate.ts` keeps the renderer and its doubler and drops the game's other kernel and its quality settings; `engine-sound.ts` carries its own error class. |
| `engines/sounds/` | The 34 engine sounds, as the game had them: valve, primaries, pipes with their diameters, boxes and wool, and each one's authoring notes (`metadata`). |
| `engines/bikes/` | The bikes calls are played on, each with its engine, its pipes and what of it is published or estimated. Their pipes' sounds are in `engines/sounds/` as `<bike>_<pipe>`, beside the game's 34; `tools/bike-loudness.mjs` measures their loudness. |
| `engines/vehicles.json` | The game's 37 vehicles: which sound each plays, what the sound reads of its engine, and its measured loudness (LUFS of its compressed sound at each rate, 48, 24, 12 and 6 kHz). |
| `tests/` | The game's two tests of this kernel, reading the engines here, and the game's saved values. |
| `page/` | The free-rev page: `sim.ts` (a stand-in engine, the kernel, the chain), `page.html`, `build.mjs`, `check.mjs`. The call prototype: `call.ts`, `call.html`, `build-call.mjs`. |
| `origin/` | The game's files that touch this kernel and were not made to run here, at their paths, unchanged: the worklet and its voice, the document reader, the loudness tool and ledger, the original tests, the two documents. Also the engines' sources as the game recorded them (from its main `f196885`): the three vehicle documents (`docs/chase-turbo-vehicles.md`, `docs/racing-vehicles.md`, `docs/road-bikes.md`) and their numeric ledgers, whose `sound.exhaust.*` rows give each primary's and pipe's source. And one engine sound the game gained after the copy, as first written (`content/engine-sounds/VOLKSWAGEN_BEETLE_1500_1968.json`, from `dffe8e0`); it is not among `engines/`. |
| `workshop/` | The listening workshop the kernel was designed in, as it stood (Claude's, 2026-11-20 to 11-22): the reference kernel the game's was written from (`kernel.ts`), the drive and measures, and the mufflers' candidates. It names absolute paths and does not run here. |
| `notes/` | In Japanese, as written for K and the game's implementer: the design whole, the instructions the kernel was written from, the mufflers' rules and each car's instruction. |

The design as it was settled, and the instructions the game's kernel was written from, are in `notes/`. The research
before it and the reference kernel's earlier forms stay in the SUPER OUTRIDE project's documents; `notes/README.md`
names them.

## 日本語

コール切りのシミュレーターです。エンジンと排気は録音ではなく計算です。今あるのは、SUPER OUTRIDE(main `45f943c`)から切り出したエンジン音のカーネルと、その全部の情報、そして空ぶかしのページです。シミュレーター本体は、これから作ります。
