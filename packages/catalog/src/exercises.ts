import type { CatalogExercise, ExerciseIcon, Pattern } from "@thalifit/core";
import type { Experience, Limitation, WorkoutSetting } from "@thalifit/core";

function x(
  slug: string,
  name: string,
  pattern: Pattern,
  settings: WorkoutSetting[],
  level: Experience,
  icon: ExerciseIcon,
  cue: string,
  o: { hi?: string; avoid?: Limitation[]; timed?: string } = {},
): CatalogExercise {
  return { slug, name, nameHi: o.hi, pattern, settings, level, icon, cue, avoidFor: o.avoid ?? [], timed: o.timed };
}

const GH: WorkoutSetting[] = ["gym", "home"];
const G: WorkoutSetting[] = ["gym"];

/** Exercise library with safe defaults and Indian-home-friendly alternatives. */
export const EXERCISES: CatalogExercise[] = [
  // Squat / quads
  x("goblet_squat", "Goblet Squat", "squat", GH, "beginner", "squat", "Chest up, sit between your heels", { hi: "गॉब्लेट स्क्वाट", avoid: ["knee"] }),
  x("bodyweight_squat", "Bodyweight Squat", "squat", GH, "beginner", "squat", "Knees track over toes, full foot on floor", { hi: "स्क्वाट", avoid: ["knee"] }),
  x("box_squat", "Box / Chair Squat", "squat", GH, "beginner", "squat", "Sit back to a chair and stand tall — knee friendly", { hi: "कुर्सी स्क्वाट" }),
  x("barbell_back_squat", "Barbell Back Squat", "squat", G, "intermediate", "squat", "Brace core, controlled depth", { avoid: ["knee", "lower_back"] }),
  x("leg_press", "Leg Press", "quad", G, "beginner", "squat", "Do not lock knees at the top"),
  x("leg_extension", "Leg Extension", "quad", G, "beginner", "squat", "Slow 3-second lowering", { avoid: ["knee"] }),
  x("wall_sit", "Wall Sit", "quad", GH, "beginner", "squat", "Thighs parallel, back flat on wall", { timed: "30-45 sec", avoid: ["knee"] }),
  x("step_up", "Step-Ups (stairs / bench)", "quad", GH, "beginner", "squat", "Drive through the front heel", { hi: "स्टेप-अप", avoid: ["knee"] }),
  // Hinge / hamstrings / glutes
  x("db_rdl", "Dumbbell Romanian Deadlift", "hinge", GH, "beginner", "deadlift", "Hinge at hips, soft knees, flat back", { avoid: ["lower_back"] }),
  x("barbell_deadlift", "Barbell Deadlift", "hinge", G, "intermediate", "deadlift", "Bar close to shins, neutral spine", { avoid: ["lower_back"] }),
  x("single_leg_rdl", "Single-leg RDL (bodyweight)", "hinge", GH, "beginner", "deadlift", "Reach long, hips square"),
  x("hip_hinge_band", "Band Good Morning", "hinge", GH, "beginner", "deadlift", "Push hips back, squeeze glutes to stand"),
  x("seated_leg_curl", "Seated Leg Curl", "hamstring", G, "beginner", "deadlift", "Squeeze hamstrings at the bottom"),
  x("lying_leg_curl", "Lying Leg Curl", "hamstring", G, "beginner", "deadlift", "Keep hips pressed down"),
  x("towel_slider_curl", "Towel Hamstring Curl (floor)", "hamstring", ["home"], "intermediate", "deadlift", "Hips high, slide heels in slowly"),
  x("glute_bridge", "Glute Bridge", "glute", GH, "beginner", "deadlift", "Pause 2 sec at the top", { hi: "ग्लूट ब्रिज" }),
  x("hip_thrust", "Barbell Hip Thrust", "glute", G, "intermediate", "deadlift", "Chin tucked, ribs down"),
  x("donkey_kick", "Donkey Kicks", "glute", GH, "beginner", "deadlift", "Do not arch the lower back"),
  x("cable_kickback", "Cable Glute Kickback", "glute", G, "beginner", "deadlift", "Slow and controlled"),
  // Lunge
  x("reverse_lunge", "Reverse Lunge", "lunge", GH, "beginner", "squat", "Step back, front knee over ankle", { avoid: ["knee"] }),
  x("walking_lunge_db", "Dumbbell Walking Lunges", "lunge", GH, "intermediate", "squat", "Long stride, upright torso", { avoid: ["knee"] }),
  x("bulgarian_split_squat", "Bulgarian Split Squat", "lunge", GH, "intermediate", "squat", "Rear foot on bench, control the descent", { avoid: ["knee"] }),
  x("split_squat_supported", "Supported Split Squat", "lunge", GH, "beginner", "squat", "Hold a wall for balance, short range if needed"),
  // Calves
  x("standing_calf_raise", "Standing Calf Raise", "calves", GH, "beginner", "deadlift", "Pause 1 sec at the top"),
  x("seated_calf_raise", "Seated Calf Raise", "calves", G, "beginner", "deadlift", "Full stretch at the bottom"),
  // Horizontal push
  x("flat_db_press", "Flat Dumbbell Bench Press", "h_push", G, "beginner", "press", "Shoulder blades pinned back"),
  x("barbell_bench", "Barbell Bench Press", "h_push", G, "intermediate", "press", "Feet planted, bar to mid-chest", { avoid: ["shoulder"] }),
  x("machine_chest_press", "Machine Chest Press", "h_push", G, "beginner", "press", "Elbows ~45° from body"),
  x("push_up", "Push-Ups", "h_push", GH, "beginner", "press", "Body in a straight line; use knees to regress", { hi: "पुश-अप" }),
  // Incline push
  x("incline_db_press", "Incline Dumbbell Press", "incline_push", G, "beginner", "press", "Upper-chest focus, 30° bench"),
  x("incline_push_up", "Incline Push-Ups (hands on table)", "incline_push", GH, "beginner", "press", "Lower chest to the edge, elbows tucked"),
  x("decline_push_up", "Feet-elevated Push-Ups", "incline_push", GH, "intermediate", "press", "Core tight, no sagging hips", { avoid: ["shoulder"] }),
  // Vertical push
  x("seated_db_shoulder_press", "Seated Dumbbell Shoulder Press", "v_push", GH, "beginner", "shoulder", "No lower-back arch", { avoid: ["shoulder"] }),
  x("machine_shoulder_press", "Machine Shoulder Press", "v_push", G, "beginner", "shoulder", "Press in line with ears", { avoid: ["shoulder"] }),
  x("pike_push_up", "Pike Push-Ups", "v_push", ["home"], "intermediate", "shoulder", "Hips high, head between hands", { avoid: ["shoulder"] }),
  x("landmine_press", "Landmine Press", "v_push", G, "intermediate", "shoulder", "Shoulder-friendly pressing angle"),
  // Horizontal pull
  x("seated_cable_row", "Seated Cable Row", "h_pull", G, "beginner", "pull", "Squeeze shoulder blades together"),
  x("one_arm_db_row", "One-arm Dumbbell Row", "h_pull", GH, "beginner", "pull", "Pull elbow toward hip", { hi: "डम्बल रो" }),
  x("band_row", "Resistance Band Row", "h_pull", GH, "beginner", "pull", "Tall chest, slow return"),
  x("inverted_row", "Inverted Row (under a sturdy table)", "h_pull", ["home"], "intermediate", "pull", "Body straight, pull chest to edge"),
  // Vertical pull
  x("lat_pulldown", "Lat Pulldown", "v_pull", G, "beginner", "pull", "Pull to upper chest, no swinging"),
  x("assisted_pull_up", "Assisted Pull-Up", "v_pull", G, "beginner", "pull", "Full hang to chin over bar"),
  x("pull_up", "Pull-Up", "v_pull", GH, "advanced", "pull", "Dead hang start, controlled lowering"),
  x("band_pulldown", "Band Lat Pulldown (door anchor)", "v_pull", ["home"], "beginner", "pull", "Elbows drive down to ribs"),
  // Shoulders / arms
  x("db_lateral_raise", "Dumbbell Lateral Raise", "lateral", GH, "beginner", "shoulder", "Lead with elbows, stop at shoulder height"),
  x("cable_lateral_raise", "Cable Lateral Raise", "lateral", G, "intermediate", "shoulder", "Constant tension, slow tempo"),
  x("bottle_lateral_raise", "Water-bottle Lateral Raise", "lateral", ["home"], "beginner", "shoulder", "Use 1–2 L bottles, high reps"),
  x("face_pull", "Cable Face Pull", "rear_delt", G, "beginner", "pull", "Pull to forehead, thumbs back — great for posture"),
  x("band_pull_apart", "Band Pull-Apart", "rear_delt", GH, "beginner", "pull", "Arms straight, squeeze upper back"),
  x("reverse_fly_db", "Dumbbell Reverse Fly", "rear_delt", GH, "beginner", "pull", "Hinge forward, small weights"),
  x("db_curl", "Dumbbell Bicep Curl", "biceps", GH, "beginner", "arms", "No swinging the torso"),
  x("hammer_curl", "Hammer Curl", "biceps", GH, "beginner", "arms", "Neutral grip, elbows pinned"),
  x("cable_curl", "Cable Curl", "biceps", G, "beginner", "arms", "Squeeze at the top"),
  x("rope_pushdown", "Tricep Rope Pushdown", "triceps", G, "beginner", "arms", "Elbows locked to sides"),
  x("overhead_db_extension", "Overhead Dumbbell Extension", "triceps", GH, "beginner", "arms", "Elbows point forward", { avoid: ["shoulder"] }),
  x("bench_dip", "Bench / Chair Dips", "triceps", GH, "beginner", "arms", "Shoulders down, short range", { avoid: ["shoulder"] }),
  x("diamond_push_up", "Diamond Push-Ups", "triceps", GH, "intermediate", "arms", "Hands close, elbows tucked"),
  // Core
  x("forearm_plank", "Forearm Plank", "core", GH, "beginner", "core", "Tighten belly & glutes", { hi: "प्लैंक", timed: "30-60 sec" }),
  x("side_plank", "Side Plank", "core", GH, "beginner", "core", "Hips stacked and lifted", { timed: "20-40 sec / side" }),
  x("dead_bug", "Dead Bug", "core", GH, "beginner", "core", "Lower back stays on the floor"),
  x("bird_dog", "Bird Dog", "core", GH, "beginner", "core", "Back-friendly: reach long, no rotation"),
  x("hanging_knee_raise", "Hanging Knee Raise", "core", G, "intermediate", "core", "No swinging"),
  x("cable_crunch", "Cable Crunch", "core", G, "intermediate", "core", "Round the spine, exhale fully", { avoid: ["lower_back"] }),
  x("bicycle_crunch", "Bicycle Crunch", "core", GH, "beginner", "core", "Slow and controlled", { avoid: ["lower_back"] }),
  x("mountain_climber", "Mountain Climbers", "core", GH, "intermediate", "core", "Hips level, quick feet", { timed: "30 sec", avoid: ["knee", "shoulder"] }),
  // Cardio
  x("incline_treadmill_walk", "Incline Treadmill Walk", "cardio", G, "beginner", "cardio", "Incline 6–10%, conversational pace"),
  x("brisk_walk", "Brisk Walk (outdoor / indoor)", "cardio", GH, "beginner", "cardio", "Aim for 100+ steps/min; great after meals", { hi: "तेज़ चलना" }),
  x("stationary_cycle", "Stationary Cycling", "cardio", G, "beginner", "cardio", "Low-impact, knee friendly"),
  x("elliptical", "Elliptical Trainer", "cardio", G, "beginner", "cardio", "Steady moderate effort"),
  x("skipping", "Skipping Rope", "cardio", GH, "intermediate", "cardio", "Light on the balls of the feet", { avoid: ["knee"] }),
  x("stair_climb", "Stair Climbing", "cardio", ["home"], "intermediate", "cardio", "Use the railing, steady pace", { avoid: ["knee"] }),
  x("dance_cardio", "Dance / Zumba / Bhangra Cardio", "cardio", ["home"], "beginner", "cardio", "Keep moving, have fun"),
  // Mobility & yoga
  x("full_body_stretch", "Full-body Stretching", "mobility", GH, "beginner", "yoga", "Hold each stretch 30 sec", { timed: "10 min" }),
  x("hip_openers", "Hip Openers (malasana, butterfly)", "mobility", GH, "beginner", "yoga", "Breathe slowly into each pose", { timed: "10 min" }),
  x("anulom_vilom", "Pranayama (anulom vilom)", "mobility", GH, "beginner", "yoga", "Alternate nostril breathing, relaxed", { hi: "अनुलोम विलोम", timed: "10 min" }),
  x("cat_cow", "Cat-Cow & Thread the Needle", "mobility", GH, "beginner", "yoga", "Spine mobility, move with breath", { timed: "5 min" }),
  x("surya_namaskar", "Surya Namaskar", "yoga", GH, "beginner", "yoga", "12 rounds at a steady pace", { hi: "सूर्य नमस्कार", timed: "12 rounds" }),
  x("yoga_standing_flow", "Standing Yoga Flow (trikonasana, virabhadrasana)", "yoga", GH, "beginner", "yoga", "Hold each pose 5 breaths", { timed: "20 min" }),
  x("yoga_core_flow", "Yoga Core Flow (naukasana, setu bandha)", "yoga", GH, "beginner", "yoga", "Steady breath, no strain", { timed: "15 min", avoid: ["lower_back"] }),
  x("yoga_gentle_flow", "Gentle Yoga (vajrasana, bhujangasana, balasana)", "yoga", GH, "beginner", "yoga", "Back-friendly, slow transitions", { timed: "20 min" }),
];
