import React from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../config';
import { Button, ErrorState } from '../components/ui';

export function NotFoundPage() {
  return (
    <div className="min-h-screen bg-bg-subtle flex items-center justify-center p-6">
      <div className="w-full max-w-lg">
        <ErrorState
          code="404 · PAGE NOT FOUND"
          title="This route does not exist"
          description="The URL you requested is not registered in the PixelForge AI router. Return to the landing page or open the workspace shell."
          action={
            <Link to={ROUTES.HOME}>
              <Button variant="primary">Return Home</Button>
            </Link>
          }
          secondaryAction={
            <Link to={ROUTES.APP_DASHBOARD}>
              <Button variant="outline">Open Workspace</Button>
            </Link>
          }
        />
      </div>
    </div>
  );
}
