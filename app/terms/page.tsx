import type { Metadata } from 'next';
import { LegalPage, CONTACT } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Terms · Creide' };

export default function Terms() {
  return (
    <LegalPage
      title="Terms of Use"
      intro={'These are the rules for using Creide. By using Creide you agree to them. They are written to be read, so please do.'}
      sections={[
        { h: 'Who can use Creide', p: ['You must be 13 or older. If you are under 18, you need a parent’s or guardian’s permission to buy a pass.'] },
        { h: 'Lessons can be wrong', p: ['Lessons and answers are written by AI. They are usually helpful, but they can contain mistakes. Check important facts (exams, health, money, safety, law) with a teacher, a textbook or another trusted source. Creide is a study tool, not professional advice.'] },
        { h: 'Acceptable use', p: ['You can ask about almost anything. Sensitive topics are taught but kept private. You may not:', [
          'Ask for sexual content involving anyone under 18.',
          'Ask for instructions to make weapons, explosives, poisons or hard drugs.',
          'Use scripts, bots or many accounts to get extra free lessons, or try to get around limits.',
          'Attack, overload or break into the app, or try to read other people’s data.',
          'Use Creide to harass or harm anyone, or to break the law.',
        ], 'Creide may refuse a request, remove a lesson, or suspend or close an account that breaks these rules. If Creide closes an account for abuse, unused pass time is not refunded.'] },
        { h: 'The library', p: ['Lessons you create may be added to the public library for others to watch, without your name. Private topics stay out of it. You give Creide permission to keep, show and share lessons you create inside Creide. Creide may remove any lesson.'] },
        { h: 'Free lessons', p: ['Free lessons, guest lessons and question limits are offered as they are and can change at any time. Library lessons are free to watch.'] },
        { h: 'Passes', p: [[
          'Day, Week, Month and 3-Month passes give you up to a fair-use number of lessons a day, shown on the Plans screen.',
          'A pass starts when payment succeeds and runs for its full length. It does not renew by itself; you pay again only if you choose to.',
          'Prices are in Ghana cedis and shown before you pay.',
          'Refunds follow the Creide Refund Policy.',
        ]] },
        { h: 'What Creide promises', p: ['Creide works to stay running, but can’t promise it will always be available or error-free. Lessons that fail are never counted against you. As far as the law allows, Creide is not responsible for losses from relying on a lesson or from the app being unavailable.'] },
        { h: 'Changes', p: ['Creide may update these terms. The date at the top shows the latest version. Using Creide after a change means you accept it.'] },
        { h: 'Law', p: [`These terms are governed by the laws of Ghana. Questions or disputes: email ${CONTACT} first and Creide will try to sort it out.`] },
      ]}
    />
  );
}
