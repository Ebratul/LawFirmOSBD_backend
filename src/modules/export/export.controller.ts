import type { RequestHandler, Response } from 'express';
import { logger } from '../../config/logger.js';
import { todayInDhaka } from '../../utils/dhaka-time.js';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import { givePass } from './export.pass.js';
import { buildRecords } from './export.records.js';
import * as exportService from './export.service.js';
import type { PartParams, StartExportInput } from './export.validation.js';

export const startExport: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: StartExportInput }>(res);
  const result = await exportService.startExport(getAuth(res), body.password);
  givePass(res);
  sendResponse(res, 200, result);
};

const attach = (res: Response, name: string, type: string) =>
  res.set({ 'content-type': type, 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'private, no-store' });

export const getRecords: RequestHandler = async (_req, res) => {
  const file = await buildRecords(getAuth(res).firmId);
  attach(res, `LawFirmOSBD-${todayInDhaka()}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(file);
};

export const getDocuments: RequestHandler = async (_req, res) => {
  const { firmId } = getAuth(res);
  const { part } = getValidated<{ params: PartParams }>(res).params;
  const files = await exportService.findPart(firmId, part);
  attach(res, `LawFirmOSBD-documents-${todayInDhaka()}-${part}.zip`, 'application/zip');
  try {
    await exportService.sendZip(firmId, files, res);
  } catch (error) {
    // The download has begun, so an error page is impossible. A cut connection makes the browser show it as failed.
    if (!res.destroyed) logger.error({ err: error, firmId }, 'A download of documents failed');
    res.destroy();
  }
};
