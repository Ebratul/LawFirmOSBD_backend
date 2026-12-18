import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as appointmentController from './appointment.controller.js';
import { appointmentBody, appointmentParams, listAppointmentsQuery } from './appointment.validation.js';

const read = [requirePermission('calendar:read'), requireFeature('CALENDAR')];
const write = [requirePermission('calendar:write'), requireFeature('CALENDAR')];
const params = validateRequest({ params: appointmentParams });

export const appointmentRouter = Router();

appointmentRouter.use(authenticate);
appointmentRouter.get('/', read, validateRequest({ query: listAppointmentsQuery }), appointmentController.listAppointments);
appointmentRouter.post('/', write, validateRequest({ body: appointmentBody }), appointmentController.createAppointment);
appointmentRouter.put('/:appointmentId', write, validateRequest({ params: appointmentParams, body: appointmentBody }), appointmentController.updateAppointment);
appointmentRouter.post('/:appointmentId/cancel', write, params, appointmentController.cancelAppointment);
