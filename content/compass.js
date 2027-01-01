// The Compass in two halves. An email (or a free chat) opens steps 1 to 5: who you are and what you
// need. Steps 6 to 10 turn that into a direction, and come with membership, as does the Career
// Direction Report. On Do With Life they can also be bought on their own, once (WHOLE). One place,
// shared by the app, the server, the pages and the emails, so what we say is free is what opens.
// The step names themselves are in app/compass.js.
export const FREE_STEPS = 5

// What each member step gives them, for the screen shown after step 5.
export const NEXT_STEPS = [
  ['Mix ideas', 'See what your strengths could add up to'],
  ['Choose', 'Sort your ideas and pick one to go after'],
  ['Plan', 'Sketch the path from here to there'],
  ['First steps', 'Three things to do in the next two weeks'],
  ['Calendar', 'Give each one a day and a time']
]

// The whole Compass for one small payment: steps 6 to 10 and the report, with no membership. Counted
// as a pass (lib/newpage-passes.js). `price` is in dollars, and is the only place to change it.
export const WHOLE = { price: 1, days: 30, reports: 3, name: 'The whole Compass: all ten steps and your Career Direction Report',
  points: ['Steps 6 to 10: mix ideas, choose one, plan it and pick three first steps', 'Your Career Direction Report, to keep', '30 days to finish'] }
// Where people book the free 15-minute call. The button stays hidden until there is a link here.
export const CALL_URL = ''

export const MEMBERS_ONLY = 'That part of the Compass comes with membership. It’s free for 7 days, then $25 a month.'
