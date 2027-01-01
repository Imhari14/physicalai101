# Physical AI 101

**What is physical AI? Meet two small robots, see what moves them, then give a robot arm three kinds of brain and compare them.**

A simulated SO-101 robot arm that your own AI can move. Ask Claude Code, Codex or another coding tool to "stack all three cubes", and watch the arm do it in a browser page next to your chat. You need no robot, no key and no account.

**[Try it live](https://physicalai101.pages.dev)**: the lessons and Free play run in your browser, with nothing to install.

[![The home page: a yellow robot arm and a small walking duck robot](plugins/physicalai101/web/media/share.png)](https://physicalai101.pages.dev)

## Quick start

You need [Node.js](https://nodejs.org) 20 or newer.

**Claude Code**

```
claude plugin install physicalai101 --marketplace Imhari14/physicalai101
```

**Codex**

```
codex plugin marketplace add Imhari14/physicalai101
codex plugin add physicalai101@physicalai101
```

Then start your tool and say:

> Let me play with the robots.

The page opens in the tool's built-in browser if it has one that the AI can open. Otherwise it opens in your normal browser.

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
- Your progress and recordings are saved in a `physicalai101` folder in your home folder.

## Without an AI

```
git clone https://github.com/Imhari14/physicalai101
node physicalai101/plugins/physicalai101/server.mjs --open
```

More about how it works and its limits: [plugin README](plugins/physicalai101/README.md).

## Tests

```
cd plugins/physicalai101
npm test
```

## Licence

The code is Apache 2.0. Third-party parts keep their own licences: see [NOTICE.md](plugins/physicalai101/NOTICE.md). The Microduck 3D model is for **non-commercial use only**.

This is an independent project. It is not affiliated with Anthropic, OpenAI, Google, NVIDIA, Hugging Face, Pollen Robotics or The Robot Studio.
