---
name: play
description: Play with two simulated robots in the browser, an SO-101 robot arm and a small walking duck, in real places with thousands of objects. Use when someone wants to see, move, try or learn about a robot arm, the Microduck, physical AI, robot brains, inverse kinematics or vision-language-action models with Physical AI 101. Load it again for each new request about the robots.
allowed-tools: mcp__plugin_physicalai101_physicalai101__open_page mcp__plugin_physicalai101_physicalai101__page_state mcp__plugin_physicalai101_physicalai101__run_brain mcp__plugin_physicalai101_physicalai101__move_duck mcp__plugin_physicalai101_physicalai101__reset_table mcp__plugin_physicalai101_physicalai101__compose mcp__plugin_physicalai101_physicalai101__look_at_table mcp__plugin_physicalai101_physicalai101__move_cube mcp__plugin_physicalai101_physicalai101__go_to_step mcp__plugin_physicalai101_physicalai101__run_model mcp__plugin_physicalai101_physicalai101__test_model mcp__plugin_physicalai101_physicalai101__show_teacher mcp__plugin_physicalai101_physicalai101__lab_state mcp__plugin_physicalai101_physicalai101__lab_find_objects mcp__plugin_physicalai101_physicalai101__lab_build mcp__plugin_physicalai101_physicalai101__lab_arm mcp__plugin_physicalai101_physicalai101__lab_duck mcp__plugin_physicalai101_physicalai101__lab_duck_brain mcp__plugin_physicalai101_physicalai101__lab_test mcp__plugin_physicalai101_physicalai101__lab_move_robot mcp__plugin_physicalai101_physicalai101__lab_open mcp__plugin_physicalai101_physicalai101__find_resources
---

# The robots

Call `open_page`. If this app has its own browser or preview panel that you can open, use `where: "link"` and open the address there, so the robots sit next to the chat. Otherwise use `where: "browser"`.

It opens Free play: a real place, the arm, the duck and things to move. Nothing there is scripted. You choose every move, and the person watches.

## Play

1. If the message has a link with `#/lab/` in it, call `lab_open` with that link. It is a scene the person built.
2. Call `lab_state` before you plan.
3. Make one move at a time with `lab_arm` and `lab_duck`, and read `worked` after each. If something failed, look again and try another way, then say so.
4. Finish with one or two plain sentences: what you did, and whether it worked.

If the person has no job in mind, look around and offer two ideas that use what is there.

## Build a scene

If the person describes a scene ("a picnic in a garden", "take them to the Moon"), make it. Find things with `lab_find_objects`, then set them out once with `lab_build` and a place. Choose at least two things the arm can hold and put them where it can reach. Add something small the duck can carry. Then play in it.

## Cubes and the three brains

Three cubes and the robot brains are on another page. Open it with `go_to_step` and the id `ways`. The `lab_` tools do not work there.

- Call `look_at_table` before you plan. Cubes are 2.4 cm wide. Move one at a time with `move_cube`.
- A stack is built from the bottom up. To stack in the circle, put the first cube in the `circle`, then use `on_red`, `on_blue` or `on_green`.
- To show why robots need more than fixed steps, use `run_brain`: run `rules` once, then again with a new `x` and `y` for the red cube, then `learned` with the same place. Ask the person to guess first.
- `move_duck` walks the duck there.

Be honest: this is a simulator, positions come straight from it, and a real robot would need a camera.
