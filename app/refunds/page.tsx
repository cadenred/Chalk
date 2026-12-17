import type { Metadata } from 'next';
import { LegalPage, CONTACT } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Refund Policy · Creide' };

export default function Refunds() {
  return (
    <LegalPage
      title="Refund Policy"
      intro="Short version: passes start working the moment you pay, so they can't be refunded once started. If something went wrong with a payment, Creide fixes it."
      sections={[
        { h: 'Passes', p: ['Day, Week, Month and 3-Month passes start as soon as payment succeeds and are non-refundable once started. Passes do not renew by themselves, so you are never charged again unless you buy again.'] },
        { h: 'When Creide refunds or fixes it', p: [[
          'You were charged twice for the same pass.',
          'You paid but no pass was added to your account.',
        ], `Email ${CONTACT} within 7 days of the payment with the phone number or email you paid with and the payment reference if you have it. Creide will either add the missing pass or refund the money to how you paid.`] },
        { h: 'Failed lessons', p: ['A lesson that fails to load is never counted against your free lessons or your pass, so there is nothing to refund.'] },
        { h: 'Contact', p: [`${CONTACT}`] },
      ]}
    />
  );
}
