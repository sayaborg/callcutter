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

`page/call-index.html` is the first prototype of the simulator: eleven motorcycles and a car (the Civic Type R), four pipes
each, played on two bars, the throttle and the half clutch. An engine dragged too slow by its clutch stalls. The ZX-25R
and the Civic have their rev limiters; the others are given none.

Its engine (`src/gas-engine.ts`) is one calculation of its gas, from the carburettors' mouths to the tail pipes. Nobody
tells it a torque: the gas on its pistons turns it, so its idling, its overrun, its misfires and its power come out of its
dimensions (`engines/bikes/`, `engines/breathing.json`) and published laws:

- one law for every throat (`src/gas-law.ts`, ISO 6358's), and for a two-stroke's ports what sharp-edged holes were
  measured to pass (NACA TN 1947);
- Burgers' equation in the pipes (`src/gas-line.ts`), whose walls rub the stream and take its heat, each tube's gas as hot
  as what comes into it makes it; a wool-lined pipe is a core with a yielding layer round it (`src/wool-tube.ts`);
- in a two-stroke's first tube the gas keeps its order (`src/gas-train.ts`), so a chamber pushes back the fresh gas it was
  given;
- Rhodes and Keck's flame speed in Blizard and Keck's turbulent flame, no two of whose cycles meet the same eddies
  (`src/flame.ts`), in gas that takes more heat the hotter it is (`src/real-space.ts`, Klein and Eriksson's);
- Woschni's heat loss, and Chen and Flynn's friction, which for the two-strokes is an estimate;
- valves that leave their cams when they are turned too fast (`src/cam-valve.ts`), which ends a four-stroke's revs at about
  1.3 times its red line.

Values that could be measured and were not are in `TYPICAL`; three were chosen by K's ear and are in `DRIVE`. No torque is
fitted to the published ones (`tools/dyno.mjs` prints both): with stock pipes the four-stroke bikes' greatest torque comes to
0.83 to 1.10 of the published and their greatest power to 0.86 to 1.17, the Civic's power to 0.79, the KH250's and RZ250's
to 0.46. The GT380's comes to 0.29 only. Its published jet is one of the two smallest beside those that `tools/jets.mjs` finds, so
from 4,500 rpm on it runs at 0.75 to 0.8 of the fuel its air needs; given its mixture it would come to 0.44. No other guess
at its inlet port or its crankcase mends that, and no jet is fitted to the power. `tools/idle.mjs` turns the idle screws.

The standard sound, K's choice of 2026-12-24, has four things more. The page also keeps the two standards before it
(`src/versions.ts`): `heat` has the first two of them, `before` none.
- its inlets are pipes as the exhaust's are (`src/inlet.ts`: pieces that hold gas, and the gas's momentum between them), not
  heard, since K turned their sound down; and every engine's first exhaust tube keeps its gas in order (`src/tube-gas.ts`),
  so a cylinder that misfired draws its own unburned charge back;
- every tube's steel is as hot as its gas and the air around make it (`src/wall.ts`), where `before` has 573 K for them all.
  After minutes of calls a four-stroke's headers stand near 850 K, a two-stroke's near 630 to 710. The steel's thickness, the
  still air's 10 W/(m^2 K) and the wool's conductivity are typical values, and a tube inside a silencer is counted as if it
  stood in the open. `tools/walls.mjs` finds the temperatures that the page starts from.
- the fuel comes as a carburettor gives it (`src/carburettor.ts`), where `heat` gives every gulp of air one
  mixture. The main jet passes what the draught at its slide sucks through its hole, the fuel's own weight counted; the
  pilot gives the shut throttle's air its mixture; what the engine blows back hangs before the mouth and is drawn in again;
  and 30 % of the fuel settles on the inlet's walls and dries in 0.39 s (Aquino's numbers, measured on a warm car engine with
  a long manifold: on these short inlets they are an estimate). So a throttle thrown open meets a thin mixture first, and one
  shut a rich one. Six engines have their own published main jets; for the other four `tools/jets.mjs` finds the jet
  that gives the mixture carburettors are jetted for. For the six it finds 0.92 to 1.17 of the published. Left out: the jets' air bleeds, the needles' tapers and the
  accelerator pumps. The injected engines get the film alone;
- 3.5 % of the cylinder's least volume lies in the piston's crevices (`src/crevice.ts`; measured on a car engine),
  where the flame cannot follow.

After a change to a pipe, a valve or `engines/breathing.json`: `tools/jets.mjs`, `tools/idle.mjs`, `tools/walls.mjs`, then
`tools/idle.mjs` and `tools/bike-loudness.mjs`, each plain and with `--version=` each of the other versions; last
`tools/peaks.mjs`.
The four jets in use were found before the crevices were in; with them `tools/jets.mjs` finds 111, 117, 113 and 95, within
3 %. They stay as they were when K chose the sound.

K has yet to judge two things. `fine` is the standard with less lost to its grid: at 24 kHz a value read between two samples on
a straight line weakens what is high, so tubes read it on a cubic wherever no shock is near, and a wool-lined tube is cut
into twice as many pieces. Against the same engine at 96 kHz the CBX400F's RPM pipe lacks 2 to 7 dB at 4 to 6 kHz with it, 5
to 13 without; a stock pipe with wool gains nothing sure. And the page can leave the sound as strong and as weak as it is
calculated (`plain`): else `src/engine-chain.ts`, SUPER OUTRIDE's, halves the decibels between an idle and an open throttle and
bends the peaks. Plain, each pipe's greatest pressure (`peak`, `tools/peaks.mjs`) stands 3 dB below the top, so an idle lies 20
to 45 dB under an open throttle.

Any of the sounds can start cold (`src/warmth.ts`), engine and exhaust at the air's 20 degrees, with the starting device
pulled. Nothing sets the speed's course: it comes of
- the oil, whose film rubs by the root of its viscosity (10W-40; measured from 40 degrees up, 3.9 times the warm value at 20
  is beyond that; taking Chen and Flynn's term in the crank's speed for the film's, and the same for two-strokes, is ours);
- the starting device, which opens beyond the idle screw as far as gives the warm engine its fast idle (`fastIdle`,
  `tools/fast-idle.mjs`): published for the CBX400F and the HAWK II, estimated for the others. Injected engines let it go by
  themselves as they warm;
- the cylinder's walls and, with `carb`, the inlet's film, which dries slowly while it is cold;
- the heat that the gas and the friction give, into some 20 kg of metal to 400 cc, an estimate: 10 to 15 minutes in all. The
  page hurries that heat, 20 times unless asked otherwise, and says so.
The page always shows that temperature, the metal's and the oil's together, as the water's on the engines that have water
(`cooling`). An engine that stalls is started again as warm as it was, or as cold.
An engine can also have stood for some minutes (`stood`): the metal and the oil lose their warmth to 1 / e in 30, an estimate,
the exhaust's steel by its own law (`src/wall.ts`): bare tubes in minutes, wool-lined ones slower. The page's 「30分置いてから」 starts it so, at some 46
degrees and without the lever, and it wanders before it settles: with the CBX400F's RPM pipe from 1,260 to 950 and back in
the first two seconds, by 6 % of its idle, then by 2 %. The page's plain start is that of an engine that has just been
revved for minutes, pipes glowing. All that `before` wandered came of mixing the tube's gas whole, which no pipe does.
Left out: that cold petrol hardly evaporates, the starter's own slower turning when cold, and, while it runs, what the air
carries off the engine.

The page can add the road's one echo (`src/ground.ts`), for an ear 1.5 m up and 3 m away: places chosen, not measured.

Tried and left out: weight for the gas in an exhaust valve's throat, which changed the twins' octave bands by a decibel or
less.

K chose the standard sound on 2026-12-24 out of six; the five before it are in
the history at `45550fd`.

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
- A silencer is a wide tube (a box), with what its inner pipes leave beside them as closed tubes, a turbine a short narrow one; wool lining a pipe takes loss alone.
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
