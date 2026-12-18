import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as appointmentService from './appointment.service.js';
import type { AppointmentInput, AppointmentParams, ListAppointmentsQuery } from './appointment.validation.js';

export const listAppointments: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListAppointmentsQuery }>(res);
  const { items, total } = await appointmentService.listAppointments(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const createAppointment: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: AppointmentInput }>(res);
  sendResponse(res, 201, await appointmentService.createAppointment(getAuth(res), body));
};

export const updateAppointment: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: AppointmentParams; body: AppointmentInput }>(res);
  await appointmentService.updateAppointment(getAuth(res), params.appointmentId, body);
  res.status(204).end();
};

export const cancelAppointment: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: AppointmentParams }>(res);
  await appointmentService.cancelAppointment(getAuth(res), params.appointmentId);
  res.status(204).end();
};
