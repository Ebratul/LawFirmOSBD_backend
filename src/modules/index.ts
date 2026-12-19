import { Router } from 'express';
import { activityRouter } from './activity/activity.router.js';
import { createAdminRouter } from './admin/admin.router.js';
import { appointmentRouter } from './appointment/appointment.router.js';
import { createAuthRouter } from './auth/auth.router.js';
import { calendarRouter } from './calendar/calendar.router.js';
import { caseRouter } from './case/case.router.js';
import { clientRouter } from './client/client.router.js';
import { documentRouter } from './document/document.router.js';
import { feePaymentRouter, feeRouter } from './fee/fee.router.js';
import { firmRouter } from './firm/firm.router.js';
import { healthRouter } from './health/health.router.js';
import { caseHearingRouter, hearingRouter } from './hearing/hearing.router.js';
import { createInvitationRouter } from './invitation/invitation.router.js';
import { memberRouter } from './member/member.router.js';
import { reminderRouter } from './reminder/reminder.router.js';
import { reportRouter } from './report/report.router.js';
import { subscriptionRouter } from './subscription/subscription.router.js';
import { taskRouter } from './task/task.router.js';
import { userRouter } from './user/user.router.js';

/** Register every feature module here. Mounted at /api/v1. */
export function createApiRouter(): Router {
  const router = Router();
  router.use('/health', healthRouter);
  router.use('/auth', createAuthRouter());
  router.use('/users', userRouter);
  router.use('/firm', firmRouter);
  router.use('/members', memberRouter);
  router.use('/invitations', createInvitationRouter());
  router.use('/activity', activityRouter);
  router.use('/subscription', subscriptionRouter);
  router.use('/clients', clientRouter);
  router.use('/cases', caseRouter);
  router.use('/cases/:caseId/hearings', caseHearingRouter);
  router.use('/hearings', hearingRouter);
  router.use('/tasks', taskRouter);
  router.use('/appointments', appointmentRouter);
  router.use('/calendar', calendarRouter);
  router.use('/documents', documentRouter);
  router.use('/fees', feeRouter);
  router.use('/fee-payments', feePaymentRouter);
  router.use('/reminders', reminderRouter);
  router.use('/reports', reportRouter);
  router.use('/admin', createAdminRouter());
  return router;
}
