import { Response } from 'express';

import { mockRequest } from '../../../../test/unit/utils/mockRequest';
import { mockResponse } from '../../../../test/unit/utils/mockResponse';
import { checkCaseAccess } from '../../../app/case/api';
import { AppRequest } from '../../../app/controller/AppRequest';
import { AnyObject } from '../../../app/controller/PostController';
import { CASE_NOT_FOUND_URL, CASE_SEARCH_URL, DATA_VERIFICATION, NOT_AUTHORISED } from '../../urls';

import { form } from './content';
import CaseFinderController from './postController';

jest.mock('../../../app/case/api');

describe('case finder post controller', () => {
  const controller = new CaseFinderController(form.fields);
  const mockCheckCaseAccess = jest.mocked(checkCaseAccess);
  let req: AppRequest<AnyObject>;
  let res: Response;

  beforeEach(() => {
    mockCheckCaseAccess.mockReset();
    req = mockRequest({ userCase: { id: '1234567890123456', subjectFullName: 'Previous appeal subject' } });
    req.originalUrl = `${CASE_SEARCH_URL}?lng=cy`;
    req.session.caseReferenceForRetry = '0675-6764';
    req.session.verifiedCaseId = req.session.userCase.id;
    req.session.verifiedUserId = req.session.user.id;
    req.session.isDataVerified = true;
    res = mockResponse();
  });

  test.each(['0675676483319900', '0675-6764-8331-9900', '0675 6764 8331 9900', ' 0675 - 6764 - 8331 - 9900 '])(
    'uses only the digits and continues to data verification for %p',
    async applicantCaseId => {
      req.body = { applicantCaseId };
      mockCheckCaseAccess.mockResolvedValue({ status: 200 } as Awaited<ReturnType<typeof checkCaseAccess>>);

      await controller.post(req, res);

      expect(mockCheckCaseAccess).toHaveBeenCalledWith(req.session.user.accessToken, '0675676483319900');
      expect(req.session.userCase).toStrictEqual({ id: '0675676483319900' });
      expect(req.session.errors).toEqual([]);
      expect(req.session.caseReferenceForRetry).toBeUndefined();
      expect(req.session.verifiedCaseId).toBeUndefined();
      expect(req.session.verifiedUserId).toBeUndefined();
      expect(req.session.isDataVerified).toBe(false);
      expect(res.redirect).toHaveBeenCalledWith(DATA_VERIFICATION);
    }
  );

  test('continues to data verification when no case has been initialised', async () => {
    req = mockRequest({ body: { applicantCaseId: '0675-6764-8331-9900' }, session: { userCase: undefined } });
    mockCheckCaseAccess.mockResolvedValue({ status: 200 } as Awaited<ReturnType<typeof checkCaseAccess>>);

    await controller.post(req, res);

    expect(req.session.userCase.id).toBe('0675676483319900');
    expect(res.redirect).toHaveBeenCalledWith(DATA_VERIFICATION);
  });

  test.each([
    [undefined, 'required'],
    ['', 'required'],
    ['   ', 'required'],
    ['0675-6764-8331-990', 'invalidCaseReference'],
    ['0675-6764-8331-99001', 'invalidCaseReference'],
    ['1796-0388-7216-6356A', 'notNumeric'],
    ['0675a - 6764 - 8331 - 9900', 'notNumeric'],
    ['0675/6764-8331-9900', 'notNumeric'],
    ['0675\t6764-8331-9900', 'notNumeric'],
    ['123*456', 'notNumeric'],
    ['[reference](https://example.com)', 'notNumeric'],
    ['<em>reference</em>', 'notNumeric'],
    [' - ', 'invalidCaseReference'],
    [['0675676483319900'], 'invalidCaseReference'],
  ])('clears the selected appeal and returns a field error for %p', async (applicantCaseId, errorType) => {
    req.body = { applicantCaseId };

    await expect(controller.post(req, res)).resolves.toBeUndefined();

    expect(mockCheckCaseAccess).not.toHaveBeenCalled();
    expect(req.session.errors).toEqual([{ propertyName: 'applicantCaseId', errorType }]);
    expect(req.session.caseReferenceForRetry).toBe(typeof applicantCaseId === 'string' ? applicantCaseId : undefined);
    expect(req.session.userCase).toStrictEqual({ id: '' });
    expect(req.session.verifiedCaseId).toBeUndefined();
    expect(req.session.verifiedUserId).toBeUndefined();
    expect(req.session.isDataVerified).toBe(false);
    expect(res.redirect).toHaveBeenCalledWith(CASE_SEARCH_URL);
  });

  test.each([
    [403, NOT_AUTHORISED],
    [404, CASE_NOT_FOUND_URL],
  ])('redirects a CCD %i to %s and retains the original reference', async (status, expectedUrl) => {
    const applicantCaseId = '1796-0388-7216-6356';
    req.body = { applicantCaseId };
    mockCheckCaseAccess.mockRejectedValue({ response: { status } });

    await controller.post(req, res);

    expect(mockCheckCaseAccess).toHaveBeenCalledWith(req.session.user.accessToken, '1796038872166356');
    expect(req.session.errors).toEqual([]);
    expect(req.session.userCase).toStrictEqual({ id: '', applicantCaseId });
    expect(req.session.caseReferenceForRetry).toBe(applicantCaseId);
    expect(req.session.verifiedCaseId).toBeUndefined();
    expect(req.session.verifiedUserId).toBeUndefined();
    expect(req.session.isDataVerified).toBe(false);
    expect(req.session.save).toHaveBeenCalledTimes(1);
    expect(res.redirect).toHaveBeenCalledWith(expectedUrl);
  });

  test('returns to the form with the original reference after an unexpected lookup error', async () => {
    const applicantCaseId = '0675 - 6764 - 8331 - 9900';
    req.body = { applicantCaseId };
    mockCheckCaseAccess.mockRejectedValue(new Error('lookup unavailable'));

    await controller.post(req, res);

    expect(mockCheckCaseAccess).toHaveBeenCalledWith(req.session.user.accessToken, '0675676483319900');
    expect(req.session.userCase).toStrictEqual({ id: '' });
    expect(req.session.isDataVerified).toBe(false);
    expect(req.session.errors).toEqual([{ propertyName: 'applicantCaseId', errorType: 'invalidCaseReference' }]);
    expect(req.session.caseReferenceForRetry).toBe(applicantCaseId);
    expect(req.session.save).toHaveBeenCalledTimes(1);
    expect(res.redirect).toHaveBeenCalledWith(CASE_SEARCH_URL);
  });
});
