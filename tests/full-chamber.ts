import { randomUUID } from 'node:crypto';
import { addDays, todayInDhaka } from '../src/utils/dhaka-time.js';
import { addCase, addClient, addDocument, addMember, Browser, firmIdOf, newPhone, signInAdmin, signUp } from './helpers.js';

/** A chamber with something in every firm-owned table. */
export async function fullChamber(name: string) {
  const { browser: owner, phone } = await signUp(name);
  const must = async (method: 'post' | 'put', path: string, body: object, by: Browser = owner) => {
    const res = await by.send(method, path, body);
    if (res.status >= 300) throw new Error(`${path}: ${res.text}`);
    return res.body.data;
  };
  const today = todayInDhaka();
  const firmId = await firmIdOf(owner);
  const { browser: admin } = await signInAdmin();
  await must('put', `/admin/firms/${firmId}/features/TEAM_MEMBERS`, { enabled: true, limit: 10, reason: 'test' }, admin);
  const clerk = await addMember(owner, 'CLERK');
  await must('post', '/invitations', { phone: newPhone(), role: 'JUNIOR' });
  const { caseId } = await addCase(owner, { number: '12', year: 2024, opposingParty: '=HYPERLINK("http://evil")' });
  const clientId = await addClient(owner, { name: 'করিম / <ভাই> & সন্স', phone: '01712345678' });
  await must('post', `/cases/${caseId}/hearings`, { date: todayInDhaka(addDays(new Date(), 3)), purpose: 'Evidence' });
  await must('post', '/tasks', { title: 'Draft the plaint', caseId });
  await must('post', '/appointments', { title: 'Meeting', date: today, startTime: '17:00', clientId });
  const caseDocument = await addDocument(owner, { caseId, fileName: 'আদেশ (১).pdf' }, 'the order');
  const clientDocument = await addDocument(owner, { clientId }, 'the deed');
  await must('post', '/fees', { caseId, title: 'Fee', amountPoisha: 1_000_050, agreedOn: today });
  const payment = await must('post', '/fee-payments', { caseId, requestId: randomUUID(), amountPoisha: 400_000, paidOn: today, method: 'CASH' }, clerk.browser);
  await must('post', `/fee-payments/${payment.id}/cancel`, { reason: 'Wrong amount' });
  await must('post', '/messages', { clientId, requestId: randomUUID(), text: 'Please come' });
  await must('post', '/sms-templates', { title: 'Reminder', text: 'Hello {name}' });
  await must('post', '/notes', { clientId, kind: 'CALL', happenedOn: today, text: 'Talked about the deed' });
  return { owner, phone, clerk, caseId, clientId, firmId, name, admin, files: [caseDocument, clientDocument] };
}
