# Physical AI 101

**What is physical AI? Meet two small robots, see what moves them, then give a robot arm three kinds of brain and compare them.**

A simulated SO-101 robot arm that your own AI can move. Ask Claude Code, Codex or another coding tool to "stack all three cubes", and watch the arm do it in a browser page next to your chat. You need no robot, no key and no account.

## Quick start

You need [Node.js](https://nodejs.org) 20 or newer, and Git. Paste this in the chat of Claude Code, Codex or another AI that can run commands:

```
Open the robots and give me two ideas to try.

Do this with the simulated robots in Physical AI 101, so I can watch. Run this one line exactly as it is, then follow what it prints:

git clone --depth 1 https://github.com/Imhari14/physicalai101 "$HOME/.physicalai101"; node "$HOME/.physicalai101/play.mjs"
```

Your tool asks you before it runs the line. Then the robots open in your browser and your AI can move them, in the same chat. To start from a place and a job you like, pick them in [Free play](https://physicalai101.pages.dev/#/lab) and press **Copy for your AI**.

The line also adds the plug-in to Claude Code or Codex for later chats. In a new Claude Code chat, type `/physicalai101:play` and what you want. The plug-in's moves then run without asking you each time. Only saving recordings to your computer still asks.

<details><summary><b>Add only the plug-in</b></summary>

Claude Code:

```
claude plugin install physicalai101 --marketplace Imhari14/physicalai101
```

Codex:

```
codex plugin marketplace add Imhari14/physicalai101
codex plugin add physicalai101@physicalai101
```

Then open a new chat. The page opens by itself the first time.
</details>

<details><summary><b>Cursor, VS Code, Antigravity and other tools that support MCP</b></summary>

Download the code, then add this to the tool's MCP settings, with the full path to the folder. VS Code calls the outer key `servers` instead of `mcpServers`.

```
git clone https://github.com/Imhari14/physicalai101
```

```json
{
  "mcpServers": {
    "physicalai101": { "command": "node", "args": ["/full/path/to/physicalai101/plugins/physicalai101/mcp.mjs"] }
  }
}
```
</details>

## Things to say

- Set up a picnic in a garden and let the duck bring the strawberry to the arm.
- Take both robots to the Moon and give them something to do.
- Build a tower in the neon studio, as high as you can.
- Stack the three cubes in the circle.
- Show me why fixed steps are not enough. Move the cube and run both brains.

## The three brains

| | How it works | When the cube moves |
| --- | --- | --- |
| **1. Follows rules** | Repeats steps a person wrote. It can't see. | Grabs thin air |
| **2. Learned by copying** | A small vision-language-action model looks through two cameras. It runs in your browser. | Usually finds it |
| **3. Thinks with an AI** | Your own AI gets a goal, plans the steps and checks the result. | Can take on jobs nobody trained it for |

The site is one story in 18 short steps: the robots, what moves them, and each brain in turn. Then comes **Free play**, where your own AI takes over.

**Free play** has both robots, real places and thousands of objects. Nothing in it is scripted. Pick a place and a job, or build your own scene. Press **Copy for your AI** and paste the message in your AI's chat. It opens the same scene on your computer and works out the moves itself.

## Privacy

- The page and its small server run on your own computer. The server only answers this computer.
- It never starts an AI, asks for a key or sees your login. Your coding tool does the thinking, under your own account and its own rules.
- The plug-in can move the simulated robots and read what is on the page. It has no tool to read your files.
- What you type and what the robots do goes to the AI you chose, as in any other chat. Free play downloads extra places from Poly Haven, and extra objects and duck brains from Hugging Face, when you pick them.
- Your progress and recordings are saved in a `physicalai101` folder in your home folder. The one-line start keeps the code in `.physicalai101` next to it. Delete both to remove everything, and remove the plug-in in your tool.

## Without an AI

```
git clone https://github.com/Imhari14/physicalai101
node physicalai101/plugins/physicalai101/server.mjs --open
```

## Limits worth knowing

- The duck uses simplified motors, not Pollen Robotics' own motor model. It walks at about half the speed you ask for and drifts sideways. Do not read real-world performance from it.
- The small VLA was trained from scratch for this app. It knows three cubes, two tasks and 39 words, only in this simulator. It is not SmolVLA and it will not run a real arm.
- The app does not train models and cannot move a real robot. The scripts that made the small VLA are in `training/`.
- The agent reads cube positions straight from the simulator. A real robot would need a camera for that.
- In Free play, the arm is moved by inverse kinematics, not by a trained model. No published arm model runs in a browser yet. It holds things up to about 6.5 cm wide. Objects are solid: sponges do not squash and eggs do not break.
- The duck’s pick-up is Pollen Robotics’ own trained move. In this simulator it stops about 2 cm above the floor, so the app adds a deeper knee bend and holds it down for a moment while the beak closes. The beak’s motor and lip shape are from their model; its grip is our estimate. It holds things up to 3.7 cm thick and 120 g, and may need up to three tries.
- A place is a photo around the robots. Only the objects, the worktop and the floor are solid, so robots cannot touch the furniture in it. A 3D scan is turned into one 360° picture when it opens. Twelve places come with the app; the others need internet the first time.
- On a computer that cannot keep up, Free play lowers its picture quality by itself so that moving stays smooth.
- In a random sample of 60 SimReady objects, 51 opened. The others were too detailed, too large or too slow to download. Adding one that is not a starter needs the internet.
- Recorded datasets were checked by opening and training on them with LeRobot 0.6.1. The camera pictures are drawn by the simulator, so a model trained only on them will probably not work on a real arm. Recordings are for the SO-101 only. Saving needs a current Chrome or Edge, and takes about five seconds for each recording.
- There is no public gallery.
- The motor drawing is simplified and uses fewer gears than a real servo. The arm in the opening follows a script, not the model.

## The small VLA

It takes two 96 by 96 pictures, a sentence and six joint angles, and returns the next 1.6 seconds of movement. The bundled model trained on 1,994 demonstrations. On 120 new random tables, with the same timing the app uses, it finished 110 tasks: 54 of 60 cubes put in the circle and 56 of 60 lifted. It never picked the wrong colour. It is weakest with cubes far to the arm's left. One prediction takes about 50 ms on a laptop with an RTX 4050. Those tables come from the same simulator it trained in, so this says nothing about a real arm. `training/evaluate.mjs` repeats the measurement.

To make your own you need Python with PyTorch and `onnx`, an NVIDIA graphics card, Chrome and `npm install puppeteer-core`. Keep the site running, then:

```
node training/collect.mjs 2000 demos
python training/train.py demos web/models/so101-tiny-vla.onnx --minutes 22
node training/evaluate.mjs
```

## Tests

```
npm test
```

## Licence

The code is Apache 2.0. Third-party parts keep their own licences: see [NOTICE.md](NOTICE.md). The Microduck 3D model is for **non-commercial use only**.

This is an independent project. It is not affiliated with Anthropic, OpenAI, Google, NVIDIA, Hugging Face, Pollen Robotics or The Robot Studio.
