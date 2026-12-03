import autobind from 'autobind-decorator';
import { Response } from 'express';

import { checkCaseAccess } from '../../../app/case/api';
import { AppRequest } from '../../../app/controller/AppRequest';
import { AnyObject, PostController } from '../../../app/controller/PostController';
import { Form } from '../../../app/form/Form';
import { normaliseCaseReference } from '../../../app/form/validation';
import { CASE_NOT_FOUND_URL, CASE_SEARCH_URL, DATA_VERIFICATION, NOT_AUTHORISED } from '../../urls';

@autobind
export default class CaseFinderController extends PostController<AnyObject> {
  public async post(req: AppRequest<AnyObject>, res: Response): Promise<void> {
    const fields = typeof this.fields === 'function' ? this.fields(req.session.userCase) : this.fields;
    const form = new Form(fields);

    const formData = form.getParsedBody(req.body);
    const submittedReference = req.body.applicantCaseId;
    req.session.errors = form.getErrors(formData);
    delete req.session.caseReferenceForRetry;

    let nextUrl = CASE_SEARCH_URL;
    req.session.verifiedCaseId = undefined;
    req.session.verifiedUserId = undefined;
    req.session.isDataVerified = false;
    req.session.userCase = { id: '' } as typeof req.session.userCase;

    const caseId = normaliseCaseReference(submittedReference);
    if (req.session.errors.length === 0 && typeof submittedReference === 'string' && caseId !== undefined) {
      try {
        const response = await checkCaseAccess(req.session.user.accessToken, caseId);
        if (response.status === 200) {
          req.session.userCase = { id: caseId } as typeof req.session.userCase;
          nextUrl = DATA_VERIFICATION;
        }
      } catch (error) {
        const status = error?.response?.status;
        if (status === 403 || status === 404) {
          req.session.userCase = { id: '', applicantCaseId: submittedReference } as typeof req.session.userCase;
          req.session.caseReferenceForRetry = submittedReference;
          nextUrl = status === 403 ? NOT_AUTHORISED : CASE_NOT_FOUND_URL;
        } else {
          req.session.errors.push({ propertyName: 'applicantCaseId', errorType: 'invalidCaseReference' });
        }
      }
    }

    if (req.session.errors.length && typeof submittedReference === 'string') {
      req.session.caseReferenceForRetry = submittedReference;
    }

    await new Promise<void>((resolve, reject) => {
      req.session.save(err => (err ? reject(err) : resolve()));
    });
    res.redirect(nextUrl);
  }
}
