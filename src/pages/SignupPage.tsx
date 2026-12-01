import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Mail, User } from 'lucide-react';
import { ROUTES } from '../config';
import { useAuth, useToast } from '../hooks';
import { isValidEmail } from '../lib/format';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '../components/ui';

function formatSignupError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Choose a stronger password (at least 8 characters).';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/operation-not-allowed':
      return 'Email/Password registration is not yet enabled in the Firebase Console. Use Google Sign-In above or enable Email/Password under Authentication → Sign-in method.';
    default:
      return error instanceof Error ? error.message : 'Unable to create account. Please try again.';
  }
}

export function SignupPage() {
  const { toast } = useToast();
  const { firebaseUser, signUpWithEmail, signInWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{
    displayName?: string;
    email?: string;
    password?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    if (firebaseUser) {
      navigate(ROUTES.APP_DASHBOARD, { replace: true });
    }
  }, [firebaseUser, navigate]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors: { displayName?: string; email?: string; password?: string } = {};

    if (displayName.trim().length < 2) {
      nextErrors.displayName = 'Enter your name (at least 2 characters).';
    }
    if (!isValidEmail(email)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await signUpWithEmail(displayName, email, password);
      toast({
        title: 'Account created',
        description: 'Your Free tier account (10 credits, 2 projects) is ready.',
        variant: 'success',
      });
      navigate(ROUTES.APP_DASHBOARD, { replace: true });
    } catch (err) {
      toast({
        title: 'Registration failed',
        description: formatSignupError(err),
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      toast({
        title: 'Workspace ready',
        description: 'Signed in with Google and provisioned on the Free plan.',
        variant: 'success',
      });
      navigate(ROUTES.APP_DASHBOARD, { replace: true });
    } catch (err) {
      toast({
        title: 'Google sign-in failed',
        description: formatSignupError(err),
        variant: 'error',
      });
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card padding="lg">
        <CardHeader>
          <CardTitle className="text-xl">Create your PixelForge AI account</CardTitle>
          <CardDescription>
            Start on the Free plan (10 credits &amp; 2 projects) with server-verified usage tracking.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <Button
            type="button"
            variant="secondary"
            fullWidth
            isLoading={googleLoading}
            onClick={() => void handleGoogleSignUp()}
          >
            Continue with Google
          </Button>

          <div className="relative flex items-center">
            <div className="flex-grow border-t border-border" />
            <span className="mx-3 text-[11px] uppercase tracking-wider text-fg-subtle">
              or register with email
            </span>
            <div className="flex-grow border-t border-border" />
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <Input
              label="Full name"
              type="text"
              autoComplete="name"
              placeholder="Alex Rivera"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              error={errors.displayName}
              leftIcon={<User className="w-4 h-4" />}
            />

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

            <Input
              label="Password"
              type="password"
              autoComplete="new-password"
              placeholder="Minimum 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
              leftIcon={<Lock className="w-4 h-4" />}
            />

            <div className="pt-1">
              <Button type="submit" variant="accent" fullWidth isLoading={submitting}>
                Create Account
              </Button>
            </div>
          </form>

          <div className="pt-5 border-t border-border flex items-center justify-between text-xs text-fg-muted">
            <span>Already have an account?</span>
            <Link
              to={ROUTES.LOGIN}
              className="font-semibold text-primary-text hover:underline transition-colors"
            >
              Sign in
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
