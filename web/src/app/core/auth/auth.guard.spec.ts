import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { authGuard, guestGuard } from './auth.guard';
import { AuthService } from './auth.service';

describe('Auth Guards', () => {
  let mockAuthService: { isAuthenticated: jasmine.Spy };
  let mockRouter: jasmine.SpyObj<Router>;
  const dummyRoute = {} as ActivatedRouteSnapshot;
  const dummyState = {} as RouterStateSnapshot;

  beforeEach(() => {
    mockAuthService = {
      isAuthenticated: jasmine.createSpy('isAuthenticated'),
    };
    mockRouter = jasmine.createSpyObj('Router', ['createUrlTree']);

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: Router, useValue: mockRouter },
      ],
    });
  });

  describe('authGuard', () => {
    it('should allow access when authenticated', () => {
      mockAuthService.isAuthenticated.and.returnValue(true);
      const result = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
      expect(result).toBeTrue();
    });

    it('should redirect to /login when not authenticated', () => {
      const mockUrlTree = {} as UrlTree;
      mockAuthService.isAuthenticated.and.returnValue(false);
      mockRouter.createUrlTree.and.returnValue(mockUrlTree);

      const result = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
      expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/login']);
      expect(result).toBe(mockUrlTree);
    });
  });

  describe('guestGuard', () => {
    it('should allow access when not authenticated', () => {
      mockAuthService.isAuthenticated.and.returnValue(false);
      const result = TestBed.runInInjectionContext(() => guestGuard(dummyRoute, dummyState));
      expect(result).toBeTrue();
    });

    it('should redirect to /dashboard when already authenticated', () => {
      const mockUrlTree = {} as UrlTree;
      mockAuthService.isAuthenticated.and.returnValue(true);
      mockRouter.createUrlTree.and.returnValue(mockUrlTree);

      const result = TestBed.runInInjectionContext(() => guestGuard(dummyRoute, dummyState));
      expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/dashboard']);
      expect(result).toBe(mockUrlTree);
    });
  });
});
