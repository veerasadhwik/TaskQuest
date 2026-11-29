import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ShieldCheck, Smartphone } from 'lucide-react';
import { BrandMark } from '../../components/common/BrandMark';

export function WelcomeScreen() {
  return (
    <div className="flex min-h-screen flex-col justify-between bg-bg-base px-4 py-10 text-text-primary">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        <div className="mb-8 flex items-center gap-3">
          <BrandMark size={44} />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">TaskQuest</h1>
            <p className="text-sm font-medium text-accent-purple">Plan. Complete. Level Up.</p>
          </div>
        </div>

        <h2 className="text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
          Simple daily tasks, steady progress.
        </h2>
        <p className="mt-3 text-base leading-relaxed text-text-secondary">
          Organize your routines, stay on schedule with smart reminders, and build lasting
          consistency across Android and Windows.
        </p>

        <ul className="mt-8 space-y-3.5 text-sm text-text-secondary">
          <li className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-accent-green" aria-hidden="true" />
            <span>Quick one-tap completion with optional photo proof when you want extra accountability.</span>
          </li>
          <li className="flex items-start gap-3">
            <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-accent-purple" aria-hidden="true" />
            <span>Works across Android and Windows with offline-first task support.</span>
          </li>
          <li className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent-green" aria-hidden="true" />
            <span>Your tasks, schedules, and proof photos stay private to your account.</span>
          </li>
        </ul>

        <div className="mt-10 space-y-3">
          <Link
            to="/auth?mode=register"
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-accent-purple px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-accent-purple-hover"
          >
            <span>Get Started</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            to="/auth?mode=login"
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-border-subtle bg-bg-surface px-5 py-3 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-elevated"
          >
            I already have an account
          </Link>
        </div>
      </div>

      <footer className="mx-auto mt-8 w-full max-w-md text-center text-xs text-text-muted">
        Personal task management and consistency tracking.
      </footer>
    </div>
  );
}
