// Curated open resources. kind: course | build | code | model | paper-like docs. All links go to the original publisher.
const R = (title, by, url, about, topics, kind, need) => ({ title, by, url, about, topics, kind, need });
export const RESOURCES = [
  R('LeRobot documentation', 'Hugging Face', 'https://huggingface.co/docs/lerobot/index', 'The main guide to LeRobot: install it, record data, train a policy and run it on a robot.', ['SO-101'], 'Guide', 'Python'),
  R('Build and set up the SO-101', 'Hugging Face', 'https://huggingface.co/docs/lerobot/so101', 'Assembly, motor setup and calibration, step by step with videos.', ['SO-101'], 'Build', 'SO-101 kit'),
  R('Robot learning tutorial', 'Hugging Face', 'https://huggingface.co/spaces/lerobot/robot-learning-tutorial', 'A readable introduction to the ideas behind modern robot learning.', ['Foundations'], 'Course', 'Nothing'),
  R('Robotics course', 'Hugging Face', 'https://huggingface.co/learn/robotics-course/unit0/1', 'A free course from classical robotics to learning from demonstrations.', ['Foundations', 'SO-101'], 'Course', 'Nothing'),
  R('LeRobot source code', 'Hugging Face', 'https://github.com/huggingface/lerobot', 'Robot drivers, datasets, policies and training scripts.', ['SO-101'], 'Code', 'Python'),
  R('SO-ARM100 and SO-101 hardware', 'The Robot Studio', 'https://github.com/TheRobotStudio/SO-ARM100', 'Parts list, 3D-print files and the official robot description used in this app.', ['SO-101'], 'Build', '3D printer or kit'),
  R('SO-101 with LeRobot', 'Seeed Studio', 'https://wiki.seeedstudio.com/lerobot_so100m_new/', 'Assembly, calibration, recording and training, written around the Seeed kit.', ['SO-101'], 'Build', 'SO-101 kit'),
  R('Sim-to-real with the SO-101', 'NVIDIA', 'https://docs.nvidia.com/learning/physical-ai/sim-to-real-so-101/latest/', 'Train in Isaac Sim and carry the result to a real arm.', ['SO-101', 'Simulation'], 'Course', 'Large NVIDIA GPU or cloud'),
  R('Physical AI learning collection', 'NVIDIA', 'https://docs.nvidia.com/learning/physical-ai/', 'Free courses on Isaac Sim, Isaac Lab, digital twins and robot foundation models.', ['Foundations', 'Simulation'], 'Course', 'NVIDIA GPU or cloud'),
  R('Getting started with Isaac Lab', 'NVIDIA', 'https://docs.nvidia.com/learning/physical-ai/getting-started-with-isaac-lab/latest/', 'Train an SO-101 and a Microduck with reinforcement learning.', ['SO-101', 'Microduck', 'Simulation'], 'Course', 'NVIDIA GPU or cloud'),
  R('Microduck robot software', 'Pollen Robotics', 'https://github.com/pollen-robotics/microduck', 'What runs on the real duck: control loop, sensors, tools and documentation.', ['Microduck'], 'Code', 'Nothing to read it'),
  R('Microduck training environments', 'Pollen Robotics', 'https://github.com/pollen-robotics/microduck_rl', 'Teach the duck to walk, sit, kick and roll. Includes the robot model used in this app.', ['Microduck', 'Simulation'], 'Code', 'NVIDIA GPU or cloud'),
  R('Official Microduck policies', 'Pollen Robotics', 'https://huggingface.co/pollen-robotics/microduck-policies', 'The trained networks the duck ships with. Download one and drop it into the playground.', ['Microduck'], 'Model', 'A browser'),
  R('Robotics plugins for Antigravity', 'Google DeepMind', 'https://github.com/google-deepmind/robotics-antigravity-plugin', 'Skills that help a coding agent set up an SO-101, build simulations and move safely.', ['SO-101', 'Agents', 'Simulation'], 'Code', 'A coding agent'),
  R('Control an SO-101 with an AI agent', 'Seeed Studio', 'https://wiki.seeedstudio.com/so_arm101_google_deepmind_plugin_control/', 'From setup to picking up a banana by talking to an agent.', ['SO-101', 'Agents'], 'Guide', 'SO-101 and two cameras'),
  R('MuJoCo documentation', 'Google DeepMind', 'https://mujoco.readthedocs.io/en/stable/overview.html', 'How the physics engine behind this app works.', ['Simulation'], 'Guide', 'Nothing'),
  R('SimReady Assets', 'NVIDIA', 'https://huggingface.co/datasets/nvidia/simready-assets', 'Thousands of 3D objects with real sizes and weights. The Lab in this app uses them.', ['Simulation'], 'Data', 'Nothing'),
  R('MuJoCo Playground', 'Google DeepMind', 'https://playground.mujoco.org/', 'Open environments for training walking and grasping quickly.', ['Simulation'], 'Code', 'GPU or free Colab'),
  R('SmolVLA', 'Hugging Face', 'https://huggingface.co/lerobot/smolvla_base', 'A small open vision-language-action model to fine-tune on your own arm.', ['SO-101', 'Models'], 'Model', 'GPU'),
  R('Isaac GR00T', 'NVIDIA', 'https://github.com/NVIDIA/Isaac-GR00T', 'Open robot foundation model with fine-tuning guides.', ['Models'], 'Model', 'Large GPU or cloud'),
  R('Cosmos', 'NVIDIA', 'https://www.nvidia.com/en-us/ai/cosmos/', 'World models that reason about scenes and generate training video.', ['Models'], 'Model', 'Cloud'),
  R('Gemini Robotics ER', 'Google DeepMind', 'https://aistudio.google.com/docs/robotics-overview', 'A cloud model that finds objects and plans steps from camera images.', ['Models', 'Agents'], 'Model', 'Gemini API key'),
  R('Dream-1', 'Dream Labs', 'https://dreamlabs.ai/research/dream-1/', 'A paid cloud model for two-arm robots. It can also run two SO-101s together.', ['Models'], 'Model', 'Two arms, paid API'),
];
export const TOPICS = ['All', 'SO-101', 'Microduck', 'Foundations', 'Simulation', 'Models', 'Agents'];
export const search = (q) => { const w = q.toLowerCase().split(/\s+/).filter(Boolean); return RESOURCES.filter((r) => { const t = Object.values(r).flat().join(' ').toLowerCase(); return w.every((x) => t.includes(x)); }); };
