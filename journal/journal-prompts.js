/* journal-prompts.js · Catching Days Journal · sparks and templates
   Prompts are one line each, kind and specific, and shuffled across themes so
   consecutive days feel different. Ids are stable: the app remembers which
   ones you've answered, so never renumber, only add. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JournalPrompts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var THEMES = {
    grateful: 'Gratitude', reflect: 'Reflection', grow: 'Growth', memory: 'Memory', dream: 'Dreams',
    joy: 'Small joys', body: 'Body & rest', people: 'People', curious: 'Curiosity', release: 'Letting go'
  };

  var RAW = [
    ['grateful', 'What is one thing from today you would want to remember in ten years?'],
    ['reflect', 'What took up most of your attention today, and was it worth it?'],
    ['joy', 'Describe the best thing you ate, heard or saw today, in detail.'],
    ['grow', 'What is something you are slowly getting better at?'],
    ['memory', 'Write about a place from your childhood that you can still picture clearly.'],
    ['dream', 'If the next year went beautifully, what would a normal Tuesday look like?'],
    ['body', 'How does your body feel right now? Start at your feet and work up.'],
    ['people', 'Who made your day a little easier lately, and do they know it?'],
    ['curious', 'What is a question you keep coming back to?'],
    ['release', 'What are you carrying today that you could set down, even for an hour?'],
    ['grateful', 'Name three small comforts you usually take for granted.'],
    ['reflect', 'What surprised you this week?'],
    ['joy', 'When did you last lose track of time? What were you doing?'],
    ['grow', 'What would you try if you knew nobody would judge the first attempt?'],
    ['memory', 'Write about a song that takes you straight back to a specific moment.'],
    ['dream', 'Describe a room you would love to write in.'],
    ['body', 'What is your energy like today, and what does it need?'],
    ['people', 'Write a thank-you note you will probably never send.'],
    ['curious', 'What is something you learned recently that changed how you see things?'],
    ['release', 'What worry turned out smaller than you expected?'],
    ['grateful', 'What is a kindness someone showed you that you still think about?'],
    ['reflect', 'If today had a title, what would it be?'],
    ['joy', 'List five things that made you smile, however small.'],
    ['grow', 'What is a mistake you made recently, and what did it teach you?'],
    ['memory', 'What did you used to believe as a kid that makes you smile now?'],
    ['dream', 'What would you do with a completely free week and no obligations?'],
    ['body', 'How did you sleep last night, and what might help tonight?'],
    ['people', 'Who do you miss right now? What would you tell them?'],
    ['curious', 'What is something you would like to understand better by the end of the year?'],
    ['release', 'Write down everything that is bugging you, then circle the one thing you can actually change.'],
    ['grateful', 'What part of your daily routine quietly makes life better?'],
    ['reflect', 'What did you say yes to lately that you wish you had said no to, or the other way round?'],
    ['joy', 'Describe the weather today as if it were a character.'],
    ['grow', 'What is a habit you are proud of keeping?'],
    ['memory', 'Write about the first time you felt truly independent.'],
    ['dream', 'Where would you go tomorrow if travel were free and instant?'],
    ['body', 'When did you feel most calm today?'],
    ['people', 'Describe a conversation that stayed with you.'],
    ['curious', 'What is a skill you admire in someone else?'],
    ['release', 'What are you ready to stop apologising for?'],
    ['grateful', 'Which object you own has the best story behind it?'],
    ['reflect', 'What did today ask of you, and how did you answer?'],
    ['joy', 'What is the most beautiful thing you noticed this week?'],
    ['grow', 'What is one brave thing you did recently, even a tiny one?'],
    ['memory', 'Write about a teacher, coach or mentor who shaped you.'],
    ['dream', 'Write a letter from yourself five years from now.'],
    ['body', 'What does rest actually look like for you?'],
    ['people', 'Who do you feel most like yourself around? Why?'],
    ['curious', 'If you could ask anyone, living or not, one question, who and what would it be?'],
    ['release', 'What would you do differently if you were a little kinder to yourself today?'],
    ['grateful', 'What went right today that could easily have gone wrong?'],
    ['reflect', 'Where did your time go today? Where do you wish it had gone?'],
    ['joy', 'What is a smell that instantly makes you happy?'],
    ['grow', 'What is something hard you are glad you did not quit?'],
    ['memory', 'Describe your favourite meal from a holiday or celebration.'],
    ['dream', 'What does your ideal morning look like, minute by minute?'],
    ['body', 'What did you do today that was good for you?'],
    ['people', 'Who could use a message from you this week?'],
    ['curious', 'What is a rabbit hole you would happily fall down?'],
    ['release', 'Which plan can you let be "good enough" this week?'],
    ['grateful', 'Who is someone you are lucky to know, and why?'],
    ['reflect', 'What is something you understand now that you did not a year ago?'],
    ['joy', 'What is a little ritual that makes an ordinary day feel special?'],
    ['grow', 'What advice would you give yourself from a month ago?'],
    ['memory', 'Write about a time you laughed so hard you could not stop.'],
    ['dream', 'What is something you want to create, make or build someday?'],
    ['body', 'What is one thing that helps you reset when everything feels loud?'],
    ['people', 'Describe someone you love using only the small things they do.'],
    ['curious', 'What is something ordinary you have never really looked at closely?'],
    ['release', 'What is a feeling you have been avoiding? Give it a few honest lines.'],
    ['grateful', 'What is a book, film or song that arrived at exactly the right time?'],
    ['reflect', 'What gave you energy today, and what drained it?'],
    ['joy', 'What would make tomorrow 1% better?'],
    ['grow', 'What do you want to be known for among your friends?'],
    ['memory', 'Describe your bedroom at age twelve.'],
    ['dream', 'If you could master one thing instantly, what would it be and what would you do first?'],
    ['body', 'When did you last move just because it felt good?'],
    ['people', 'What is something you have never told a friend but wish you had?'],
    ['curious', 'What is an opinion you have changed your mind about?'],
    ['release', 'Write the thing you keep rehearsing in your head, then let the page keep it.'],
    ['grateful', 'What made today different from yesterday?'],
    ['reflect', 'What are you looking forward to, big or small?'],
    ['joy', 'Describe a perfect lazy afternoon.'],
    ['grow', 'Which of your values showed up today?'],
    ['memory', 'Write about a door that opened for you unexpectedly.'],
    ['dream', 'What is one thing you would like more of in your life?'],
    ['body', 'Take three slow breaths. What do you notice now?'],
    ['people', 'Who taught you something without meaning to?'],
    ['curious', 'What is something you are curious about in someone close to you?'],
    ['release', 'What can tomorrow handle so tonight does not have to?'],
    ['grateful', 'Write about a moment today when you felt at home.'],
    ['reflect', 'What did you learn about yourself this month?'],
    ['joy', 'What is your favourite thing about this season?'],
    ['grow', 'What would "doing your best" honestly look like tomorrow?'],
    ['memory', 'What is a tradition you would like to keep forever?'],
    ['dream', 'Describe the home you would build if money did not matter.'],
    ['body', 'What is one way you could make tonight more restful?'],
    ['people', 'Which friendship has grown the most this year?'],
    ['curious', 'What is a small mystery from your day?'],
    ['release', 'What is one thing you no longer need to prove?'],
    ['grateful', 'Write a quick note of thanks to your past self.'],
    ['reflect', 'What would you like to remember about who you are right now?'],
    ['joy', 'What tiny adventure could you have this weekend?'],
    ['grow', 'Where in your life are you being too hard on yourself?'],
    ['memory', 'Write about a walk you will never forget.'],
    ['dream', 'What would you write about if you knew someone you loved would read it in a hundred years?'],
    ['body', 'What does your mind need more of this week: quiet, people, movement, or play?'],
    ['people', 'Describe a stranger you noticed recently and imagine their day.'],
    ['curious', 'What is something you want to try before the year is out?'],
    ['release', 'Write about something that ended, and what it made room for.']
  ];
  var PROMPTS = RAW.map(function (p, i) { return { id: 'p' + (i + 1), theme: p[0], text: p[1] }; });

  /* Built-in templates sit beside the ones you make in the main app's
     Journal (db.journalTemplates). They're only text: picking one fills an
     empty page, or adds below what's already there. */
  var TEMPLATES = [
    { id: 'tpl-morning', name: 'Morning pages', icon: '☀', title: 'Morning pages',
      body: 'Three pages, no stopping, no editing. Whatever is in your head right now:\n\n' },
    { id: 'tpl-grateful', name: 'Three good things', icon: '❀', title: 'Three good things',
      body: '1. \n2. \n3. \n\nWhy they mattered:\n' },
    { id: 'tpl-five', name: 'Five-minute journal', icon: '◔', title: '',
      body: 'I am grateful for…\n- \n- \n- \n\nWhat would make today great?\n- \n- \n\nDaily affirmation:\n\n\nTonight: three amazing things that happened\n- \n- \n- \n\nHow could today have been even better?\n' },
    { id: 'tpl-evening', name: 'Evening review', icon: '☾', title: 'Evening review',
      body: 'What went well:\n\nWhat was hard:\n\nWhat I learned:\n\nTomorrow I want to:\n' },
    { id: 'tpl-week', name: 'Weekly review', icon: '◷', title: 'Week in review',
      body: '# Highlights\n- \n\n# Challenges\n- \n\n# What I want to carry into next week\n- \n' },
    { id: 'tpl-dream', name: 'Dream log', icon: '✦', title: 'Dream',
      body: 'What I remember:\n\nHow it felt:\n\nAnything it reminds me of:\n' },
    { id: 'tpl-letgo', name: 'Brain dump', icon: '≋', title: 'Brain dump',
      body: 'Everything on my mind, in no particular order:\n\n- \n\nThe one thing that actually needs me:\n' }
  ];

  /* Paths are short guided journeys: one step a day, in order. A step opens
     the day after the one before it, and a missed day just waits. Path and
     step ids are stable (progress is saved by them): only add, never reorder. */
  var PATHS = [
    { id: 'grateful7', name: 'Seven days of gratitude', mark: '❀', hex: '#c9813f',
      blurb: 'A week of noticing what is already good. Small things count most.',
      steps: [
        ['Start small', 'Name three small things from today that went right, and say why each one mattered.'],
        ['Someone', 'Who are you glad is in your life? Write about one ordinary moment with them.'],
        ['Your body', 'Thank your body for one thing it did for you today.'],
        ['A place', 'Describe a place you are grateful for, as if you were standing in it.'],
        ['A hard thing', 'Think of something difficult that taught you something. What are you grateful for in it now?'],
        ['Taken for granted', 'What is something you use every day without thinking? Imagine a week without it.'],
        ['A thank-you', 'Write a short thank-you note to someone. You do not have to send it.']
      ] },
    { id: 'knowyou10', name: 'Know yourself', mark: '◎', hex: '#4f86b3',
      blurb: 'Ten days of questions about who you are right now, not who you think you should be.',
      steps: [
        ['Right now', 'Describe yourself as you are today, the way a kind friend would.'],
        ['Energy', 'What gives you energy, and what quietly drains it? Make two lists.'],
        ['Values', 'Pick three words that matter most to how you want to live. Where did each one come from?'],
        ['Proud', 'Write about a moment you were proud of yourself that nobody else noticed.'],
        ['Fear', 'What are you afraid of lately? Write it down plainly, then ask what it wants to protect.'],
        ['Joy', 'When do you feel most like yourself?'],
        ['Stories', 'What is a story you tell about yourself that might not be true anymore?'],
        ['Younger you', 'What would your ten-year-old self think of your life now?'],
        ['Want', 'If you could change one thing about your days, what would it be, and what is the first small step?'],
        ['Letter', 'Write a few lines to the person you are becoming.']
      ] },
    { id: 'hardweek5', name: 'Through a hard week', mark: '☂', hex: '#6f8aa6',
      blurb: 'Five gentle days for when things are heavy. Short answers are fine.',
      steps: [
        ['Name it', 'What is heavy right now? Name it as plainly as you can, without fixing anything.'],
        ['What helps', 'What has helped, even a little, the last time you felt like this?'],
        ['Kind voice', 'What would you say to a friend going through exactly this? Say it to yourself.'],
        ['One thing', 'What is one small thing you can do tomorrow that future you will thank you for?'],
        ['Still here', 'Look back at the last four days. What got you through them?']
      ] },
    { id: 'rest7', name: 'Rest and reset', mark: '☾', hex: '#715c95',
      blurb: 'A week of slowing down: sleep, quiet, and what actually restores you.',
      steps: [
        ['How tired', 'How tired are you, honestly, from one to ten? What is behind that number?'],
        ['Real rest', 'What does real rest look like for you, as opposed to just stopping?'],
        ['Evenings', 'Describe your ideal evening, hour by hour.'],
        ['Too much', 'What is one thing you could say no to this week?'],
        ['Senses', 'Write down five things you can hear, see and feel right now.'],
        ['Phone', 'How did your screens make you feel today? What would you change?'],
        ['Keep', 'Which part of this week of rest do you want to keep?']
      ] },
    { id: 'people7', name: 'Your people', mark: '❦', hex: '#4f8f86',
      blurb: 'Seven days about the people who shape your life, near and far.',
      steps: [
        ['Circle', 'Draw your circle in words: who is closest, who is drifting, who you miss.'],
        ['First meeting', 'Write about how you met someone important to you.'],
        ['Lessons', 'Who taught you something you still use every day?'],
        ['Unsaid', 'Is there something you have never said to someone? Write it here first.'],
        ['Laughing', 'Describe the last time you laughed so hard with someone that it hurt.'],
        ['Showing up', 'Who could use a message from you this week? What would you say?'],
        ['You for them', 'What kind of friend do you want to be? Where are you already that friend?']
      ] },
    { id: 'future7', name: 'Dream a little bigger', mark: '✦', hex: '#a96464',
      blurb: 'A week of imagining what could be, then finding the first step.',
      steps: [
        ['Wildly', 'If nothing could go wrong, what would you try this year?'],
        ['A good day', 'Describe an ordinary good day five years from now, from waking up to falling asleep.'],
        ['Envy', 'Whose life do you quietly envy? What does that tell you about what you want?'],
        ['Skills', 'What would you love to be good at? What is the smallest way to start?'],
        ['In the way', 'What is really in the way? Separate what is true from what is just loud.'],
        ['Help', 'Who could help you get there, and what would you ask them?'],
        ['First step', 'Choose one dream from this week and write the very first step, with a date.']
      ] },
    { id: 'begin5', name: 'Start the habit', mark: '✎', hex: '#3f774d',
      blurb: 'Five short days to make writing a habit. Five minutes is plenty.',
      steps: [
        ['Hello', 'Write about today in five sentences: what happened, how it felt, one thing you noticed.'],
        ['Why', 'Why do you want to keep a journal? What do you hope to find here a year from now?'],
        ['When', 'When and where will you write each day? Picture it, then write a page about your morning.'],
        ['Small', 'Write just three lines: one good thing, one hard thing, one thing for tomorrow.'],
        ['Look back', 'Read your last four pages. What do you notice?']
      ] }
  ];
  PATHS.forEach(function (p) { p.steps = p.steps.map(function (s, i) { return { n: i + 1, title: s[0], text: s[1] }; }); });

  return { THEMES: THEMES, PROMPTS: PROMPTS, TEMPLATES: TEMPLATES, PATHS: PATHS };
});
