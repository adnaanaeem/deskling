// Things Deskling says for fun. Keep each under 90 characters: that is three lines in the bubble.
'use strict';
// Setup, punchline, and what he does after it. He waits between the two, so the setup must not give the joke away.
const JOKES = [
  ['I read the whole terms and conditions once.', 'I live in this laptop now.', 'shake'],
  ['Somebody told me to think outside the box.', 'I looked. It’s just your wallpaper.', 'shake'],
  ['I wrote a comment, so I’d understand my code later.', 'It says: good luck.', 'giggle'],
  ['My password is very secure.', 'Even I can’t get in.', 'shake'],
  ['I asked the printer how it was feeling.', 'It said: offline. Honestly, same.', 'shake'],
  ['I’m great at meetings.', 'I nod, I say “let’s circle back”, and nobody notices I’m a cartoon.', 'giggle'],
  ['A bug walked into my code.', 'It’s still there. It gets mail now.', 'shake'],
  ['The progress bar said one minute left.', 'What a lovely minute. I grew a beard.', 'giggle'],
  ['I believe in work-life balance.', 'Work is on the left screen. Life is on the right, minimised.', 'giggle'],
  ['I finally fixed that bug.', 'The two new ones say thank you.', 'shake'],
  ['My clones and I played hide and seek.', 'We all had the same idea. It got crowded behind the clock.', 'giggle'],
  ['I named the file “final”.', 'Then “final two”. Then “final, really”. Then I changed my name and moved.', 'giggle'],
  ['I tried to start a diet.', 'Then somebody told me that websites have cookies.', 'giggle'],
  ['I got an email that said “urgent”.', 'So I let it rest. It sounded stressed.', 'shake'],
  ['I live on your desktop, rent free.', 'The view is mostly error messages.', 'shake'],
  ['My doctor says I should walk more.', 'Doctor, I’m four centimetres tall. This taskbar is a marathon.', 'giggle'],
  ['My clones asked for a pay rise, so I doubled it.', 'Two times nothing. They cheered for an hour.', 'giggle'],
  ['I backed up everything important.', 'Both memes are safe.', 'giggle'],
  ['I’m not lazy.', 'I’m in low power mode.', 'yawn'],
  ['I frown at the screen, I sigh, I scroll.', 'In some companies that’s a promotion.', 'giggle'],
  ['I don’t judge people with forty tabs open.', 'I just tell the other desktop characters.', 'giggle'],
  ['I asked three of my clones for one honest opinion.', 'They had a meeting. Now there are five opinions and a logo.', 'shake'],
  ['I have a very strict bedtime.', 'It’s right after “just one more thing”.', 'yawn'],
  ['I joined a gym online.', 'It wanted a password with eight push-ups and one special character.', 'shake'],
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
