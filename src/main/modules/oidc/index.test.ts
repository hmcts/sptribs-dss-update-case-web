import { Application, RequestHandler, Response } from 'express';

import { getEndSessionUrl, getRedirectUrl, getUserDetails } from '../../app/auth/oidc';
import { AppRequest, UserDetails } from '../../app/controller/AppRequest';
import { CALLBACK_URL, CASE_SEARCH_URL, COOKIES_PAGE, PageLink, SIGN_IN_URL, SIGN_OUT_URL } from '../../steps/urls';

import { OidcMiddleware } from './index';

jest.mock('config', () => ({ get: jest.fn(() => 3001) }));
jest.mock('../../app/auth/oidc');

const host = 'frontend.example.test';
const idToken = 'test-id-token';
const user: UserDetails = {
  accessToken: 'test-token',
  id: '123',
  email: 'user@example.test',
  givenName: 'Test',
  familyName: 'User',
  roles: ['caseworker-sptribs-systemupdate'],
};

const setUp = (developmentMode = false) => {
  const app = {
    locals: { developmentMode, errorHandler: (handler: RequestHandler) => handler },
    get: jest.fn<void, [PageLink, RequestHandler]>(),
    use: jest.fn<void, [RequestHandler]>(),
  };

  new OidcMiddleware().enableFor(app as unknown as Application);

  return {
    app,
    route: (path: PageLink) => app.get.mock.calls.find(([registeredPath]) => registeredPath === path)![1],
    middleware: app.use.mock.calls[0][0],
  };
};

const mockSession = (sessionUser?: UserDetails, sessionIdToken?: string) => ({
  user: sessionUser,
  idToken: sessionIdToken,
  destroy: jest.fn((callback: (error?: Error) => void) => callback()),
  save: jest.fn((callback: () => void) => callback()),
});

const mockRequest = (
  overrides: { path?: PageLink; query?: AppRequest['query']; session?: ReturnType<typeof mockSession> } = {}
) => ({ path: CASE_SEARCH_URL, query: {}, session: mockSession(), ...overrides }) as unknown as AppRequest;

const mockResponse = () => ({ locals: { host }, redirect: jest.fn() }) as unknown as Response;

describe('OidcMiddleware', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('registers the sign-in, sign-out and callback routes and the authentication middleware', () => {
    const { app } = setUp();

    expect(app.get).toHaveBeenCalledWith(SIGN_IN_URL, expect.any(Function));
    expect(app.get).toHaveBeenCalledWith(SIGN_OUT_URL, expect.any(Function));
    expect(app.get).toHaveBeenCalledWith(CALLBACK_URL, expect.any(Function));
    expect(app.use).toHaveBeenCalledTimes(1);
    expect(app.use).toHaveBeenCalledWith(expect.any(Function));
  });

  describe('sign-in route', () => {
    it.each([
      { developmentMode: false, serviceUrl: `https://${host}` },
      { developmentMode: true, serviceUrl: `http://${host}:3001` },
    ])('redirects to the IDAM login URL for $serviceUrl', ({ developmentMode, serviceUrl }) => {
      const loginUrl = 'https://idam.example.test/login';
      jest.mocked(getRedirectUrl).mockReturnValueOnce(loginUrl);
      const { route } = setUp(developmentMode);
      const res = mockResponse();

      route(SIGN_IN_URL)(mockRequest(), res, jest.fn());

      expect(getRedirectUrl).toHaveBeenCalledWith(serviceUrl, CALLBACK_URL);
      expect(res.redirect).toHaveBeenCalledWith(loginUrl);
    });
  });

  describe('sign-out route', () => {
    it.each([
      { sessionType: 'with a stored ID token', sessionIdToken: idToken },
      { sessionType: 'without a stored ID token', sessionIdToken: undefined },
    ])('destroys the session and redirects to IDAM $sessionType', ({ sessionIdToken }) => {
      const endSessionUrl = 'https://idam.example.test/logout';
      jest.mocked(getEndSessionUrl).mockReturnValueOnce(endSessionUrl);
      const { route } = setUp();
      const req = mockRequest({ session: mockSession(user, sessionIdToken) });
      const res = mockResponse();

      route(SIGN_OUT_URL)(req, res, jest.fn());

      expect(getEndSessionUrl).toHaveBeenCalledWith(`https://${host}`, sessionIdToken);
      expect(req.session.destroy).toHaveBeenCalledTimes(1);
      expect(res.redirect).toHaveBeenCalledWith(endSessionUrl);
    });

    it('throws without redirecting if the session cannot be destroyed', () => {
      const error = new Error('Session store unavailable');
      const session = mockSession();
      session.destroy.mockImplementationOnce(callback => callback(error));
      const { route } = setUp();
      const res = mockResponse();

      expect(() => route(SIGN_OUT_URL)(mockRequest({ session }), res, jest.fn())).toThrow(error);
      expect(res.redirect).not.toHaveBeenCalled();
    });
  });

  describe('callback route', () => {
    it('saves the authenticated user and original ID token and redirects to case search', async () => {
      jest.mocked(getUserDetails).mockResolvedValueOnce({ user, idToken });
      const { route } = setUp();
      const req = mockRequest({ query: { code: 'auth-code' } });
      const res = mockResponse();

      await route(CALLBACK_URL)(req, res, jest.fn());

      expect(getUserDetails).toHaveBeenCalledWith(`https://${host}`, 'auth-code', CALLBACK_URL);
      expect(req.session.user).toBe(user);
      expect(req.session.idToken).toBe(idToken);
      expect(req.session.userCase).toEqual({});
      expect(req.session.save).toHaveBeenCalledTimes(1);
      expect(res.redirect).toHaveBeenCalledWith(CASE_SEARCH_URL);
    });

    it.each([{}, { code: ['first', 'second'] }])(
      'redirects to sign-in when the query does not contain a single code: %j',
      async query => {
        const { route } = setUp();
        const res = mockResponse();

        await route(CALLBACK_URL)(mockRequest({ query }), res, jest.fn());

        expect(getUserDetails).not.toHaveBeenCalled();
        expect(res.redirect).toHaveBeenCalledWith(SIGN_IN_URL);
      }
    );

    it('propagates IDAM errors without saving the session or redirecting', async () => {
      const error = new Error('IDAM unavailable');
      jest.mocked(getUserDetails).mockRejectedValueOnce(error);
      const { route } = setUp();
      const req = mockRequest({ query: { code: 'auth-code' } });
      const res = mockResponse();

      await expect(route(CALLBACK_URL)(req, res, jest.fn())).rejects.toThrow(error);
      expect(req.session.save).not.toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });
  });

  describe('authentication middleware', () => {
    it.each([{ roles: user.roles }, { roles: [] }])(
      'allows an authenticated user without the citizen role to access a protected page (roles: $roles)',
      async ({ roles }) => {
        const { middleware } = setUp();
        const req = mockRequest({ session: mockSession({ ...user, roles }) });
        const res = mockResponse();
        const next = jest.fn();

        await middleware(req, res, next);

        expect(res.locals.isLoggedIn).toBe(true);
        expect(next).toHaveBeenCalledTimes(1);
        expect(res.redirect).not.toHaveBeenCalled();
      }
    );

    it('allows an anonymous user to access a public page', async () => {
      const { middleware } = setUp();
      const res = mockResponse();
      const next = jest.fn();

      await middleware(mockRequest({ path: COOKIES_PAGE }), res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(res.redirect).not.toHaveBeenCalled();
      expect(res.locals.isLoggedIn).toBeUndefined();
    });

    it.each([
      { description: 'without a session user', session: mockSession() },
      { description: 'without a session', session: undefined },
    ])('redirects requests $description to sign-in on protected pages', async ({ session }) => {
      const { middleware } = setUp();
      const res = mockResponse();
      const next = jest.fn();

      await middleware(mockRequest({ session }), res, next);

      expect(res.redirect).toHaveBeenCalledWith(SIGN_IN_URL);
      expect(next).not.toHaveBeenCalled();
      expect(res.locals.isLoggedIn).toBeUndefined();
    });
  });
});
