import type { ReactNode } from "react";

type Props = {
  state: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
};

export function AppShell({ state, title, action, children }: Props) {
  return (
    <div className="app-shell">
      <header className="topbar">
        <h1>{title}</h1>
        <div className="topbar-actions">
          <span className={`state-pill state-${state}`}>{state}</span>
          {action}
        </div>
      </header>
      {children}
    </div>
  );
}
