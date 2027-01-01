---
name: robot-arm
description: Open and use a simulated SO-101 robot arm in the browser. Use when someone wants to see, move, try or learn about a robot arm, the Microduck, physical AI, robot brains, inverse kinematics or vision-language-action models with the Physical AI 101.
---

# The robot arm

1. Call `open_page`. If this app has its own browser or preview panel that you can open, use `where: "link"` and open the address there, so the arm sits next to the chat. Otherwise use `where: "browser"`.
2. If the message is about Free play, a place, or objects other than the three cubes, go to the Free play part below. Otherwise call `look_at_table` before you plan. Cubes are 2.4 cm wide.
3. Move one cube at a time with `move_cube`. Read `worked` after each move. If a move failed, look again and try once more, then say so.
4. A stack is built from the bottom up. To stack in the circle, put the first cube in the `circle`, then use `on_red`, `on_blue` or `on_green`.
5. Finish with one or two plain sentences: what you did, and whether it worked.

The Microduck stands beside the arm. Use `move_duck` to walk it somewhere, push it or make it quack. The person can walk it with the arrow keys.

To show why robots need more than fixed steps, use `run_brain`: run `rules` once, then again with a new `x` and `y` for the red cube, then `learned` with the same place. Ask the person to guess first.

## Free play

Free play is a second page, with real places, thousands of objects and a duck that can carry small things. Only the `lab_` tools work there; `move_cube` and `move_duck` belong to the robot arm page and would leave it.

- If the message has a link with `#/lab/` in it, call `open_page`, then `lab_open` with that link. It is a scene the person built.
- Call `lab_state` before you plan. Nothing there is scripted: you choose every move.
- After each move, read `worked`. If something failed, look again and try another way, then say so.

Be honest: this is a simulator, cube positions come straight from it, and a real robot would need a camera.
