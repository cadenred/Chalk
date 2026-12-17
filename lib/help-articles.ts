/* Creide support articles. Screens link here with a small "i" or "Learn more" instead of explaining at length.
 * Placeholders are filled in from the live config: {free} "2 free lessons every day", {cap} "up to 12 lessons a day", {asks} questions per lesson.
 * Never name the AI model or provider. Keep numbers in placeholders so they can't drift from the real limits. */
export interface HelpSection { h?: string; p?: string[]; list?: string[] }
export interface HelpArticle { slug: string; title: string; blurb: string; intro: string; sections: HelpSection[] }

export const HELP: HelpArticle[] = [
  {
    slug: 'plans', title: 'Plans and passes', blurb: 'What a pass gives you, and how long it lasts',
    intro: 'Creide is free to start. A pass is for when you want more lessons in a day, for a set time.',
    sections: [
      { h: 'What a pass gives you', p: ['Every pass gives you {cap}, made just for you, for as long as the pass lasts. Watching lessons from the library is free with or without a pass.'] },
      { h: 'The passes', list: ['Day: 24 hours from the moment you pay.', 'Week: 7 days.', 'Month: 30 days. Most people pick this one.', '3 months: 90 days, the lowest price per day.'] },
      { h: 'Pass names', p: ['Your plan shows up in the menu by name: Curious for a day, Keen for a week, Sharp for a month and Wise for 3 months.'] },
      { h: 'Adding more time', p: ['Buying while you already have a pass adds the new time on after the old one ends, so nothing is lost.'] },
      { h: 'Renewals', p: ['Passes never renew by themselves. When one ends, you go back to the free daily lessons and nothing else is charged.'] },
    ],
  },
  {
    slug: 'free-lessons', title: 'Free lessons', blurb: 'How many you get a day and when they refill',
    intro: 'You get {free}. They refill at midnight, Ghana time.',
    sections: [
      { h: 'What counts as a lesson', p: ['A new lesson is one Creide builds just for you. It counts once for the day however long it is and however many times you open it again.', 'If you come back to it on another day and it writes new steps, that counts as a lesson on that day.'] },
      { h: 'What is always free', list: ['Watching a lesson again.', 'Everything already in the library.', 'Asking questions during a lesson.'] },
      { h: 'Used them all?', p: ['Your free lessons come back at midnight. If you want more right now, a pass gives you {cap}.'] },
      { h: 'If a lesson fails', p: ['A lesson that fails on its very first step is given back automatically, so it does not use up one of your free lessons.'] },
    ],
  },
  {
    slug: 'daily-limit', title: 'The daily lesson limit', blurb: 'Why a pass has a daily limit',
    intro: 'A pass gives you {cap}.',
    sections: [
      { p: ['Every new lesson takes real work to build, and the limit keeps Creide fast and fair for everyone. For almost everyone it is more than a day of studying.', 'If you reach it, your lessons come back the next day. Anything you already built, and the whole library, stays free to watch.'] },
      { h: 'Gifted passes', p: ['A pass someone gives you works exactly like one you buy, including the daily limit.'] },
    ],
  },
  {
    slug: 'library', title: 'The library', blurb: 'What goes in it, and what stays private',
    intro: 'The library is every lesson Creide has built that is safe to share. Anyone can watch them for free.',
    sections: [
      { h: 'How lessons get there', p: ['Lessons you make may be added to the library without your name, so the next person who asks the same thing gets it instantly.'] },
      { h: 'What stays private', p: ['Sensitive or mature topics are never added. They stay in your own lessons and nowhere else.'] },
      { h: 'Your lessons', p: ['Everything you have watched or built is under My lessons. You can pick up where you stopped.'] },
    ],
  },
  {
    slug: 'questions', title: 'Asking and steering a lesson', blurb: 'Ask by voice or text, and change where a lesson goes',
    intro: 'You can stop a lesson at any moment and ask about whatever is on the board.',
    sections: [
      { h: 'Ways to ask', list: ['Tap the mic, speak, then tap it again.', 'Or tap the keyboard button and type.', 'Tap or circle anything on the board to ask about that part.'] },
      { h: 'Limits', p: ['Each lesson has room for about {asks} questions, so a long conversation does not pile up.'] },
      { h: 'Changing direction', p: ['If a lesson is going somewhere you do not want, say so. Creide can teach the rest differently. On a shared lesson it makes you your own copy first, so the original is not changed.'] },
      { h: 'Simpler', p: ['Tap Simpler to hear the current step again in plainer words.'] },
    ],
  },
  {
    slug: 'payments', title: 'Paying with Mobile Money', blurb: 'How MoMo payments, approvals and refunds work',
    intro: 'You pay once with MoMo. Nothing renews by itself.',
    sections: [
      { h: 'How to pay', list: ['Pick a plan and tap Upgrade.', 'Choose your network and enter your MoMo number.', 'Approve the prompt on your phone with your PIN.', 'Your pass starts the moment the payment goes through.'] },
      { h: 'If nothing happens', p: ['Check that your phone has signal and the number is right, then try again. If you were charged and the pass did not appear, message us on WhatsApp with the time and amount and we will sort it out.'] },
      { h: 'Refunds', p: ['A pass starts working the moment you pay, so it cannot be refunded once started. If a payment went wrong, contact us within 7 days. The full wording is in the Refund Policy.'] },
    ],
  },
  {
    slug: 'guest', title: 'Trying Creide without signing in', blurb: 'What guests can do, and why to sign in',
    intro: 'You can try one lesson a day without an account.',
    sections: [
      { h: 'As a guest', list: ['One new lesson a day on this phone.', 'Unlimited questions during it.', 'Watching the library is free.'] },
      { h: 'Why sign in', p: ['Signing in with Google gives you {free}, keeps your lessons on every device, and lets you buy a pass. Anything you did as a guest moves into your account.'] },
    ],
  },
  {
    slug: 'privacy', title: 'Your data', blurb: 'What Creide keeps and what it does not',
    intro: 'Creide keeps what it needs to work, and nothing is sold or used for ads.',
    sections: [
      { h: 'What is kept', list: ['Your Google name, email and photo.', 'The lessons you make and the questions you ask.', 'Payments and the MoMo number you paid with.', 'A scrambled ID for your phone and network, so free lessons stay fair.'] },
      { h: 'Voice', p: ['When you speak, the recording is turned into text and then discarded. Creide does not keep it.'] },
      { h: 'The full policy', p: ['The Privacy Policy has everything, including how to ask for your data to be deleted. You can also delete your account from the Account screen.'] },
    ],
  },
  {
    slug: 'lesson-failed', title: 'When a lesson fails', blurb: 'Why it happens and what to tap',
    intro: 'Usually it is a weak connection or Creide being busy.',
    sections: [
      { h: 'What to do', list: ['Tap Retry on the step that failed. Earlier steps are kept.', 'Tap Replay to hear the steps you already have.', 'Try again in a little while if Creide is busy.'] },
      { h: 'Does it cost a lesson?', p: ['No. A lesson that fails on its first step is given back automatically.'] },
    ],
  },
  {
    slug: 'new-name', title: 'Chalk is now Creide', blurb: 'Same app, new name',
    intro: 'Creide is the new name for Chalk. Everything works as before.',
    sections: [
      { p: ['Your account, lessons, passes and free lessons are all still here. Nothing needs to be done on your side.', 'If you installed the app as Chalk, it will show the new name and icon the next time it updates.'] },
    ],
  },
];

export const helpBySlug = (s: string) => HELP.find((a) => a.slug === s);

export function fillHelp(t: string, c: { free: number; cap?: number; asks?: number }) {
  const cap = c.cap ?? 12;
  return t
    .replace(/\{free\}/g, `${c.free} free lesson${c.free === 1 ? '' : 's'} every day`)
    .replace(/\{cap\}/g, `up to ${cap} lesson${cap === 1 ? '' : 's'} a day`)
    .replace(/\{asks\}/g, String(c.asks ?? 10));
}
