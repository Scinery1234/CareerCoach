// The ad page for the four-week program (program.dowithlife.com/start): what each ad promised, and
// what the four weeks look like for each answer. The weeks are the program's own (content/plans.js for
// the titles, content/program-content.js for what people have at the end); tests/program-start.test.js
// checks they still match.
export const PATHS = {
  explore: { tab: 'I don’t know what I want', weeks: [
    ['Know yourself', 'Your top five values, in order, and a map of what you’re good at'],
    ['Generate options', 'At least ten career ideas, scored, and your top two'],
    ['Bring it together', 'Your Career Direction Report, and three small tests in your calendar'],
    ['Test, choose and plan', 'A direction chosen for now, and a plan to get there'] ] },
  launch: { tab: 'I’m torn between options', weeks: [
    ['Confirm your direction', 'Your direction in one line, with two alternatives'],
    ['Test it in the real world', 'Two conversations with people who do the work'],
    ['Weigh it up and decide', 'Your options scored against your values, and a decision for the next three months'],
    ['Plan the move and take the first step', 'Your first three steps in your calendar, with dates'] ] },
  unstick: { tab: 'I know, but I can’t start', weeks: [
    ['Find what’s in the way', 'One career task you’ve been putting off, finished'],
    ['Find your reason', 'A goal that fits what matters to you'],
    ['Make it small and keep the streak', 'Three to five milestones, and three time blocks done'],
    ['Finish something you can see', 'One visible thing finished, and a plan for the next 30 days'] ] },
  recharge: { tab: 'I’m worn out', weeks: [
    ['Steady', 'One small daily reset, kept for seven days'],
    ['Lighten the load', 'Everything on your mind written down, and one thing dropped or handed over'],
    ['A gentle look ahead', 'A list of what you’d like more of'],
    ['Check in and make a gentle map', 'Your values and North Star on one page, and a next step that fits your energy'] ] }
}

// ?v= on the ad's link. The headline carries on from the ad, and the matching path opens first.
export const ADS = {
  direction: { h: ['Not sure what’s next?', 'Choose a direction in four weeks.'], path: 'explore' },
  paths: { h: ['Stay, or try something new?', 'Decide in four weeks.'], path: 'launch' },
  life: { h: ['What should you do with your life?', 'Start with four weeks.'], path: 'explore' },
  start: { h: ['You know you need a change.', 'Get moving in four weeks.'], path: 'unstick' }
}
export const DEFAULT = { h: ['Not sure what’s next?', 'Choose a direction in four weeks.'], path: 'explore' }
export const adOf = v => (Object.hasOwn(ADS, v || '') ? ADS[v] : DEFAULT)
