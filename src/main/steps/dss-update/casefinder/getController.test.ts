import express from 'express';

import { mockRequest } from '../../../../test/unit/utils/mockRequest';
import { mockResponse } from '../../../../test/unit/utils/mockResponse';
import { checkCaseAccess } from '../../../app/case/api';
import { Nunjucks } from '../../../modules/nunjucks';
import { CASE_SEARCH_URL } from '../../urls';

import { cy, en, form, generateContent } from './content';
import CaseFinderGetController from './getController';
import CaseFinderController from './postController';

jest.mock('../../../app/case/api');

describe('case finder get controller', () => {
  const view = 'dss-update/casefinder/template.njk';
  const controller = new CaseFinderGetController(view, generateContent);
  const postController = new CaseFinderController(form.fields);
  const app = express();
  new Nunjucks().enableFor(app);

  const render = (template: string, viewData: object | undefined): Promise<string> =>
    new Promise((resolve, reject) => {
      app.render(template, viewData, (error, html) => (error ? reject(error) : resolve(html)));
    });

  test.each([
    { lng: 'en', reference: '1796-0388-7216-6356A', htmlValue: '1796-0388-7216-6356A', translations: en },
    { lng: 'cy', reference: '1796-0388-7216-6356A', htmlValue: '1796-0388-7216-6356A', translations: cy },
    {
      lng: 'en',
      reference: '<0675 - 6764 - 8331 - 9900>',
      htmlValue: '&lt;0675 - 6764 - 8331 - 9900&gt;',
      translations: en,
    },
  ])(
    'shows $reference as submitted alongside the $lng field error for one retry',
    async ({ lng, reference, htmlValue, translations }) => {
      const req = mockRequest({
        body: { applicantCaseId: reference },
        session: { lang: lng },
        userCase: { id: '1234567890123456' },
      });
      req.originalUrl = `${CASE_SEARCH_URL}?lng=${lng}`;
      const postResponse = mockResponse();
      const res = mockResponse();

      await postController.post(req, postResponse);

      expect(checkCaseAccess).not.toHaveBeenCalled();
      expect(postResponse.redirect).toHaveBeenCalledWith(CASE_SEARCH_URL);
      const retryRequest = mockRequest({ session: req.session });
      await controller.get(retryRequest, res);

      const [template, viewData] = jest.mocked(res.render).mock.calls[0];
      const html = await render(template, viewData);
      const referenceInput = html.match(/<input[^>]+id="applicantCaseId"[^>]*>/)?.[0];
      expect(referenceInput).toContain(`value="${htmlValue}"`);
      expect(referenceInput).toContain('applicantCaseId-error');
      const errorMessage = translations().errors.applicantCaseId.notNumeric.replace(/&/g, '&amp;');
      expect(html).toContain(`href="#applicantCaseId">${errorMessage}</a>`);
      expect(retryRequest.session.caseReferenceForRetry).toBeUndefined();
      expect(retryRequest.session.userCase).toStrictEqual({ id: '' });

      await controller.get(retryRequest, res);

      const [freshTemplate, freshViewData] = jest.mocked(res.render).mock.calls[1];
      const freshHtml = await render(freshTemplate, freshViewData);
      const freshReferenceInput = freshHtml.match(/<input[^>]+id="applicantCaseId"[^>]*>/)?.[0];
      expect(freshReferenceInput).toBeDefined();
      expect(freshReferenceInput).not.toMatch(/value="[^"]+"/);
      expect(freshReferenceInput).not.toContain('applicantCaseId-error');
    }
  );
});
