import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { KeyRound, Lock, Mail } from 'lucide-react';
import { ROUTES } from '../config';
import { useAuth, useToast } from '../hooks';
import { isValidEmail } from '../lib/format';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '../components/ui';

function formatAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Wait a moment or reset your password.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in the Firebase Console. Use Google Sign-In below or enable Email/Password under Authentication → Sign-in method.';
    default:
      return error instanceof Error ? error.message : 'Unable to sign in. Please try again.';
  }
}

export function LoginPage() {
  const { toast } = useToast();
  const { firebaseUser, signInWithEmail, signInWithGoogle, resetPassword } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || ROUTES.APP_DASHBOARD;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const [resetMode, setResetMode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);

  useEffect(() => {
    if (firebaseUser) {
      navigate(fromPath, { replace: true });
    }
  }, [firebaseUser, fromPath, navigate]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors: { email?: string; password?: string } = {};

    if (!isValidEmail(email)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (password.length < 6) {
      nextErrors.password = 'Enter your password (minimum 6 characters).';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
      toast({
        title: 'Welcome back',
        description: 'Signed in with Firebase Authentication.',
        variant: 'success',
      });
      navigate(fromPath, { replace: true });
    } catch (err) {
      toast({
        title: 'Sign-in failed',
        description: formatAuthError(err),
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      toast({
        title: 'Signed in with Google',
        description: 'Workspace session verified.',
        variant: 'success',
      });
      navigate(fromPath, { replace: true });
    } catch (err) {
      toast({
        title: 'Google sign-in failed',
        description: formatAuthError(err),
        variant: 'error',
      });
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleResetPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isValidEmail(resetEmail)) {
      toast({
        title: 'Invalid email',
        description: 'Enter the email address associated with your account.',
        variant: 'error',
      });
      return;
    }

    setResetSubmitting(true);
    try {
      await resetPassword(resetEmail);
      toast({
        title: 'Password reset email sent',
        description: `Check ${resetEmail} for a reset link from Firebase Auth.`,
        variant: 'success',
      });
      setResetMode(false);
    } catch (err) {
      toast({
        title: 'Could not send reset email',
        description: formatAuthError(err),
        variant: 'error',
      });
    } finally {
      setResetSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card padding="lg">
        <CardHeader>
          <CardTitle className="text-xl">
            {resetMode ? 'Reset your password' : 'Sign in to PixelForge AI'}
          </CardTitle>
          <CardDescription>
            {resetMode
              ? 'Enter your account email and we will send a Firebase password reset link.'
              : 'Access your screenshot conversions, cloud projects, credits, and code workspace.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {!resetMode ? (
            <>
              <Button
                type="button"
                variant="secondary"
                fullWidth
                isLoading={googleLoading}
                onClick={() => void handleGoogleSignIn()}
              >
                Continue with Google
              </Button>

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-border" />
                <span className="mx-3 text-[11px] uppercase tracking-wider text-fg-subtle">
                  or email &amp; password
                </span>
                <div className="flex-grow border-t border-border" />
              </div>

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <Input
                  label="Work email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={errors.email}
                  leftIcon={<Mail className="w-4 h-4" />}
                />

                <div className="space-y-1.5">
                  <Input
                    label="Password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    error={errors.password}
                    leftIcon={<Lock className="w-4 h-4" />}
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(email);
                        setResetMode(true);
                      }}
                      className="text-xs font-medium text-primary-text hover:underline transition-colors cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                </div>

                <div className="pt-1">
                  <Button type="submit" variant="primary" fullWidth isLoading={submitting}>
                    Sign In
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <form onSubmit={handleResetPassword} noValidate className="space-y-4">
              <Input
                label="Account email"
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                leftIcon={<KeyRound className="w-4 h-4" />}
              />

              <div className="flex items-center gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => setResetMode(false)}
                >
                  Back to Sign In
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  className="flex-1"
                  isLoading={resetSubmitting}
                >
                  Send Reset Link
                </Button>
              </div>
            </form>
          )}

          <div className="pt-5 border-t border-border flex items-center justify-between text-xs text-fg-muted">
            <span>Need an account?</span>
            <Link
              to={ROUTES.SIGNUP}
              className="font-semibold text-primary-text hover:underline transition-colors"
            >
              Create account
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
