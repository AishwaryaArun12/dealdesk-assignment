import { BriefcaseBusiness } from 'lucide-react';

export default function LoginPage({ email, password, setEmail, setPassword, onSubmit }) {
  return (
    <div className="login-page">
      <div className="login-decoration login-decoration-one" />
      <div className="login-decoration login-decoration-two" />
      <div className="login-card">
        <div className="login-brand">
          <div className="login-logo"><BriefcaseBusiness size={27} /></div>
          <h1>Deal<span>Desk.</span></h1>
          <p>Smart sales. Simplified workflow.</p>
        </div>
        <div className="login-heading"><h2>Welcome back</h2><p>Sign in to continue to your workspace.</p></div>
        <form onSubmit={onSubmit} className="login-form">
          <div className="login-field"><label htmlFor="login-email">Email address</label><input id="login-email" type="email" placeholder="Enter your email" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
          <div className="login-field"><label htmlFor="login-password">Password</label><input id="login-password" type="password" placeholder="Enter your password" value={password} onChange={(event) => setPassword(event.target.value)} required /></div>
          <button type="submit" className="login-button">Sign In</button>
        </form>
        <div className="login-footer">Secure access to your sales workspace</div>
      </div>
    </div>
  );
}
