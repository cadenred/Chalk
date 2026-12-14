import type { Metadata } from 'next';
import { LegalPage, CONTACT } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Privacy Policy · Chalk' };

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={`This page explains what Chalk collects when you use the app, why, who helps run it, and what you can do about it. Chalk follows Ghana's Data Protection Act, 2012 (Act 843). If anything here is unclear, email ${CONTACT}.`}
      sections={[
        { h: 'What Chalk collects', p: [[
          'Your Google account basics when you sign in: name, email address and profile photo.',
          'If you try Chalk without signing in: an anonymous guest id with no name or email attached.',
          'A random device id stored on your phone or browser, and your network (IP) address. Chalk keeps these only as scrambled (hashed) values, and use them to apply free-lesson and abuse limits fairly.',
          'What you type or ask: lesson topics, questions during a lesson, and explanation requests.',
          'Voice: when you speak a question, the recording is sent to a speech service to turn it into text. Chalk does not store the recording, only the text.',
          'Your lessons and progress: which lessons you started, where you stopped, and your plan or pass.',
          'How lessons get used: which steps people reach, and when they tap Simpler, ask, replay or skip. Chalk uses this to find and fix weak lessons.',
          'Feedback you choose to send: thumbs up or down, problem reports, and messages from Help.',
          'Payments: the mobile money number you pay with, the amount, the plan, and the payment reference and status from the payment processor. Chalk never sees or stores your card details or MoMo PIN.',
          'Usage counts: how much AI work each lesson took, so Chalk can watch costs and stop abuse.',
        ]] },
        { h: 'Why Chalk uses it', p: [[
          'To run your account, make lessons, answer questions and remember your progress.',
          'To give out free lessons fairly and block fake accounts, scripts and abuse.',
          'To take payments and grant passes.',
          'To fix problems and improve lessons.',
        ], 'Chalk does not sell your data and does not use it for advertising.'] },
        { h: 'The public library', p: [
          'Lessons people create can be added to the public library so anyone who asks the same thing can watch them free. Library lessons never show your name, email or photo.',
          'Sensitive or personal topics (for example sexual health or mature subjects) are still taught, but kept private and left out of the library and search.',
          'Explanations and simpler versions made during a lesson may be saved with that lesson, without your name, so they load faster next time.',
        ] },
        { h: 'Who helps run Chalk', p: ['Chalk shares only what each service needs to do its job:', [
          'AI service providers, which write lessons and answer questions from the text you send.',
          'Voice and speech services, which read lessons aloud and turn spoken questions into text.',
          'A payment processor, which handles mobile money and card payments.',
          'Hosting and database providers, which run the app and store your account.',
          'A bot-protection service, which runs an invisible check when a guest lesson starts to tell real visitors from scripts.',
          'Image sources (Wikimedia Commons and Openverse), which supply the photos shown in lessons. Your phone loads those images, so those sites see a normal web request.',
        ], 'Some of these services are outside Ghana, so your data may be processed in other countries.'] },
        { h: 'On your phone (cookies and storage)', p: [
          'Chalk uses a small number of cookies and on-device storage that the app needs to work: your sign-in session, the device id above, your theme, your place in a lesson, setup choices, and a cache of lessons, audio and images so they load fast and play offline. Chalk does not use advertising or tracking cookies.',
        ] },
        { h: 'How long Chalk keeps it', p: [[
          'Account, lessons, questions and progress: until you delete your account.',
          'Abuse-limit records: scrambled device and network ids with daily counts. Short-term rate counters are cleared after about two days.',
          'Payment records: kept for accounting and to settle disputes, even after you delete your account, with your phone number removed.',
          'A scrambled record of which device claimed free lessons: kept, so deleting and re-creating an account cannot claim new free lessons.',
        ]] },
        { h: 'Deleting your account', p: [
          'Go to Account, then Delete account. This deletes your sign-in, profile, questions and progress straight away. Ratings, reports and watch signals stay, no longer linked to your account. Lessons you made stay in the library with no link to you. Payment records stay, with your phone number and payment details removed.',
          `You can also email Chalk to see, correct or delete your data: ${CONTACT}.`,
        ] },
        { h: 'Age', p: ['Chalk is for people aged 13 and over. If you are under 18, you need a parent’s or guardian’s permission to buy a pass.'] },
        { h: 'Changes', p: ['If Chalk changes this policy, the date at the top changes too. If a change is big, Chalk will tell you in the app.'] },
        { h: 'Contact', p: [`Email ${CONTACT}. You can also complain to Ghana's Data Protection Commission.`] },
      ]}
    />
  );
}
