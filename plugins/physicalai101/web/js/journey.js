// The story: from "what is physical AI?" to giving a robot goals with your own AI subscription.
// Each step is a question, a few floating pieces and something to do. done(R) looks at what really happened.
/** A phone or tablet: move things with a finger. Everywhere else: with the arrow keys, and the mouse still works too. */
export const TOUCH = !!globalThis.matchMedia?.('(pointer: coarse) and (hover: none)').matches;
const keys = (what) => (TOUCH ? [] : [{ type: 'keys', what }]);
const cameras = () => [{ type: 'camera', camera: 'table' }, { type: 'camera', camera: 'wrist' }];
// How a step is laid out (see Pieces.place): the guide on the left holds the title, ONE instruction and the controls. A hint takes the instruction's place
// when there is something new to do. `tag` makes a note a small name tag beside its part: [right, down] in pixels from the part.
export const MOMENTS = [['meet', 'The robots'], ['motor', 'What moves them'], ['classical', 'Brain 1: Rules'], ['learned', 'Brain 2: Copying'], ['agentic', 'Brain 3: AI']];
const DUCK_VIEW = { from: [0.88, 0.36, -0.1], at: [0.04, 0.12, -0.39] }, MOTOR_VIEW = { from: [0.72, 0.4, 0.33], at: [0.08, 0.13, -0.08] }, LIFT_VIEW = { from: [0.78, 0.4, 0.36], at: [0.09, 0.085, -0.06] }, SIDE_VIEW = { from: [0.3, 0.3, 1.02], at: [0.17, 0.1, 0] };
/** A step further back, so a light that is out of reach is still in the picture. */
export const FAR_VIEW = { from: [0.36, 0.34, 1.24], at: [0.24, 0.1, 0] }, NEAR_VIEW = SIDE_VIEW;

export const STEPS = [
  // ---- the robots ----
  { id: 'wake', of: 'meet', title: 'This is the SO-101.', text: 'It’s a small robot arm you can build at home. ' + (TOUCH ? 'Pull its hand around with your finger.' : 'Move its hand with your arrow keys.'), start: (R) => R.handOver(), pieces: keys('hand'),
    done: (R) => R.flags.pulled && !R.pulling,
    after: 'You just moved a robot arm. It has six joints, the places where it bends or turns. Five of them turned together to move the hand. The sixth opens and closes the fingers.', next: 'Meet Microduck' },
  { id: 'duck', of: 'meet', title: 'This is Microduck.', text: 'It’s a small robot that walks on two legs, so it can fall over. Push it.', view: DUCK_VIEW,
    pieces: [{ type: 'note', duck: 'knee', tag: [150, 30], title: '15 motors', text: 'Five in each leg, four in the neck and head, one in the beak.' }, { type: 'note', duck: 'body', tag: [170, -50], title: 'Balance sensor', text: 'Notices every tilt and turn.' },
      { type: 'buttons', key: 'duck', actions: [{ label: 'Push it', do: 'push' }, { label: 'Switch off balance', do: 'balance' }] }],
    hint: (R) => (!R.flags.pushed || R.flags.fell ? '' : R.duckView.world.sim.policyOn ? 'It took a step and stayed up. Now switch off its balance.' : 'Nothing is keeping it up now. Push it again.'), done: (R) => R.flags.pushed && R.flags.fell,
    after: 'Without balance, it falls. A small program checks the tilt 50 times a second and moves the legs to stay up. You switched that program off, so nothing caught the duck.', next: 'What moves them?' },
  // ---- motors ----
  { id: 'inside', of: 'motor', title: 'What makes it move?', text: 'Slide to the right to pull the arm apart. Look for the black blocks.', pieces: [{ type: 'apart' }], done: (R) => R.flags.apart,
    after: 'The black blocks move the arm. There are six, one for each joint. Next, let’s see what’s inside one.', next: 'Open one up' },
  { id: 'motor', of: 'motor', title: 'This is a DC motor.', text: 'There’s one inside every black block. Connect the battery and watch the yellow pointer.', motor: 'spin', view: MOTOR_VIEW,
    pieces: [{ type: 'note', motor: 'magnet', tag: [10, -130], title: 'Two magnets', text: 'Fixed to the case. They stay still.' }, { type: 'note', motor: 'coil', tag: [-40, 190], title: 'Copper coils', text: 'With electricity, they become magnets too.' }, { type: 'motor' }],
    hint: (R) => (R.flags.forward && !R.flags.backward ? 'The coils are magnets now. Red pushes red away and pulls blue closer, so they spin clockwise. Now turn the battery round.' : ''), done: (R) => R.flags.forward && R.flags.backward,
    after: 'Now it spins the other way. You turned the battery round, so the electricity flows through the coils the other way. Red and blue swap. A robot does the same to move a joint up or down. DC means direct current: the electricity flows one way until you turn the battery round.', next: 'Make it lift something' },
  { id: 'gears', of: 'motor', title: 'Is it strong enough?', text: 'Turn the power on and try to lift the orange weight.', motor: 'lift', view: LIFT_VIEW,
    pieces: [{ type: 'note', motor: 'case', tag: [-60, -110], title: 'Motor', text: 'Fast, but weak.' }, { type: 'gears' }], hint: (R) => R.flags.gearHint || '', done: (R) => R.flags.lifted,
    after: 'Gears made it slower but stronger. With three pairs, the motor turns 27 times to turn the lever once. A real SO-101 joint has more gears: 345 motor turns for one turn of the joint.', next: 'Now make it stop' },
  { id: 'angle', of: 'motor', title: 'Can it stop at 90°?', text: 'Try to stop the lever at the blue mark. You can’t see the angle, you can only run the motor for a set time. Try it twice.', motor: 'servo', view: LIFT_VIEW,
    pieces: [{ type: 'servo' }], hint: (R) => R.flags.servoHint || '', done: (R) => R.flags.returned,
    after: 'Now it can stop by itself. The sensor tells the controller where the lever is. If it’s too low, the controller runs the motor forward. If it’s too far, it runs it backward. At 90°, it stops.', next: 'Put it all together' },
  { id: 'actuator', of: 'motor', title: 'Four parts, one joint.', text: 'You’ve seen these four parts on their own. Now put them in one box.', motor: 'pack', view: LIFT_VIEW,
    pieces: [{ type: 'note', key: 'p1', motor: 'case', tag: [-60, -110], title: '1. Motor', text: 'Makes it turn.' }, { type: 'note', key: 'p2', motor: 'gears', tag: [-10, -130], title: '2. Gears', text: 'Make it stronger.' }, { type: 'note', key: 'p3', motor: 'sensor', tag: [130, -70], title: '3. Sensor', text: 'Reads the angle.' }, { type: 'note', key: 'p4', motor: 'board', tag: [-60, 90], title: '4. Controller', text: 'Drives the motor to the right angle.' }, { type: 'block' }],
    hint: (R) => (R.flags.packed ? 'That’s the black block from the arm. Now ask it for an angle.' : ''), done: (R) => R.flags.asked,
    after: 'You built an actuator. An actuator is any part that makes something move, like a muscle in your arm. This kind is called a servo: you ask for an angle, and it turns there and stays. The SO-101 has six, one for each joint. Now it needs a brain to tell them what to do.', next: 'Give it a brain' },
  // ---- classical ----
  { id: 'byhand', of: 'classical', title: 'Reach the red cube.', text: 'Move the hand into the blue light, just above the red cube. ' + (TOUCH ? 'Hold the buttons below.' : 'Use your arrow keys.'), view: SIDE_VIEW, start: (R) => R.byHand(), pieces: [{ type: 'byhand' }], done: (R) => R.flags.there,
    after: (R) => { const [a, b] = [1, 2].map((i) => Math.round(R.arm.sim.target[i] * 57.2958)); return `Tricky, wasn’t it? You can’t tell a motor “go to the cube”. You can only tell it how far to turn. Here that’s ${a}° for the shoulder and ${b}° for the elbow. Finding those two numbers by hand is slow. A computer can do it for you.`; }, next: 'Let the computer do it' },
  { id: 'reach', of: 'classical', title: 'Now just move the cube.', text: (TOUCH ? 'Drag the red cube around the table with your finger.' : 'Move the red cube with your arrow keys.') + ' The hand stays above it. Watch the angles.', ball: true, start: (R) => R.follow(), pieces: [...keys('cube'), { type: 'reach' }], done: (R) => R.flags.ball > 0.14,
    after: 'The computer did the hard part. You only moved the cube. Each time, it worked out how far every joint should bend.', next: 'How does it know?' },
  { id: 'how', of: 'classical', title: 'How does it know?', text: 'It uses a game you already know. The yellow button takes you through it.', view: SIDE_VIEW, start: (R) => R.byHand(), pieces: [{ type: 'solver' }],
 done: (R) => R.flags.opened && R.flags.solved,
    after: 'That’s called inverse kinematics, or IK for short. You give it a place, and it finds how far to bend each joint. “Inverse” just means backwards: it starts from where the hand should end up.', next: 'Pick something up' },
  { id: 'recipe', of: 'classical', title: 'Follow the recipe.', text: 'A person wrote these four steps. For each one, IK works out how far to bend. Run it.', start: (R) => R.recipeTable(), pieces: [{ type: 'recipe' }],
    hint: (R) => (!R.flags.recipeWorked || R.flags.recipeMissed ? '' : R.flags.redMoved ? 'The cube is in a new place. Run the same steps again.' : 'It worked. Now move the red cube.'), done: (R) => R.flags.recipeMissed,
    after: 'It missed the cube. You moved the cube, but the arm went to the old spot. It only follows the steps it was given. It never looks.', next: 'What did I just run?' },
  { id: 'classic', of: 'classical', title: 'Now build it yourself.', text: 'That recipe was four ideas put together. Add them one at a time with the yellow button.', start: (R) => R.planTable(),
    pieces: [{ type: 'classic' }], done: (R) => R.flags.ran,
    after: 'That’s the first kind of brain: it follows rules. This is called classical robotics. A person writes the steps, IK finds the bends and the motors follow. It’s fast and exact. But it’s like cooking from a recipe with your eyes closed: if someone moves the salt, it goes wrong.', next: 'Try a second brain' },
  // ---- learned ----
  { id: 'eyes', of: 'learned', title: 'Give it eyes.', text: 'The second kind of brain can look. The robot now has two cameras. ' + (TOUCH ? 'Drag the red cube' : 'Move the red cube with your arrow keys') + ' and watch it move in both pictures.', start: (R) => R.arm.reset(), pieces: [...cameras(), ...keys('cube')], done: (R) => R.flags.redMoved,
    after: 'Now it can see the cube move. But it still has to decide what to do. Try making those decisions yourself.', next: 'Be the brain' },
  { id: 'policy', of: 'learned', title: 'You’re the brain.', text: 'Look at the pictures and use the buttons in the right order to lift the red cube.', start: (R) => R.fresh(),
    pieces: [...cameras(), { type: 'buttons', key: 'moves', actions: [{ label: 'Go above red', do: 'above' }, { label: 'Open and lower', do: 'lower' }, { label: 'Close fingers', do: 'close' }, { label: 'Lift', do: 'lift' }] }], done: (R) => R.flags.byHand,
    after: 'You made the decisions. You looked, then chose the next move, again and again. In a robot, the part that does this is called a policy. Next, see how a robot can learn one.', next: 'How does it learn?' },
  { id: 'amount', of: 'learned', title: 'It learns by copying.', text: 'In the video, a person is steering a real SO-101 to show it the job. The cameras and the six joint angles are recorded each time.',
    pieces: [{ type: 'clip' }, { type: 'buttons', key: 'demo', title: 'Our model learned the same way', text: 'It learned from 1,994 recordings made on this screen. A program did the steering, not a person.', actions: [{ label: 'Record one here', do: 'demo' }] }, { type: 'choice', later: true, question: 'Why does the brick start in a new place?', options: [{ label: 'So the robot has to look for it', why: 'Yes. If it never moved, the robot could just repeat one path. Learning by copying recordings is called behavioural cloning.' }, { label: 'To make it move faster', why: 'Not quite. Remember what happened to the recipe when you moved the cube.' }], answer: 0 }], done: (R) => R.flags.amount, next: 'Try the model' },
  { id: 'run', of: 'learned', title: 'Tell it what to do.', text: 'This AI model learned from those recordings. Type “pick up the red cube”.', robot: true, pieces: [{ type: 'flow' }],
    hint: (R) => { if (R.pilot?.on) return 'Watch the arm. The model looks at the pictures and decides each move.'; const c = R.flags.colors; return !c ? '' : c.size === 1 ? 'Now ask for a different colour.' : [...c].map(([k, v]) => `${k}: ${v}`).join(' · '); }, done: (R) => R.flags.colors?.size >= 2,
    after: 'It chose those moves itself. Nobody wrote the steps this time. The model looked at the pictures, read your sentence and decided how to move.', next: 'What did I just run?' },
  { id: 'model', of: 'learned', title: 'You ran a VLA model.', robot: true, text: 'VLA is short for vision-language-action. It takes in pictures and words, and gives out movement. The yellow button shows you how.', start: (R) => R.openModel(),
    pieces: [{ type: 'inside' }], done: (R) => R.flags.opened,
    after: 'That’s all four parts. Ours is very small: it has 3.3 million numbers inside and only knows this table. SmolVLA, a model people use on real arms, has 450 million.', next: 'Try a third brain' },
  // ---- agentic ----
  { id: 'agent', of: 'agentic', title: 'Give it a goal.', text: 'The third kind of brain is an AI like Claude or ChatGPT. It gets a goal, looks at the table and decides the steps by itself.', agent: true, start: (R) => R.arm.reset(), pieces: [{ type: 'agent' }], done: (R) => R.flags.agentDone,
    after: 'The AI worked out the steps. It only got the goal. It looked at the table, moved the cubes one at a time and checked the result. An AI that plans and acts like this is called an agent.', next: 'Let your AI drive', to: '#/lab' },
];
