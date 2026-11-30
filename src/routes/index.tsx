import { createFileRoute } from '@tanstack/react-router';
import { DocumentFrame } from './__root';

export const Route = createFileRoute('/')({ component: HomePage });

function HomePage() {
  return (
    <DocumentFrame>
      <div className="foundation-mark" aria-hidden="true">
        g
      </div>
      <p className="eyebrow">Gr8r Studio · ZYT foundation</p>
      <h1>Your workspace starts here.</h1>
      <p className="foundation-copy">TanStack Start, typed workspace services, PostgreSQL, and Better Auth are ready for the next build stage.</p>
      <div className="foundation-status">
        <span className="status-dot" /> Server rendered · data stays workspace scoped
      </div>
    </DocumentFrame>
  );
}
