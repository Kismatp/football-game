# Reference video analysis

Source: a 20-second screen capture of a Unity editor game view (30 fps, 1918x846).

## What the game is

A first-person goalkeeper shot-stopping game. A cannon fires balls at the player's goal and the player dives to keep them out. There are no outfield players, passes or tackles.

| Area | Observed in the video |
|---|---|
| Objective | Stop each shot. Roughly one shot every six seconds. |
| Shooter | A cannon, central, just beyond the penalty arc. |
| Controls | One virtual stick, bottom left, with eight direction markers. Inside the ring the marker is green and the view drifts that way. Past the ring it turns red. |
| Ball | About half a second from visible to arrival. Bulges the net, rebounds, and rolls back onto the pitch. |
| Camera | At the keeper's head. Turns to follow the ball into the net, trails slightly so the hair and gloves show, then returns to the cannon. |
| Look | Bright daylight, academy pitch, apartment blocks, trees, "Football Academy" and "Changing Rooms" buildings. |
| Interface | The stick only. No score, timer, menu or restart. |

## Interpretation

These are inferences, because the video shows no text or menus:

- Green means "leaning, not committed" and red means "dive committed".
- The recording never clearly shows a save, only balls going in, so how saves look and feel is this project's design.

## What this prototype adds

- A ten-shot session with saves, score, streaks, results and restart.
- Three difficulty levels. Rookie shows a landing marker.
- An aiming tell: the barrel turns to its true line before firing, later on harder levels.
- Dives judge distance. The player chooses direction and timing. Going the right way takes the keeper to the ball; going the wrong way is a full, wasted dive.
- Four kinds of contact: catch, parry, fingertip and body block.
