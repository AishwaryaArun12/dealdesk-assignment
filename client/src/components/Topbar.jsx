import { Moon, Sun, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

export default function Topbar({ activePage, user, searchQuery, setSearchQuery, darkMode, setDarkMode, deals = [], onSelectDeal }) {
  const [focused, setFocused] = useState(false);

  const suggestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return deals.slice(0, 6);

    return deals
      .filter((deal) => [deal.title, deal.customerId?.name, deal.status]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query)))
      .slice(0, 6);
  }, [deals, searchQuery]);

  const selectSuggestion = (deal) => {
    setSearchQuery(deal.title);
    setFocused(false);
    onSelectDeal?.(deal);
  };

  return (
    <header className="topbar">
      <div className="page-title">{activePage}</div>
      <div className="topbar-actions">
        <div className="search-wrap">
          <label className="global-search">
            <Search size={16} />
            <input
              value={searchQuery}
              type="text"
              onChange={(event) => setSearchQuery(event.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => window.setTimeout(() => setFocused(false), 120)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && suggestions[0]) selectSuggestion(suggestions[0]);
                if (event.key === 'Escape') setFocused(false);
              }}
              placeholder="Search deals..."
              aria-label="Search deals"
              autoComplete="off"
            />
          </label>

          {focused && (
            <div className="search-suggestions">
              <div className="search-suggestions-heading">
                {suggestions.length ? 'Matching deals' : 'No deals found'}
              </div>
              {suggestions.map((deal) => (
                <button
                  type="button"
                  className="search-suggestion"
                  key={deal._id}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectSuggestion(deal)}
                >
                  <div>
                    <strong>{deal.title}</strong>
                    <span>{deal.customerId?.name || 'Customer not available'}</span>
                  </div>
                  <span className="status-badge">{deal.status?.replace('_', ' ')}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button className="theme-toggle" onClick={() => setDarkMode((value) => !value)} aria-label="Toggle theme" title="Toggle theme">
          {darkMode ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <div className="topbar-user">
          <div className="avatar">{user?.name?.charAt(0)?.toUpperCase() || 'U'}</div>
          <div className="topbar-user-copy"><div>{user?.name || 'User'}</div><small>{user?.role || 'Member'}</small></div>
        </div>
      </div>
    </header>
  );
}
