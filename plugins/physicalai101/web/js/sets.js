// What each place is for. Every place has its own ground, its own solid things, and a few goals to give to an AI.
// things: [object, x, y, turn] in metres. The arm stands at 0,0 and reaches about 17 to 30 cm.
// A goal is only words. Nothing here says how to do it; the person's own AI plans the moves.
const CONE = 'construction_trafficCone_doubleBand_b01', BOX = 'box_cardboard_d01', BIG = 'box_cardboard_c01', PAIL_Y = 'pail_plastic_yellow_a02', PAIL_G = 'pail_plastic_green_a02', TRAY = 'dishware_plastic_tray_a01', BOWL = 'kitchenware_bowl_q01', SOAP = 'cleaning_barSoap_a01', CANDLE = 'lighting_candles_tea_a01', WOOD = 'primitives_block_wood_a01', MUG = 'dishware_mug_a01', CAN = 'food_beverage_can_b01';
const block = (c) => `primitives_block_${c}_a01`;

/** On open ground the duck starts on the other side of the arm, so nothing hides it. */
export const GROUND_HOME = { x: -0.28, y: 0.3, yaw: 0 };
export const SETS = {
  brown_photostudio_02: { things: [['food_produce_strawberry_a01', 0.27, 0.075, 0.4], ['food_produce_mushroom_a01', 0.2, 0.12, 0.3], [BOWL, 0.25, -0.05, 0], [MUG, 0.45, 0.33, 0.5], [MUG, 0.62, -0.14, 0.2]], goals: [
    { who: 'arm', title: 'Clear up breakfast', text: 'Put the strawberry and the mushroom in the bowl.' },
    { who: 'duck', title: 'Walk round the mugs', text: 'Walk the duck to the other side of the worktop without knocking over a mug.' }] },
  aerodynamics_workshop: { things: [['power_battery_9v_a01', 0.22, 0.13, 0], ['stationery_marker_large_a01', 0.27, 0.05, 1.2], [TRAY, 0.3, -0.16, 0], [WOOD, 0.62, 0.5, 0.4], [WOOD, 0.95, 0.15, 1.5], [BOX, 1.35, 0.8, 0.3]], goals: [
    { who: 'arm', title: 'Tidy the workshop', text: 'Put the battery and the marker side by side in the tray.' },
    { who: 'duck', title: 'Cross the workshop', text: 'Walk the duck past the wood and the box and back, without touching them.' }] },
  comfy_cafe: { things: [['food_prepared_donut_d01', 0.24, 0.1, 0], ['food_produce_strawberry_a01', 0.27, 0, 0.4], [BOWL, 0.24, -0.13, 0], [MUG, 0.45, 0.33, 0.4], [CAN, 0.6, -0.12, 0]], goals: [
    { who: 'arm', title: 'Clear the café table', text: 'Put the strawberry and the donut in the bowl. If one can’t be picked up, tell me why.' },
    { who: 'duck', title: 'Waiter duck', text: 'Walk the duck between the mug and the can and back, without a spill.' }] },
  photo_studio_loft_hall: { things: [['food_egg_chicken_a01', 0.21, 0.1, 0.2], ['cleaning_sponge_b01', 0.25, -0.03, 0.2], [CONE, 0.55, 0.55, 0], [CONE, 0.55, 0.1, 0], [CONE, 1.05, 0.55, 0], [CONE, 1.05, 0.1, 0]], goals: [
    { who: 'arm', title: 'Egg on a sponge', text: 'Put the egg on the sponge, so it won’t roll away.' },
    { who: 'duck', title: 'Down the runway', text: 'Walk the duck between the two rows of cones, turn round and come back.' }] },
  neon_photostudio: { things: [[block('red'), 0.22, 0.12, 0.2], [block('blue'), 0.27, 0.03, 0], [block('yellow'), 0.21, -0.08, 0.5]], goals: [
    { who: 'arm', title: 'Build a tower', text: 'Stack the red, blue and yellow blocks.' },
    { who: 'duck', title: 'Moonwalk', text: 'Make the duck moonwalk, then give it its own brain back.' }] },
  machine_shop_02: { things: [['power_battery_9v_a01', 0.22, 0.13, 0], [CANDLE, 0.27, 0.06, 0], [TRAY, 0.3, -0.16, 0], [WOOD, 0.75, 0.35, 0.3], [CONE, 0.6, -0.4, 0], [CONE, 1.1, 0.05, 0]], goals: [
    { who: 'arm', title: 'Sort the small parts', text: 'Put the battery and the candle side by side in the tray.' },
    { who: 'duck', title: 'Inspection round', text: 'Send the duck to look behind the wood and both cones, without touching anything.' }] },
  empty_warehouse_01: { things: [[block('red'), 0.22, 0.12, 0.3], [block('green'), 0.27, 0.04, 0], [TRAY, 0.3, -0.16, 0], [BOX, 0.75, 0.35, 0.4], [BIG, 1.35, 0.1, 0.1], [BOX, 0.7, -0.45, 1.2], [BOX, 1.3, 0.8, 0.8], [CONE, 0.45, 0.75, 0]], goals: [
    { who: 'arm', title: 'Pack an order', text: 'Put the red and the green block side by side in the tray.' },
    { who: 'duck', title: 'Patrol the boxes', text: 'Walk the duck round all the boxes, without touching one.' }] },
  hospital_room: { things: [[SOAP, 0.21, 0.13, 0.3], ['stationery_marker_large_a01', 0.27, 0.05, 1.2], [TRAY, 0.3, -0.16, 0], [MUG, 0.6, 0.2, 0.4]], goals: [
    { who: 'arm', title: 'Set out the tray', text: 'Put the soap and the pen side by side in the tray.' },
    { who: 'duck', title: 'Mind the mug', text: 'Walk the duck round the mug and back, without touching it.' }] },
  symmetrical_garden_02: { things: [['food_produce_tomato_g01', 0.2, 0.045, 0], ['food_produce_mushroom_a01', 0.285, 0.04, 0.4], ['food_produce_strawberry_a01', 0.72, 0.12, 0.3], [BOWL, 0.25, -0.09, 0], [PAIL_G, 0.7, 0.45, 0], [PAIL_Y, 1.05, 0, 0], [WOOD, 0.6, -0.4, 0.7]], goals: [
    { who: 'both', title: 'The fallen strawberry', text: 'The arm can’t reach the strawberry. Let the duck bring it over, then put it in the bowl.' },
    { who: 'arm', title: 'Bring in the harvest', text: 'Put the mushroom and the tomato in the bowl.' },
    { who: 'duck', title: 'A walk in the garden', text: 'Walk the duck round both pails and back to the arm.' }] },
  spiaggia_di_mondello: { things: [['grocery_walnut_dried_a01', 0.22, 0.13, 0], ['stationery_marker_large_a01', 0.26, 0.06, 1.3], [TRAY, 0.3, -0.16, 0], [PAIL_Y, 0.8, 0.5, 0], [PAIL_G, 1.05, 0.05, 0], ['misc_ball_baseball_a01', 0.55, 0.15, 0]], goals: [
    { who: 'arm', title: 'Clean the beach', text: 'Someone left a walnut and a pen behind. Put both in the tray.' },
    { who: 'duck', title: 'Kick the ball', text: 'Let the duck kick the baseball. How far did it go?' }] },
  shanghai_bund: { things: [['misc_golfBall_a01', 0.25, -0.02, 0], [CONE, 0.42, 0.35, 0], [CONE, 0.98, 0.35, 0], [CONE, 1.54, 0.35, 0]], goals: [
    { who: 'duck', title: 'Slalom', text: 'Walk the duck in and out of the three cones, without touching one.' },
    { who: 'both', title: 'Pass and kick', text: 'Let the arm put the golf ball down in front of the duck, then let the duck kick it.' }] },
  moon_lab: { things: [['grocery_walnut_dried_a01', 0.22, 0.12, 0], ['toy_marble_a01', 0.27, 0.05, 0], [TRAY, 0.3, -0.16, 0], [CONE, 0.7, 0.3, 0], [CONE, 1.1, -0.1, 0], ['misc_ball_baseball_a01', 0.55, -0.35, 0]], goals: [
    { who: 'arm', title: 'Collect samples', text: 'Put the walnut and the marble side by side in the tray. They stand in for Moon rocks.' },
    { who: 'duck', title: 'Walk on the Moon', text: 'The duck learned to walk on Earth. Test if it can still walk here.' }] },
};
/** Places without a setup of their own get this one. */
export const OPEN_GROUND = { things: [[block('red'), 0.2, 0.05, 0.3], [block('yellow'), 0.28, 0.05, 0], [BOWL, 0.25, -0.1, 0], ['food_produce_strawberry_a01', 0.5, 0.15, 0.4], [CONE, 0.6, 0.45, 0], [CONE, 1.05, 0.1, 0], [BOX, 0.75, -0.35, 0.5]], goals: [
  { who: 'both', title: 'Fetch the strawberry', text: 'The arm can’t reach the strawberry. Let the duck bring it over, then put it in the bowl.' },
  { who: 'arm', title: 'Pick up the blocks', text: 'Put the red block in the bowl.' },
  { who: 'duck', title: 'Look around', text: 'Walk the duck round the cones and the box, without touching them.' }] };
export const setFor = (id) => SETS[id] || OPEN_GROUND;
