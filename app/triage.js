// "Not sure where to start today?" For someone coming back after onboarding who doesn't know
// what to do with today: two taps (how today feels, how much time there is) give one of Skaiy's
// focus areas, one small first step, and a tool if one fits. Kept free of the DOM so it can be tested.

export const FEELINGS = [
  { id: 'empty', label: 'Running on empty', coach: 'recovery', why: 'When you’re this tired, steadying yourself comes before any decisions about work.' },
  { id: 'stuck', label: 'I know what to do but can’t make myself start', coach: 'action', why: 'This is resistance, not laziness. Skaiy can help you find the smallest way in.' },
  { id: 'heavy', label: 'Something feels heavy, or I’m dreading it', coach: 'charge', why: 'A step that feels charged gets easier once the feeling has some room.' },
  { id: 'scattered', label: 'My head is full and I can’t pick', coach: 'exec', why: 'With too much in your head, the first job is getting it out and choosing one thing.' },
  { id: 'harsh', label: 'I’m being hard on myself', coach: 'cbt', why: 'Skaiy can help you look at those thoughts and find a kinder, truer way to see things.' },
  { id: 'lost', label: 'I don’t know which direction to go', coach: 'clarity', tool: 'compass', why: 'When the direction is unclear, working it out comes before doing more.' },
  { id: 'ready', label: 'I’m fine, I just need a plan for today', coach: 'career', tool: 'planner', why: 'A clear plan for today, sized to the time you have.' }
]

export const TIMES = [
  { id: 'short', label: '15 minutes' },
  { id: 'hour', label: 'About an hour' },
  { id: 'more', label: 'A few hours' }
]

const STEPS = {
  empty: { short: 'Get outside for ten minutes, then write down one thing that would make today a little easier.', hour: 'Rest first. Then spend 15 minutes on one easy, small task, and stop there.', more: 'Rest first, really. Then pick one easy task, and stop when it’s done.' },
  stuck: { short: 'Pick the task you’ve been avoiding and do just the first two minutes of it.', hour: 'Pick the task you’ve been avoiding, set a 25-minute timer, and start with the easiest part.', more: 'Two 25-minute blocks on the task you’ve been avoiding, with a proper break between.' },
  heavy: { short: 'Write down what you’re dreading, in one sentence, and how big it feels out of 10.', hour: 'Talk it through with Skaiy for 15 minutes, then take one small step toward it.', more: 'Talk it through with Skaiy, then take the first real step while the feeling is lighter.' },
  scattered: { short: 'Write everything in your head into one list, then circle one thing.', hour: 'Brain-dump into the planner, choose one thing, and give it 30 minutes.', more: 'Brain-dump into the planner, choose your top three for the day, and put times on them.' },
  harsh: { short: 'Write down the harshest thing you’ve told yourself today, then what a friend would say instead.', hour: 'Work through that thought with Skaiy, then do one thing that would help.', more: 'Work through it with Skaiy, then pick one useful thing and give it an hour.' },
  lost: { short: 'Open the Compass and do the step you’re up to, or start with your values.', hour: 'Spend an hour in the Compass: get through one or two steps.', more: 'Work through the Compass with Skaiy beside you, as far as you can get.' },
  ready: { short: 'Pick the one task that matters most today and do the first bit.', hour: 'Plan today with Skaiy, then do the first task on the list.', more: 'Plan today with Skaiy: three tasks, with times, then start the first.' }
}

// The suggestion: which focus, why, one first step, the tool to open (if any), and the
// message to open Skaiy with. `programTask` is this week's next unticked program step, if any.
export function suggestStart(feel, time, { programTask = '' } = {}) {
  const f = FEELINGS.find(x => x.id === feel)
  const t = TIMES.find(x => x.id === time)
  if (!f || !t) return null
  const step = STEPS[f.id][t.id]
  return {
    coach: f.coach,
    tool: f.tool || null,
    why: f.why,
    step,
    programTask: f.id === 'ready' || f.id === 'stuck' ? programTask : '',
    message: `I’m not sure where to start today. How I’m feeling: ${f.label.toLowerCase()}. Time I have: ${t.label.toLowerCase()}.${programTask && (f.id === 'ready' || f.id === 'stuck') ? ` This week’s next step in my program is “${programTask}”.` : ''} Can you help me pick one small thing to start with?`
  }
}
