import axios from 'axios';
import express from 'express';

import { mockRequest } from '../../../test/unit/mocks/mockRequest';
import { mockResponse } from '../../../test/unit/mocks/mockResponse';
import { Nunjucks } from '../../modules/nunjucks';
import { UPLOAD_DOCUMENT } from '../urls';

import { generateContent } from './content';
import DocumentUpload from './getController';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;
mockedAxios.create = jest.fn(() => mockedAxios);

describe('Test URL endpoints', () => {
  const controller = new DocumentUpload('page', () => ({}));
  const res = mockResponse();
  const req = mockRequest();

  function initiateTestData() {
    req.query['removeId'] = '1';
    req.session.caseDocuments = [{ documentId: '1' }, { documentId: '2' }];
    req.session.save = jest.fn(done => done());
    return {
      status: 'Success',
    };
  }

  test('should be able to render the page and not show error page', async () => {
    await controller.get(req, res);
    expect(res.redirect).not.toHaveBeenCalledWith(UPLOAD_DOCUMENT);
  });

  test('should be able to handle document deletion request', async () => {
    const data = initiateTestData();
    mockedAxios.delete.mockResolvedValue({ data });

    await controller.get(req, res);
    expect(mockedAxios.delete).toHaveBeenCalled();
    expect(req.session.caseDocuments).toEqual([{ documentId: '2' }]);
    expect(res.redirect).toHaveBeenCalledWith(UPLOAD_DOCUMENT);
  });

  test('should be able to remove the documents from session, async', async () => {
    const data = initiateTestData();
    mockedAxios.delete.mockResolvedValue({ data });

    await controller.removeExistingDocument('1', req, res);
    expect(mockedAxios.delete).toHaveBeenCalled();
    expect(req.session.caseDocuments).toEqual([{ documentId: '2' }]);
    expect(res.redirect).toHaveBeenCalledWith(UPLOAD_DOCUMENT);
  });

  test('should handle when document deletion fails', async () => {
    const data = initiateTestData();
    mockedAxios.delete.mockRejectedValue({ data });

    await controller.removeExistingDocument('1', req, res);
    expect(mockedAxios.delete).toHaveBeenCalled();
    expect(req.session.caseDocuments).toEqual([{ documentId: '1' }, { documentId: '2' }]);
    expect(res.redirect).toHaveBeenCalledWith(UPLOAD_DOCUMENT);
    expect(req.session.fileErrors).toHaveLength(1);
    expect(req.session.fileErrors[0].text).toEqual('Document upload or deletion has failed. Please try again');
    expect(req.session.fileErrors[0].href).toEqual('#');
  });
});

describe('upload documents template accessibility', () => {
  const app = express();
  new Nunjucks().enableFor(app);

  const render = (template: string, viewData: object | undefined): Promise<string> =>
    new Promise((resolve, reject) => {
      app.render(template, viewData, (error, html) => (error ? reject(error) : resolve(html)));
    });

  test.each([
    { lang: 'en', deleteText: 'Delete', fileName: 'Lorem ipsum.docx' },
    { lang: 'cy', deleteText: 'Dileu', fileName: 'dogfen-cymraeg.docx' },
  ])('includes file name in visually hidden delete link text for $lang', async ({ lang, deleteText, fileName }) => {
    const controller = new DocumentUpload('upload-documents/template.njk', generateContent);
    const req = mockRequest({
      session: {
        lang,
        caseDocuments: [{ documentId: '1', fileName }],
      },
    });
    const res = mockResponse();

    await controller.get(req, res);

    const [template, viewData] = jest.mocked(res.render).mock.calls[0];
    const html = await render(template, viewData);

    expect(html).toMatch(new RegExp(`${deleteText}\\s*<span class="govuk-visually-hidden">\\s*${fileName}\\s*</span>`));
  });
});
