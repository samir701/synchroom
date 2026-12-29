import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  validateLoginForm,
  validatePasswordResetForm,
  validateRegistrationForm,
} from '@/utils/authValidation';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AuthContext, type AuthContextValue } from '@/contexts/AuthContext';

function createMockAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    user: null,
    appUser: null,
    session: null,
    loading: false,
    isConfigured: true,
    isAuthenticated: false,
    isPasswordRecovery: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    resendVerificationEmail: vi.fn(),
    requestPasswordReset: vi.fn(),
    updatePassword: vi.fn(),
    refreshUser: vi.fn(),
    ...overrides,
  };
}

describe('Auth Validation Utilities', () => {
  it('validates registration form errors for weak password and mismatch', () => {
    const result = validateRegistrationForm({
      email: 'not-an-email',
      password: 'weak',
      confirmPassword: 'different',
      username: 'x!',
    });

    expect(result.valid).toBe(false);
    expect(result.errors.email).toBeDefined();
    expect(result.errors.password).toBeDefined();
    expect(result.errors.confirmPassword).toBeDefined();
    expect(result.errors.username).toBeDefined();
  });

  it('accepts a valid registration payload', () => {
    const result = validateRegistrationForm({
      email: 'user@syncroom.dev',
      password: 'StrongPassword1',
      confirmPassword: 'StrongPassword1',
      username: 'sync_user',
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual({});
  });

  it('validates login form required fields and email format', () => {
    const invalid = validateLoginForm({ email: 'bad', password: '' });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.email).toBeDefined();
    expect(invalid.errors.password).toBeDefined();

    const valid = validateLoginForm({ email: 'user@syncroom.dev', password: 'secret' });
    expect(valid.valid).toBe(true);
  });

  it('validates password reset strength and confirmation match', () => {
    const invalid = validatePasswordResetForm({
      password: 'password123',
      confirmPassword: 'password124',
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.password).toContain('uppercase');
    expect(invalid.errors.confirmPassword).toContain('match');

    const valid = validatePasswordResetForm({
      password: 'NewPassword1',
      confirmPassword: 'NewPassword1',
    });
    expect(valid.valid).toBe(true);
  });
});

describe('ProtectedRoute', () => {
  it('redirects unauthenticated users to /login', () => {
    const auth = createMockAuth({ isAuthenticated: false, loading: false });

    render(
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={['/dashboard']}>
          <Routes>
            <Route path="/login" element={<div>Login Page</div>} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <div>Secret Dashboard</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(screen.getByText('Login Page')).toBeInTheDocument();
    expect(screen.queryByText('Secret Dashboard')).not.toBeInTheDocument();
  });

  it('renders loading state while restoring session', () => {
    const auth = createMockAuth({ loading: true });

    render(
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={['/dashboard']}>
          <Routes>
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <div>Secret Dashboard</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(screen.getByText(/Restoring session/i)).toBeInTheDocument();
  });

  it('renders protected content for authenticated users', () => {
    const auth = createMockAuth({ isAuthenticated: true, loading: false });

    render(
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={['/dashboard']}>
          <Routes>
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <div>Secret Dashboard</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(screen.getByText('Secret Dashboard')).toBeInTheDocument();
  });
});
