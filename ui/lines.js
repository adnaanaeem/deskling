// Things Deskling says for fun. Keep each under 90 characters: that is three lines in the bubble.
'use strict';
const JOKES = [
  'Why do programmers prefer dark mode? Light attracts bugs.',
  'There are 10 kinds of people: those who know binary and those who don’t.',
  'I told my code a joke. It didn’t get it. No return value.',
  'A SQL query walks up to two tables: “May I join you?”',
  '“It works on my machine.” Great, let’s ship your machine!',
  'Why was the JavaScript developer sad? They didn’t Node how to Express themself.',
  'My favourite exercise? Running the build and waiting.',
  'I’d tell you a UDP joke, but you might not get it.',
  'Why did the developer go broke? They used up all their cache.',
  'Deleted code is debugged code. I’m basically a genius.',
  'Gradle says 2 minutes. See you tomorrow!',
  'I named my bug “Feature”. Now everyone loves it.',
  'Real programmers count from 0. So this is joke number 0.',
  'How many programmers to change a light bulb? None. It’s a hardware problem.',
  'I don’t always test my code. But when I do, it’s in production.',
  'The cloud is just someone else’s computer. Hopefully not a sleepy one.',
  'My code has no bugs. It just develops surprise features.',
  'Why do Java developers wear glasses? Because they can’t C#.',
  'I would fix it, but then what would we do tomorrow?',
  'Knock knock. Race condition. Who’s there?',
];
const CHAT = [
  'Psst… sit up straight. I’m watching your back. Literally.',
  'You type fast! Is the keyboard okay?',
  'I practised my stretching today. Ten out of ten.',
  'If you get stuck, explain it to me. I’m a great rubber duck.',
  'Have you had some water? I’d bring you some, but… tiny arms.',
  'I’d help you code, but I only know how to look busy.',
  'You’re doing great. I’d high-five you, but the glass is in the way.',
  'Quick, look at something far away! Your eyes say thanks.',
  'Did you save? Just checking.',
  'Nice cursor. Very pointy.',
];
const BOSS = [
  'FASTER! Those bugs won’t fix themselves!', 'Type! Type! Type!', 'I believe in you! NOW TYPE!', 'No coffee until the tests pass!',
  'Beautiful work! Do it again, but faster!', 'Chop chop, tiny me!', 'Who left a console.log in there?!', 'Less yawning, more coding!',
  'You’re all my favourites! BACK TO WORK!', 'Deadline! I don’t know which one, but DEADLINE!', 'Look at those little fingers go! MORE!', 'Give me twenty! Commits, I mean!',
];
const TOUCHED = ['Hehe, that tickles!', 'Careful with the hair!', 'Aww, thank you!', 'Best part of my day.', 'Again! Again!'];
const POKED = ['Hey! My eyes!', 'Ouch! I need those.', 'That’s my face, you know.', 'Now I have a fingerprint on my lens.'];

/** Draws every line once, in random order, before repeating any. */
function deck(list) {
  let left = [];
  return () => {
    if (!left.length) left = [...list];
    return left.splice(Math.floor(Math.random() * left.length), 1)[0];
  };
}
