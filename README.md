# Biscuit Brawl Hockey Club

Local 3D hockey game with a 3-on-3 exhibition match, AI goalies, practice drills and a fan club.

## Play

Open the standalone HTML in a current browser with WebGL 2 support. Choose **Start match** for a game against AI or **Practice** for drills. No installation is needed.

Matches have faceoffs, a running scoreboard, three 3-minute periods, sudden-death overtime and a shootout. Goals trigger a brief celebration and camera cut. Use **Play match** to restart or switch to practice.

The original visual design uses a warm sunset, an open-air rink, colorful stands and team uniforms (Harbor Park), and a snowy back yard at dusk (the backyard rink). Slugger Society screenshots informed the broad presentation direction.

| Action | Control |
| --- | --- |
| Win the faceoff | Press Space, shoot or controller interact once when DRAW appears |
| Skate | WASD |
| Look | Mouse, or Lock mouse for continuous rotation |
| Shoot | Click left mouse, or hold and release for a slapshot |
| Pass | Right mouse |
| Poke check | C or the Poke check button |
| Body check | Tap X to bump or hold and release X for a charged hit |
| Deke / switch stick side | Q / F |
| Backward stance | Hold left Shift |
| Drop the gloves after a big hit, or accept a fight | G |
| Activate station, or drive the Zamboni between periods | E |
| Fan view (the broadcast camera, TV view, outside Harbor Park) | V |
| Fan phone | B |
| Walk and rotate the view in fan mode (Harbor Park) | WASD and Q |
| Order at a counter (Harbor Park) | E |
| Throw a souvenir (Harbor Park) | F |
| Toggle the puck camera | T |
| Cheer in fan view (Harbor Park) | G |
| Pause | Esc |
| Physics telemetry | P |

## Arenas

Pick the arena on the home card (**Play match** opens it). Your pick is saved in the browser, and `?arena=harbor` or `?arena=backyard` in the address opens a specific one.

- **Backyard rink** (the default): the same ice in a snowy back yard at dusk. Painted plywood boards with nothing on top, snowbanks behind the side boards, floodlights and string lights, the house and its deck at one end, a fence and pine trees. Without glass, a hit that would shatter a pane at Harbor Park flips the skater over the boards into the snowbank instead; they climb back on and play goes on. In front of a sin bin there's no snow, so the skater lands in the lawn chairs. Benches, the sin bins (lawn chairs across from the benches) and broken-stick swaps work as usual. Fan view is the broadcast camera (TV view), replays play in the inset at the top of the screen, and there are no stands, counters or throws.
- **Harbor Park**: the stadium, with glass, stands, the concourse and plaza, the Squid Shack and Snack Bar, the Jumbotron and fan mode.
- **Frozen pond**: coming later.

Every arena uses the same playing surface, so skating, faceoffs, goalies and the AI play the same everywhere.

## Spectate

At Harbor Park, choose Spectate for an AI exhibition, or press V in a match to let a bot skate in your place. The game continues while you use the phone in fan mode. Press V again to take over. Use T for the broadcast, Q to rotate the walking camera and G to cheer. Follow the gold arrows through the gate to the plaza. The center stairs lead to the glass.

From the starting spot, walk right to the purple Squid Shack. Press E in the gold circle. The red Snack Bar sells food and drinks. Buy at a stand, then open the phone bag with B or throw the selected item with F. A throw cuts to the puck camera. Squids and rats briefly stun a nearby skater or deflect a loose puck once. Confetti is cosmetic.

You start with 120 coins. Earn 5 every 20 seconds of active game time, 8 per save and 20 per goal. The Live tab lets you pick the next scoring team for a 15-coin bonus with no entry fee. Wallet shows the last six transactions. Coins, inventory and your jersey choice are stored in the current browser when local storage is available.

## Goalies

Each goalie squares up to the puck, standing on the line between the puck and the middle of the net, and reacts to the shot height and angle, with kicks down low, glove sweeps and catches higher up. Shots straight at the goalie get stopped. Aim tight to a post, or shoot hard from the slot, to score. Every third save triggers a tornado spin. A goalie gets faster and reaches farther after three and six stops. Levels last for the current match or practice session. Try deking across the crease to open the far corner.

The gold ring marks the selected passing target. A and D or the arrow keys can lead a pass or adjust a shot. Controls support keyboard, mouse and controller remapping.

## Faceoffs and shooting

Wait for the referee to release the puck. Press once on the green DRAW cue. Early presses and missed draws give the other center possession. A win displays your reaction time. For a moment after the draw nobody can be knocked down, so the centers can't flatten each other off the drop.

With the net in view, the gold sight shows the intended shot placement. Aim with A/D or the left and right arrows and move the mouse vertically to pick the height. Click for a wrist shot, or hold to power up. A click just before receiving a pass also works. The goalie can still save the shot. While skating backward at speed the camera lifts to show the ice behind you. A quick tap back or a bump doesn't move it. Speed is displayed in MPH.

## Touch controls

On a phone or tablet, on-screen controls appear by themselves. Turn the device sideways (landscape). Held upright, a phone shows a "Turn your phone sideways" card and the game waits; **Play anyway** dismisses it.

| Action | Touch |
| --- | --- |
| Skate | Put a thumb anywhere in the lower-left area and slide it; the stick follows your thumb |
| Look | Drag a finger on open ice |
| Shoot / slapshot / win the faceoff | Tap **SHOOT**, or hold and release for a slapshot |
| Pass, poke check, deke | **PASS**, **POKE**, **DEKE** |
| Body check | Tap **CHECK** to bump, hold and release for a charged hit |
| Switch stick side | **FLIP** |
| Backward stance | Hold **BACK** |
| Station, order at a counter | **USE** |
| Drive the Zamboni between periods | **DRIVE** (then the stick steers and throttles, **DONE** to finish) |
| Fight | **FIGHT** appears after a big hit (it pulses when someone challenges you). In a fight the buttons become **JAB**, **HAYMAKER** (hold and release), **DODGE** and **GRAB**; the stick circles |
| Fan view | The Fan view button, then the stick to walk and the banner buttons for TV, cheer, throw and turn |
| Instant replay | **Replay** in the top bar (tap the screen to skip a replay) |

Add `?touch=1` to the address to show the touch controls on a computer (for example with the browser's device emulation), or `?touch=0` to hide them. Connecting a controller hides them until the screen is touched again. On Android, **Full screen** in the top bar hides the browser's bars.

## Arcade controls

Forward speed and coasting are unchanged. Steering eases into turns and the skater can keep sprinting on diagonals. Hold X while lining up a hit. Release near an opponent to drive through the check. Knockdowns count toward Your Hits in local matches. A short recovery window helps skaters get moving again. Harbor wears blue and Ember wears red throughout play.

## Bigger hits

Big hits now leave marks. A knocked-down skater gets back up shaken: slower for a few seconds, with a limp or circling stars after the hardest hits. The hardest checks can knock a helmet off.

- **Glass (Harbor Park):** drive a hard check (a strong closing hit or a charged check, about the BOOM level) into the side glass and the panel shatters. The skater flies into the front rows, the crowd erupts and the referee stops play while the panel is replaced. Outside a match the skater climbs back over and the pane is swapped after a few seconds. At the backyard rink the same hit sends the skater into the snowbank behind the boards.
- **Benches:** Harbor's and Ember's benches sit along the far boards with no glass. A solid hit there flips the skater onto the bench, and they climb back over the boards while play goes on.
- **Goalie crashes:** skating hard into a goalie, or sliding into one after a hit, knocks the goalie down, sends the glove, blocker, stick and mask flying and pushes the net off its pegs. No goal counts while the net is off. In a match the whistle goes, and a deliberate crash by the attacking team is called goaltender interference (30 seconds in the penalty box).
- **Broken sticks:** a full-power slapshot or a big hit can snap a stick. Without a stick you can't shoot, pass, poke check or pick up the puck. Skate to your bench gate (the gold ring, also marked on the map) for a new one. The next stoppage also hands everyone a new stick and their helmet.

Every one of these is recorded in the simulation's event feed (`sim.feed`) for replays, stats and challenges in later phases.

## Show it off

**Trick shots.** Carry the puck and press the deke key (Q) while holding a direction:

| Trick | How |
| --- | --- |
| Spin-o-rama and spinning backhand | Q while holding A or D at speed. You turn all the way round and nobody can poke the puck off you. Shoot during the spin and the backhand comes off as you come back around. |
| Between the legs | Q while holding W at speed pulls the puck between your skates. Shoot within half a second. |
| Lacrosse lift and the Michigan | Q while holding S, or in backward stance, lifts the puck onto your blade where poke checks can't reach it. Holding S doesn't skate you backward while the puck is up. Shoot from beside the net, a metre or more out from the goal line, to tuck it under the bar, from either side of the net. Only a goalie already hugging that post can smother it. Q again sets the puck down. The camera slides to your stick side while the puck is up or juggled, so you can see it. |
| Puck juggling | Hold Q while gliding slowly with no direction. The puck pops up off your blade; shoot while it's in the air to bat it. Let go of Q to settle it. |

Goalies read trick shots a beat late. Every trick is logged in `sim.feed`, and a trick goal shows its name on the goal banner.

**Replays.** The game records the last eight seconds of play. After every match goal outside a shootout, once the celebration is done, a cinematic replay plays full screen: a broadcast angle while the play builds, then slow motion from inside the net as the puck goes in. Glass breaks and goalie crashes replay full screen while play is stopped. Big hits and knockouts, tornado saves, robbed trick shots, shootout goals and practice goals play on the Jumbotron over center ice, with a copy in a small inset at the top of the screen while play goes on. In fan view the match replays play on the Jumbotron. Press R (or **Replay** on a touch screen) any time for an instant replay of the last five seconds. Space, E, R, a click or a tap skips a replay. A goal takes the scorer's trick off the Jumbotron, so a trick goal is replayed once. The inset stays out of the way during a goal celebration and drops below any banner.

**Celebrations.** After a goal the scorer does their signature celebration: a knee slide with a fist pump, riding the stick down the ice, jumping into the glass, or pounding the glass with the fans. Morgan rides the stick, Rivera and Vale knee slide, Park jumps into the glass and Shaw goes to the fans. Pick your own from the pause menu (Goal celebration) or the Locker card on the fan phone. Your pick is saved in the browser.

## Fights and the penalty box

**Dropping the gloves.** After a big hit (a knockdown at about the BAM level or harder) either skater can challenge for a few seconds, counted from when both of you are back on your skates, and from as far as about 11 metres away (a big hit slides the other skater a long way). Press G (controller: D-pad up, touch: **FIGHT**) when the prompt shows your rival's name. When someone challenges you, press G within three seconds to fight. Letting the timer run out is saying no, and that costs a 10-second minor. Computer skaters challenge too, and sometimes fight each other. While you're deciding, the Jumbotron picture waits so it doesn't cover the prompt.

**In the fight.** Play goes on around you, two against two or three against two. The only way out is a knockdown.

| Move | Keyboard / mouse | Controller | What it does |
| --- | --- | --- | --- |
| Jab | Click | Shoot | Quick and cheap. A clean hit stops a haymaker that hasn't landed. |
| Haymaker | Hold X, release | Check | Slow wind-up, big damage. Hold longer for more. |
| Dodge | Q | Deke | Sways off the line. Time it just before a punch lands and it misses. |
| Grab | Right-click | Pass | Grabs the jersey: the other fighter can't dodge and takes harder hits. Grab back to break free. |
| Circle | A / D | Stick | Moves around your opponent. |

The bars show each fighter's balance (empty means down) and wind (punches, dodges and grabs cost wind, and a winded fighter throws slower). A dodged punch slows the fight down for both fighters while the rest of the rink keeps normal speed. After about 24 seconds the fighter who's worse off goes down. During your fight the bar at the bottom of the screen lists the fight keys, the Jumbotron picture stays off the screen so it doesn't cover the bars (the big screen in the arena still shows it), and a goal banner or save callout pushes the bars down instead of covering them. Computer fighters go a little easier on you than on each other: fewer haymakers, fewer dodges, and they hang on in a grab longer. Dodging a haymaker and answering with one of your own is the surest way to win.

**After the fight.** The winner goes straight back to play. The loser gets back up and skates to the penalty box for 30 seconds. A knockout replays on the Jumbotron for the whole arena, fans included, framed on the fighters from start to finish. Fights keep going through a goal or a whistle, and the next faceoff goes on without the fighters.

**The penalty box.** The boxes sit across the ice from the benches, Harbor's on the left and Ember's on the right. The referee only calls obvious fouls: goaltender interference (30 seconds), losing a fight (30 seconds) and refusing one (10 seconds). Penalty time starts with the call (getting up and skating to the box count as time served) and only counts down during live play, the scoreboard shows who's in the box, and a team a skater short sends its next skater to take the faceoff (the faceoff banner says who, and doesn't ask you to press anything). You watch from the box until your time is up, then come back on through the box door. Penalties are wiped for a shootout. Outside a match, fights still happen but nobody goes to the box.

Fights, challenges, dodges, haymakers, knockouts and penalties all go in `sim.feed`.

## Match flow

**The Zamboni.** After each period (and before overtime) the players head to the benches and the Zamboni comes out for a quick lap. Press E (controller: A, touch: **DRIVE**) while it's out to take the wheel. W and S are throttle and brake (reverse when stopped), A and D steer (touch: the stick). The intermission waits while you drive, for up to 25 seconds; press E again (touch: **DONE**) to finish early. Nose into the boards, keep the throttle on and steer to turn it away (or back up). Clean ice pays up to 30 coins, plus 10 more for 90% clean. Chaos pays too, up to 30 coins: bowling a net off its pegs (6), slamming the boards (2), flinging gear left on the ice (1 each) and donuts (1 every second and a half, but donuts scuff clean ice back up). The scuffed patches on the ice are what's still dirty. The nets go back on for the next faceoff.

**Sudden-death chaos.** Overtime drops an extra puck from above every 10 seconds, up to 6 pucks. The first goal with any puck wins. A whistle resets to one puck for the faceoff and the dropped pucks come back right after. It's on by default; switch it in the pause menu (**Overtime: Chaos pucks / Classic**). The setting is saved in the browser, and a match that hasn't reached overtime picks up a change.

**The heat meter.** Goals, big hits, trick shots, sending someone over the boards (through the glass, into a bench, a snowbank or the sin bin), crashing the goalie, dodging a punch and winning a fight fill the HEAT bar under stamina. When it's full you're on fire for 7 seconds: 12% faster, 12% harder shots with a flaming puck, 35% harder checks, free sprinting, brighter glowing gear in your team's colors and flames at your skates. For the first 3 seconds after you catch fire no computer skater can challenge you to a fight. A goal while on fire adds 2 seconds. Taking a penalty halves your heat, and losing a fight or going to the box puts the fire out. The meter cools slowly when nothing happens. Computer skaters have heat meters too.

**Rivalries.** Computer skaters remember who embarrassed them: scoring past them, laying them out, sending them over the boards or knocking them out. Enough of a grudge makes a rival, shown as **RIVAL** on their name tag: one big hit over the boards isn't enough on its own, but a second one, or a goal past them on top of it, is. Rivals drop the gloves more often after a big hit, call you out when you skate close (answer with G, or skate away and take the 10-second minor), and the angriest ones skate after you for a hit. A rival who beats you in a fight lets it go; losing to you only makes it worse. Grudges fade over about a minute per level and reset each match.

The Zamboni, puck drops, on-fire moments, rivalries and call-outs all go in `sim.feed`.

## Develop

With Node.js 20 or later, run `npm start` and open http://127.0.0.1:5173. Run `npm run build` to regenerate the standalone HTML and `npm test` to run the tests.

## Physics

The simulation uses fixed 120 Hz steps. Skating resolves forward drive and lateral edge traction separately. Pucks use bounded stick assistance, swept blade and goal-frame tests, board rebounds with spin, and gravity in flight. Checking uses mass, approach direction and momentum. Goalies track shots and use separate pad, body, glove and blocker save regions.

Snapshots and input replay are available through `prediction.js`. The build has no network transport or online matchmaking yet. Cross-browser bitwise determinism has not been established.

The standalone build uses the custom solver. To compare a straight-board puck scenario with Rapier, install `@dimforge/rapier3d-compat` in a development copy and run `npm run bench:rapier`. The solvers use different contact models, so compare behavior as well as timing. Run `node rapier-benchmark.mjs --custom-only` for the custom baseline without installing anything.

## Research

- Slapshot: Rebound emphasizes physics-based 3v3 play and customization. https://store.steampowered.com/app/1173370/SLAPSHOT_Rebound/
- EA NHL 26 describes goalie positioning and close-range saves. https://www.ea.com/games/nhl/nhl-26/features/nhl26-gameplay-with-iceq2
- NHL documents Detroit's octopus tradition. https://www.nhl.com/news/this-date-in-nhl-history-april-15-280304050
- On-ice biomechanics research informed the distinct push and recovery animation phases. https://pubmed.ncbi.nlm.nih.gov/32862791/

## Scope

This is a local game. Online matchmaking, synchronized spectators and server-authoritative currency are future work. Fan tokens have no real-money value. The skaters and effects are procedural models.
