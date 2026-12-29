import { CheckCircle2, ShieldCheck, Ticket } from 'lucide-react';

export function AuthShowcaseSection() {
  return (
    <section className="auth-showcase" aria-label="About Dadbucks">
      <div className="banknote-card banknote-mini" aria-hidden="true">
        <div className="banknote-top">
          <span className="banknote-seal">
            <ShieldCheck size={13} /> Dadbucks Mint
          </span>
          <span className="banknote-serial">EST. FAMILY</span>
        </div>
        <div className="banknote-balance-wrap">
          <span className="banknote-label">Sample Vault Balance</span>
          <div className="hero-amount">25 DB</div>
        </div>
        <div className="banknote-pills">
          <span className="banknote-pill gold">+6 DB this week</span>
          <span className="banknote-pill">5-day streak</span>
        </div>
      </div>
      <h1 className="auth-headline">Family allowance, minus the spreadsheets.</h1>
      <p className="auth-lead">
        Track chores, deadlines, streaks, and curated family rewards in one crisp place for parents
        and kids.
      </p>
      <div className="auth-perks">
        <div className="auth-perk">
          <span className="auth-perk-icon">
            <CheckCircle2 size={16} />
          </span>
          One-tap parent approval inbox &amp; live ledger
        </div>
        <div className="auth-perk">
          <span className="auth-perk-icon">
            <Ticket size={16} />
          </span>
          Curated reward tickets &amp; savings goals
        </div>
        <div className="auth-perk">
          <span className="auth-perk-icon">
            <ShieldCheck size={16} />
          </span>
          Verified parent sign-in, co-parents &amp; approved kid devices
        </div>
      </div>
    </section>
  );
}
